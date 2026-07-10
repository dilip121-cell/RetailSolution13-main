"""
Iter 17 — Stock Report Summary: validates `sold`, `returned`, `barcodes`
fields on GET /api/stock-summary, plus totals object.

Seeds 2 PO purchases, 1 Sale (1 barcode), 1 supplier return (GR for 1 barcode)
and asserts per-bucket math and totals match expectations.
"""

import os
import uuid
import requests
import pytest

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"

PFX = f"TEST_ITER17_{uuid.uuid4().hex[:6].upper()}"


@pytest.fixture(scope="module")
def seeded():
    """Seed two purchases (Shirt-Levi 3 bc, Jeans-Lee 2 bc), one sale, one GR."""
    created = {"purchases": [], "sales": [], "grs": []}

    # Purchase 1 — Shirt / Levi / Slim / Blue / MRP 1000, qty 3
    p1_codes = [f"{PFX}_BC{i}" for i in (1, 2, 3)]
    p1 = {
        "supplier": f"{PFX}_SUP_A",
        "invoice_no": f"{PFX}_INV_A",
        "invoice_date": "2026-01-15",
        "date": "2026-01-15",
        "ref_items": [{
            "item": f"{PFX}_SHIRT",
            "brand": f"{PFX}_LEVI",
            "fit": "Slim",
            "colour": "Blue",
            "selling_price": 1000,
            "sizes": {"M": 3},
            "barcodes": [{"code": c, "size": "M", "status": "in_stock"} for c in p1_codes],
        }],
    }
    r = requests.post(f"{API}/purchases", json=p1, timeout=30)
    assert r.status_code in (200, 201), r.text
    created["purchases"].append(r.json())

    # Purchase 2 — Jeans / Lee / Regular / Black / MRP 2000, qty 2
    p2_codes = [f"{PFX}_BC{i}" for i in (4, 5)]
    p2 = {
        "supplier": f"{PFX}_SUP_B",
        "invoice_no": f"{PFX}_INV_B",
        "invoice_date": "2026-01-15",
        "date": "2026-01-15",
        "ref_items": [{
            "item": f"{PFX}_JEANS",
            "brand": f"{PFX}_LEE",
            "fit": "Regular",
            "colour": "Black",
            "selling_price": 2000,
            "sizes": {"L": 2},
            "barcodes": [{"code": c, "size": "L", "status": "in_stock"} for c in p2_codes],
        }],
    }
    r = requests.post(f"{API}/purchases", json=p2, timeout=30)
    assert r.status_code in (200, 201), r.text
    created["purchases"].append(r.json())

    # Sale — sell 1 piece of Shirt (BC1)
    sale_payload = {
        "customer_name": "TEST_ITER17_CUST",
        "customer_phone": "",
        "payment_mode": "Cash",
        "subtotal": 1000,
        "discount": 0,
        "total": 1000,
        "items": [{
            "barcode": p1_codes[0],
            "item": f"{PFX}_SHIRT",
            "brand": f"{PFX}_LEVI",
            "fit": "Slim",
            "colour": "Blue",
            "size": "M",
            "mrp": 1000,
            "sell_price": 1000,
            "qty": 1,
        }],
    }
    r = requests.post(f"{API}/sales", json=sale_payload, timeout=30)
    assert r.status_code in (200, 201), r.text
    created["sales"].append(r.json())

    # Supplier Return (GR) — return 1 piece of Jeans (BC4) to SUP_B
    gr_payload = {
        "supplier": f"{PFX}_SUP_B",
        "invoice_no": f"{PFX}_GR_B",
        "invoice_date": "2026-01-16",
        "ref_invoice": f"{PFX}_INV_B",
        "date": "2026-01-16",
        "returned_barcodes": [p2_codes[0]],
        "ref_items": [{
            "item": f"{PFX}_JEANS",
            "brand": f"{PFX}_LEE",
            "fit": "Regular",
            "colour": "Black",
            "selling_price": 2000,
            "sizes": {"L": 1},
        }],
    }
    r = requests.post(f"{API}/grs", json=gr_payload, timeout=30)
    assert r.status_code in (200, 201), r.text
    created["grs"].append(r.json())

    yield {"created": created, "p1_codes": p1_codes, "p2_codes": p2_codes}

    # Teardown
    for s in created["sales"]:
        try: requests.delete(f"{API}/sales/{s.get('id')}", timeout=10)
        except Exception: pass
    for g in created["grs"]:
        try: requests.delete(f"{API}/grs/{g.get('id')}", timeout=10)
        except Exception: pass
    for p in created["purchases"]:
        try: requests.delete(f"{API}/purchases/{p.get('id')}", timeout=10)
        except Exception: pass


