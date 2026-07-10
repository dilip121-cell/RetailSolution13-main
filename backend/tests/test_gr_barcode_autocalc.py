"""Iteration 4 tests:
1) BarcodeLookup returns purchase_price, purchase_discount, cgst, sgst, igst.
2) Saving standalone-grs immediately reduces stock_summary on_hand (no Push needed).
3) Push endpoint still marks barcodes 'returned' in source purchase.
4) CO variant: saving standalone-co-grs also reduces stock_summary immediately.
"""
import os
import uuid
import requests
import pytest

BASE = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
assert BASE, "REACT_APP_BACKEND_URL must be set"
API = f"{BASE}/api"

T = "TEST_ITER4_"


def _on_hand_for(item, brand):
    r = requests.get(f"{API}/stock-summary", timeout=30)
    assert r.status_code == 200, r.text
    data = r.json()
    item_l = item.strip().lower()
    brand_l = (brand or "").strip().lower()
    for row in data.get("rows") or []:
        if (row.get("item") or "").strip().lower() == item_l and \
           (row.get("brand") or "").strip().lower() == brand_l:
            return float(row.get("on_hand") or 0)
    return 0.0


def _totals():
    r = requests.get(f"{API}/stock-summary", timeout=30)
    return r.json().get("totals") or {}


@pytest.fixture(scope="module")
def seed_purchase():
    """Create a TEST supplier, item, and purchase with explicit pricing fields,
    yield (purchase_doc, list_of_barcodes). Teardown deletes them.
    """
    # supplier
    sup_name = f"{T}SUP_{uuid.uuid4().hex[:6]}"
    rs = requests.post(f"{API}/suppliers", json={"name": sup_name}, timeout=30)
    assert rs.status_code == 200, rs.text
    supplier = rs.json()

    # item
    item_name = f"{T}Shirt_{uuid.uuid4().hex[:6]}"
    ri = requests.post(f"{API}/items", json={"name": item_name}, timeout=30)
    assert ri.status_code == 200, ri.text
    item = ri.json()

    brand = "Levi"
    inv_no = f"{T}INV_{uuid.uuid4().hex[:6]}"

    purchase_payload = {
        "supplier": sup_name,
        "invoice_no": inv_no,
        "invoice_date": "2026-06-11",
        "ref_items": [
            {
                "item": item_name,
                "brand": brand,
                "colour": "Blue",
                "fit": "Slim",
                "purchase_price": 500.0,
                "purchase_discount": 10.0,
                "cgst": 9.0,
                "sgst": 9.0,
                "igst": 0.0,
                "selling_price": 800.0,
                "selling_discount": 0.0,
                "sizes": {"M": 2},
            }
        ],
        "gross": 1000.0,
        "net": 900.0,
    }
    rp = requests.post(f"{API}/purchases", json=purchase_payload, timeout=30)
    assert rp.status_code == 200, rp.text
    purchase = rp.json()

    # collect barcodes
    bcs = []
    for r_i in purchase.get("ref_items") or []:
        for bc in r_i.get("barcodes") or []:
            if bc.get("code"):
                bcs.append(bc["code"])
    assert len(bcs) >= 2, f"expected >= 2 generated barcodes, got {bcs}"

    yield {
        "purchase": purchase,
        "supplier": sup_name,
        "item": item_name,
        "brand": brand,
        "invoice_no": inv_no,
        "barcodes": bcs,
        "supplier_id": supplier.get("id"),
        "item_id": item.get("id"),
    }

    # teardown
    try:
        requests.delete(f"{API}/purchases/{purchase['id']}", timeout=30)
    except Exception:
        pass
    try:
        if supplier.get("id"):
            requests.delete(f"{API}/suppliers/{supplier['id']}", timeout=30)
    except Exception:
        pass
    try:
        if item.get("id"):
            requests.delete(f"{API}/items/{item['id']}", timeout=30)
    except Exception:
        pass


# ---------- 1) Barcode lookup returns new pricing fields ----------

class TestBarcodeLookupPricingFields:
    def test_lookup_returns_purchase_pricing(self, seed_purchase):
        code = seed_purchase["barcodes"][0]
        r = requests.get(f"{API}/barcodes/lookup/{code}", timeout=30)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d is not None, "lookup returned null"
        assert d["code"] == code
        assert d["source"] == "purchase"
        assert d["item"] == seed_purchase["item"]
        assert d["supplier"] == seed_purchase["supplier"]
        assert d["brand"] == "Levi"
        assert d["status"] == "in_stock"
        # New pricing fields
        assert float(d["purchase_price"]) == 500.0
        assert float(d["purchase_discount"]) == 10.0
        assert float(d["cgst"]) == 9.0
        assert float(d["sgst"]) == 9.0
        assert float(d["igst"]) == 0.0
        # Sanity: existing fields still present
        assert "selling_price" in d
        assert "selling_discount" in d


# ---------- 2) Save GR immediately reduces stock_summary on_hand ----------

