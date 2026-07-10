"""Tests for the new Standalone GR / CO GR `push` endpoints and CRUD with new fields.

Covers:
- POST /api/standalone-grs/{id}/push  -> creates `grs` row, marks barcodes returned, sets pushed flags
- Re-push idempotency (same pushed_to_id, no duplicate gr row)
- 404 for unknown ids
- POST /api/standalone-co-grs/{id}/push -> creates `co_grs` row
- StandaloneGR / StandaloneCOGR Pydantic CRUD accepts new fields
- End-to-end: push -> GET /api/purchases shows barcode status='returned'
"""
import os
import uuid
import requests
import pytest

BASE = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
assert BASE, "REACT_APP_BACKEND_URL must be set"
API = f"{BASE}/api"

# ---------- helpers ----------

def _find_purchase(invoice_no, supplier):
    r = requests.get(f"{API}/purchases", timeout=30)
    r.raise_for_status()
    for p in r.json():
        if p.get("invoice_no") == invoice_no and p.get("supplier") == supplier:
            return p
    return None


def _in_stock_barcodes(purchase, n=2):
    out = []
    for ri in purchase.get("ref_items") or []:
        for bc in ri.get("barcodes") or []:
            if bc.get("status") == "in_stock":
                out.append(bc.get("code"))
                if len(out) >= n:
                    return out
    return out


def _bc_status(purchase, code):
    for ri in purchase.get("ref_items") or []:
        for bc in ri.get("barcodes") or []:
            if bc.get("code") == code:
                return bc.get("status")
    return None


@pytest.fixture(scope="module")
def po_purchase():
    p = _find_purchase("26", "MK CREATION")
    if not p:
        pytest.skip("Seed purchase invoice 26/MK CREATION not present")
    return p


# ---------- StandaloneGR CRUD with new fields ----------

