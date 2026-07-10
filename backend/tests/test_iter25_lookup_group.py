"""Iter 25 — Stock Check "full purchase entry" lookup.

Verifies that GET /api/barcodes/lookup-group/{code} returns the entire
ref_item (or co_purchase item) snapshot — every barcode in that entry
with its size + status, plus shared SKU info (brand/item/fit/colour/MRP)
and aggregate counts.
"""
import os
import uuid
import requests


API = os.environ.get("API") or "http://localhost:8001/api"


def _post(path, payload, **kwargs):
    return requests.post(f"{API}{path}", json=payload, timeout=15, **kwargs)


def _get(path, **kwargs):
    return requests.get(f"{API}{path}", timeout=15, **kwargs)


def _seed_purchase_with_three_sizes():
    """Create a purchase with one ref_item containing 3 different
    barcodes (sizes 28, 30, 32) so we can verify the group lookup."""
    invoice = f"INV-{uuid.uuid4().hex[:6].upper()}"
    codes = [f"BC-{uuid.uuid4().hex[:8].upper()}" for _ in range(3)]
    purchase = {
        "vendor_name": "TEST_VENDOR_GROUP",
        "supplier": "TEST_VENDOR_GROUP",
        "invoice_no": invoice,
        "invoice_date": "2026-06-26",
        "ref_items": [{
            "item": "TEST_GROUP_JEANS", "brand": "GTST", "fit": "SLIM",
            "colour": "BLACK",
            "qty": 3, "mrp": 1500, "purchase_price": 700,
            "selling_price": 1400, "selling_discount": 50,
            "category": "DENIM", "gst_pct": 5,
            "barcodes": [
                {"code": codes[0], "size": "28", "status": "in_stock"},
                {"code": codes[1], "size": "30", "status": "in_stock"},
                {"code": codes[2], "size": "32", "status": "in_stock"},
            ],
        }],
    }
    # Some installations expect /purchases payload to use `items` instead
    # of `ref_items`; try both for robustness.
    r = _post("/purchases", purchase)
    if r.status_code != 200:
        purchase["items"] = purchase.pop("ref_items")
        r = _post("/purchases", purchase)
    assert r.status_code == 200, r.text
    return invoice, codes


def test_lookup_group_returns_all_barcodes_for_entry():
    invoice, codes = _seed_purchase_with_three_sizes()
    # Scan the middle barcode.
    r = _get(f"/barcodes/lookup-group/{codes[1]}")
    assert r.status_code == 200, r.text
    d = r.json()
    assert d is not None
    assert d["code"] == codes[1]
    assert d["source"] == "purchase"
    assert d["invoice_no"] == invoice
    # Shared SKU info bubbles up.
    assert d["item"] == "TEST_GROUP_JEANS"
    assert d["brand"] == "GTST"
    assert d["fit"] == "SLIM"
    assert d["colour"] == "BLACK"
    assert float(d["selling_price"]) == 1400.0
    # All 3 barcodes returned with sizes + statuses.
    bcs = d.get("barcodes") or []
    assert len(bcs) == 3
    sizes = sorted(bc["size"] for bc in bcs)
    assert sizes == ["28", "30", "32"]
    # Each barcode is 'in_stock' until something happens.
    assert all((bc["status"] == "in_stock") for bc in bcs)
    # Aggregate counts.
    assert d["in_stock_count"] == 3
    assert d["sold_count"] == 0
    assert d["total_count"] == 3
    # Scanned-barcode metadata.
    assert d["scanned_size"] == "30"
    assert d["scanned_status"] == "in_stock"


def test_lookup_group_reflects_sold_status_after_sale():
    invoice, codes = _seed_purchase_with_three_sizes()
    # Sell the FIRST piece.
    sale = {
        "customer_phone": "", "customer_name": "TEST_GROUP_BUYER",
        "total": 1400, "subtotal": 1500, "discount": 100,
        "items": [{
            "barcode": codes[0], "item": "TEST_GROUP_JEANS", "brand": "GTST",
            "size": "28", "qty": 1, "mrp": 1500, "sub_total": 1500,
            "dis_rs": 100, "total": 1400, "sell_price": 1400,
            "salesperson_number": "ABC",
        }],
    }
    s = _post("/sales", sale)
    assert s.status_code == 200, s.text

    # Now scan ANY barcode from the entry — the lookup should reflect
    # the sold piece in the per-barcode status + counts.
    r = _get(f"/barcodes/lookup-group/{codes[2]}")
    assert r.status_code == 200, r.text
    d = r.json()
    bcs = {bc["code"]: bc["status"] for bc in d["barcodes"]}
    assert bcs[codes[0]] == "sold"
    assert bcs[codes[1]] == "in_stock"
    assert bcs[codes[2]] == "in_stock"
    assert d["in_stock_count"] == 2
    assert d["sold_count"] == 1
    assert d["total_count"] == 3
    assert d["scanned_status"] == "in_stock"
    assert d["scanned_size"] == "32"


def test_lookup_group_returns_null_for_unknown_code():
    r = _get(f"/barcodes/lookup-group/BC-DOES-NOT-EXIST-{uuid.uuid4().hex[:6]}")
    assert r.status_code == 200, r.text
    assert r.json() is None