# --- Stock Summary new fields ---
class TestStockSummary:
    def test_summary_rows_have_new_fields(self, seeded):
        r = requests.get(f"{API}/stock-summary", timeout=30)
        assert r.status_code == 200
        body = r.json()
        assert "rows" in body and "totals" in body
        # totals object includes sold + returned
        for k in ("inward", "outward", "sold", "returned", "on_hand"):
            assert k in body["totals"], f"totals missing {k}"
        # Find seeded rows
        rows = body["rows"]
        shirt = next((r for r in rows if r.get("item") == f"{PFX}_SHIRT"), None)
        jeans = next((r for r in rows if r.get("item") == f"{PFX}_JEANS"), None)
        assert shirt is not None, "Shirt row missing"
        assert jeans is not None, "Jeans row missing"
        # All rows must contain new keys
        for row in (shirt, jeans):
            for k in ("sold", "returned", "barcodes", "inward", "on_hand", "mrp", "brand", "fit", "colour"):
                assert k in row, f"row missing {k}: {row}"
            assert isinstance(row["barcodes"], list)

    def test_shirt_bucket_sold_math(self, seeded):
        r = requests.get(f"{API}/stock-summary", timeout=30).json()
        shirt = next(r for r in r["rows"] if r.get("item") == f"{PFX}_SHIRT")
        assert shirt["inward"] == 3
        assert shirt["sold"] == 1
        assert shirt["returned"] == 0
        assert shirt["on_hand"] == 2  # 3 - 1
        # Barcodes array contains all 3 originally inwarded barcodes
        for c in seeded["p1_codes"]:
            assert c in shirt["barcodes"], f"{c} missing in shirt.barcodes"

    def test_jeans_bucket_returned_math(self, seeded):
        r = requests.get(f"{API}/stock-summary", timeout=30).json()
        jeans = next(r for r in r["rows"] if r.get("item") == f"{PFX}_JEANS")
        assert jeans["inward"] == 2
        assert jeans["sold"] == 0
        assert jeans["returned"] == 1
        assert jeans["on_hand"] == 1  # 2 - 1
        for c in seeded["p2_codes"]:
            assert c in jeans["barcodes"], f"{c} missing in jeans.barcodes"

    def test_totals_reflect_seeded_deltas(self, seeded):
        r = requests.get(f"{API}/stock-summary", timeout=30).json()
        # At minimum, the seeded rows contribute +5 inward, +1 sold, +1 returned, +3 on_hand.
        # Use the per-row aggregation (filtering to seeded items) for an exact assert.
        seeded_rows = [row for row in r["rows"] if row.get("item") in (f"{PFX}_SHIRT", f"{PFX}_JEANS")]
        s_inward = sum(row["inward"] for row in seeded_rows)
        s_sold = sum(row["sold"] for row in seeded_rows)
        s_returned = sum(row["returned"] for row in seeded_rows)
        s_onhand = sum(row["on_hand"] for row in seeded_rows)
        assert (s_inward, s_sold, s_returned, s_onhand) == (5, 1, 1, 3)


# --- Stock Ledger still works ---
class TestStockLedger:
    def test_ledger_returns_entries(self, seeded):
        r = requests.get(f"{API}/stock-ledger", timeout=30)
        assert r.status_code == 200
        entries = r.json()
        assert isinstance(entries, list)
        types = {(e.get("type") or "") for e in entries}
        directions = {(e.get("direction") or "") for e in entries}
        # The seeded data should have produced at least one inward + outward entry.
        assert "inward" in directions
        assert "outward" in directions
        # And at least one Purchase, Sale, Supplier Return type tag exists in catalog
        assert any("Purchase" in t for t in types)
        assert any("Sale" == t or "Sale" in t for t in types)
        assert any("Supplier Return" in t for t in types)