class TestStandaloneGRCRUD:
    def test_create_with_new_fields(self):
        payload = {
            "supplier": "TEST_SUPP",
            "invoice_no": f"TEST_GR_{uuid.uuid4().hex[:6]}",
            "invoice_date": "2026-06-11",
            "ref_invoice": "TEST_REF",
            "gross": 100.0, "net": 100.0,
            "entry_mode": "barcode",
            "returned_barcodes": ["AAA", "BBB"],
            "pushed": False,
        }
        r = requests.post(f"{API}/standalone-grs", json=payload, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["entry_mode"] == "barcode"
        assert d["returned_barcodes"] == ["AAA", "BBB"]
        assert d["pushed"] is False
        assert d["pushed_at"] == ""
        assert d["pushed_to_id"] == ""
        # cleanup
        requests.delete(f"{API}/standalone-grs/{d['id']}", timeout=30)

    def test_create_default_fields(self):
        payload = {
            "supplier": "TEST_S",
            "invoice_no": f"TEST_GR_{uuid.uuid4().hex[:6]}",
            "invoice_date": "2026-06-11",
        }
        r = requests.post(f"{API}/standalone-grs", json=payload, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["entry_mode"] == "manual"
        assert d["returned_barcodes"] == []
        assert d["pushed"] is False
        requests.delete(f"{API}/standalone-grs/{d['id']}", timeout=30)


# ---------- StandaloneCOGR CRUD ----------

class TestStandaloneCOGRCRUD:
    def test_create_with_new_fields(self):
        payload = {
            "supplier": "TEST_CO_SUPP",
            "challan": f"TEST_CH_{uuid.uuid4().hex[:6]}",
            "date": "2026-06-11",
            "items": [],
            "entry_mode": "barcode",
            "returned_barcodes": ["CO1"],
        }
        r = requests.post(f"{API}/standalone-co-grs", json=payload, timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["entry_mode"] == "barcode"
        assert d["returned_barcodes"] == ["CO1"]
        assert d["pushed"] is False
        requests.delete(f"{API}/standalone-co-grs/{d['id']}", timeout=30)


# ---------- Push endpoint ----------

class TestPushStandaloneGR:
    def test_push_404(self):
        r = requests.post(f"{API}/standalone-grs/non-existent-id-xyz/push", timeout=30)
        assert r.status_code == 404

    def test_push_creates_gr_and_marks_returned(self, po_purchase):
        bcs = _in_stock_barcodes(po_purchase, 2)
        assert len(bcs) >= 2, "need >= 2 in_stock barcodes in seed purchase"

        payload = {
            "supplier": po_purchase["supplier"],
            "invoice_no": f"TEST_PUSH_{uuid.uuid4().hex[:6]}",
            "invoice_date": "2026-06-11",
            "ref_invoice": po_purchase["invoice_no"],
            "gross": 50.0, "net": 50.0,
            "entry_mode": "barcode",
            "returned_barcodes": bcs,
        }
        create = requests.post(f"{API}/standalone-grs", json=payload, timeout=30)
        assert create.status_code == 200, create.text
        sgr = create.json()
        sgr_id = sgr["id"]

        try:
            # First push
            push = requests.post(f"{API}/standalone-grs/{sgr_id}/push", timeout=30)
            assert push.status_code == 200, push.text
            pdata = push.json()
            assert pdata["success"] is True
            assert pdata["barcodes_adjusted"] == len(bcs)
            target_id = pdata["pushed_to_id"]
            assert target_id

            # Verify standalone doc updated
            sgr_after = next(
                (x for x in requests.get(f"{API}/standalone-grs").json() if x["id"] == sgr_id),
                None,
            )
            assert sgr_after is not None
            assert sgr_after["pushed"] is True
            assert sgr_after["pushed_at"]
            assert sgr_after["pushed_to_id"] == target_id

            # Verify grs collection row exists
            grs = requests.get(f"{API}/grs").json()
            target_rows = [g for g in grs if g["id"] == target_id]
            assert len(target_rows) == 1, "expected one grs row created"
            tgt = target_rows[0]
            assert tgt["supplier"] == po_purchase["supplier"]
            assert tgt["ref_invoice"] == po_purchase["invoice_no"]
            assert sorted(tgt.get("returned_barcodes") or []) == sorted(bcs)

            # Verify barcodes marked returned in the purchase
            pur = _find_purchase(po_purchase["invoice_no"], po_purchase["supplier"])
            for code in bcs:
                assert _bc_status(pur, code) == "returned", f"{code} should be 'returned'"

            # Re-push idempotency
            push2 = requests.post(f"{API}/standalone-grs/{sgr_id}/push", timeout=30)
            assert push2.status_code == 200
            assert push2.json()["pushed_to_id"] == target_id

            grs2 = requests.get(f"{API}/grs").json()
            target_rows2 = [g for g in grs2 if g["id"] == target_id]
            assert len(target_rows2) == 1, "re-push should not duplicate"

        finally:
            # cleanup created grs and standalone
            try:
                if pdata.get("pushed_to_id"):
                    requests.delete(f"{API}/grs/{pdata['pushed_to_id']}", timeout=30)
            except Exception:
                pass
            requests.delete(f"{API}/standalone-grs/{sgr_id}", timeout=30)
            # restore barcode statuses to in_stock on the purchase doc
            pur = _find_purchase(po_purchase["invoice_no"], po_purchase["supplier"])
            if pur:
                changed = False
                for ri in pur.get("ref_items") or []:
                    for bc in ri.get("barcodes") or []:
                        if bc.get("code") in bcs and bc.get("status") == "returned":
                            bc["status"] = "in_stock"
                            changed = True
                if changed:
                    requests.put(f"{API}/purchases/{pur['id']}", json=pur, timeout=30)


class TestPushStandaloneCOGR:
    def test_push_404(self):
        r = requests.post(f"{API}/standalone-co-grs/non-existent-id-xyz/push", timeout=30)
        assert r.status_code == 404

    def test_push_creates_co_gr(self):
        payload = {
            "supplier": "TEST_CO_PUSH",
            "challan": f"TEST_CH_{uuid.uuid4().hex[:6]}",
            "date": "2026-06-11",
            "items": [],
            "total_qty": 0,
            "final_amount": 0,
            "note": "TEST_REF_CHAL",
            "entry_mode": "manual",
            "returned_barcodes": [],
        }
        create = requests.post(f"{API}/standalone-co-grs", json=payload, timeout=30)
        assert create.status_code == 200, create.text
        sgr = create.json()
        sid = sgr["id"]
        try:
            push = requests.post(f"{API}/standalone-co-grs/{sid}/push", timeout=30)
            assert push.status_code == 200, push.text
            pdata = push.json()
            target_id = pdata["pushed_to_id"]
            assert target_id

            co_grs = requests.get(f"{API}/co-grs").json()
            rows = [g for g in co_grs if g["id"] == target_id]
            assert len(rows) == 1
            assert rows[0]["supplier"] == "TEST_CO_PUSH"

            # Re-push idempotency
            push2 = requests.post(f"{API}/standalone-co-grs/{sid}/push", timeout=30)
            assert push2.status_code == 200
            assert push2.json()["pushed_to_id"] == target_id
            co_grs2 = requests.get(f"{API}/co-grs").json()
            assert len([g for g in co_grs2 if g["id"] == target_id]) == 1
        finally:
            try:
                if pdata.get("pushed_to_id"):
                    requests.delete(f"{API}/co-grs/{pdata['pushed_to_id']}", timeout=30)
            except Exception:
                pass
            requests.delete(f"{API}/standalone-co-grs/{sid}", timeout=30)