class TestImmediateStockReductionOnSave:
    def test_save_standalone_gr_drops_on_hand(self, seed_purchase):
        item = seed_purchase["item"]
        brand = seed_purchase["brand"]
        before = _on_hand_for(item, brand)
        # Seed purchase has 2 pieces of size M
        assert before == 2.0, f"baseline on_hand expected 2.0, got {before}"

        gr_payload = {
            "supplier": seed_purchase["supplier"],
            "invoice_no": f"{T}GR_{uuid.uuid4().hex[:6]}",
            "invoice_date": "2026-06-11",
            "ref_invoice": seed_purchase["invoice_no"],
            "gross": 500.0,
            "net": 450.0,
            "entry_mode": "barcode",
            "ref_items": [
                {"item": item, "brand": brand, "qty": 1}
            ],
            "returned_barcodes": [seed_purchase["barcodes"][0]],
            "pushed": False,
        }
        rc = requests.post(f"{API}/standalone-grs", json=gr_payload, timeout=30)
        assert rc.status_code == 200, rc.text
        gr = rc.json()
        gr_id = gr["id"]

        try:
            after = _on_hand_for(item, brand)
            assert after == before - 1, (
                f"on_hand expected {before-1} after save (immediate deduction), got {after}"
            )
            # Pushed must still be False — deduction happened without push.
            assert gr["pushed"] is False
        finally:
            requests.delete(f"{API}/standalone-grs/{gr_id}", timeout=30)

        # Sanity: after delete, stock should restore
        restored = _on_hand_for(item, brand)
        assert restored == before, (
            f"on_hand expected restored to {before} after GR delete, got {restored}"
        )


# ---------- 3) Push still marks barcode 'returned' in source purchase ----------

class TestPushStillMarksReturned:
    def test_push_marks_barcode_returned(self, seed_purchase):
        item = seed_purchase["item"]
        brand = seed_purchase["brand"]
        bc = seed_purchase["barcodes"][1]  # use second barcode (first may be in use elsewhere)

        gr_payload = {
            "supplier": seed_purchase["supplier"],
            "invoice_no": f"{T}GR_PUSH_{uuid.uuid4().hex[:6]}",
            "invoice_date": "2026-06-11",
            "ref_invoice": seed_purchase["invoice_no"],
            "gross": 500.0,
            "net": 450.0,
            "entry_mode": "barcode",
            "ref_items": [{"item": item, "brand": brand, "qty": 1}],
            "returned_barcodes": [bc],
        }
        rc = requests.post(f"{API}/standalone-grs", json=gr_payload, timeout=30)
        assert rc.status_code == 200, rc.text
        gr = rc.json()
        sgr_id = gr["id"]
        pushed_to_id = None

        try:
            # Lookup BEFORE push — should be in_stock
            r0 = requests.get(f"{API}/barcodes/lookup/{bc}", timeout=30).json()
            assert r0["status"] == "in_stock", f"pre-push status was {r0['status']}"

            # Push
            push = requests.post(f"{API}/standalone-grs/{sgr_id}/push", timeout=30)
            assert push.status_code == 200, push.text
            pdata = push.json()
            assert pdata["success"] is True
            assert pdata["barcodes_adjusted"] == 1
            pushed_to_id = pdata["pushed_to_id"]
            assert pushed_to_id

            # Lookup AFTER push — should be 'returned'
            r1 = requests.get(f"{API}/barcodes/lookup/{bc}", timeout=30).json()
            assert r1["status"] == "returned", f"post-push status was {r1['status']}"
        finally:
            if pushed_to_id:
                try:
                    requests.delete(f"{API}/grs/{pushed_to_id}", timeout=30)
                except Exception:
                    pass
            requests.delete(f"{API}/standalone-grs/{sgr_id}", timeout=30)
            # restore barcode status in purchase doc
            try:
                pr = requests.get(f"{API}/purchases", timeout=30).json()
                pur = next((p for p in pr if p.get("id") == seed_purchase["purchase"]["id"]), None)
                if pur:
                    changed = False
                    for ri in pur.get("ref_items") or []:
                        for b in ri.get("barcodes") or []:
                            if b.get("code") == bc and b.get("status") == "returned":
                                b["status"] = "in_stock"
                                changed = True
                    if changed:
                        requests.put(f"{API}/purchases/{pur['id']}", json=pur, timeout=30)
            except Exception:
                pass


# ---------- 4) CO variant immediate reduction smoke test ----------

class TestCOStandaloneImmediateReduction:
    def test_save_standalone_co_gr_drops_on_hand(self):
        # We use an arbitrary CO item; baseline is whatever exists. We assert delta.
        item_name = f"{T}COItem_{uuid.uuid4().hex[:6]}"
        brand = "TESTBRAND"
        before = _on_hand_for(item_name, brand)

        payload = {
            "supplier": f"{T}COSUP",
            "challan": f"{T}CH_{uuid.uuid4().hex[:6]}",
            "date": "2026-06-11",
            "items": [
                {"name": item_name, "brand": brand, "qty": 3}
            ],
            "entry_mode": "manual",
        }
        rc = requests.post(f"{API}/standalone-co-grs", json=payload, timeout=30)
        assert rc.status_code == 200, rc.text
        co = rc.json()
        co_id = co["id"]

        try:
            after = _on_hand_for(item_name, brand)
            assert after == before - 3, (
                f"CO standalone save: expected on_hand delta -3, before={before} after={after}"
            )
        finally:
            requests.delete(f"{API}/standalone-co-grs/{co_id}", timeout=30)
        restored = _on_hand_for(item_name, brand)
        assert restored == before, (
            f"CO standalone delete: expected on_hand restored to {before}, got {restored}"
        )
