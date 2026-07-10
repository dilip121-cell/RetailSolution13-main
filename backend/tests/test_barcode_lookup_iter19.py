"""Iteration 19 — Barcode lookup PREFERS in_stock piece.

Backend GET /api/barcodes/lookup/{code} must return a piece whose
per-piece status='in_stock' whenever at least one such piece exists,
even if the first matching piece in the storage array has status='sold'.
Only when no in-stock piece remains should it surface a 'sold' or
'returned' piece.

Also confirms /api/stock-summary/sku-detail still returns one row per
piece (used by the new grouped UI) and that sale-return restocks a
barcode back to in_stock (regression for create_sale_return).
"""
import os
import requests
import pytest

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
                break


JEANS_PARAMS = {
    "item": "JEANS", "brand": "HIGH COMMAND",
    "fit": "N.FIT", "colour": "", "mrp": 1399,
}


def _fetch_sku_detail():
    r = requests.get(f"{BASE_URL}/api/stock-summary/sku-detail",
                     params=JEANS_PARAMS, timeout=20)
    assert r.status_code == 200, r.text
    return r.json()


def _lookup(code):
    r = requests.get(f"{BASE_URL}/api/barcodes/lookup/{code}", timeout=20)
    assert r.status_code == 200, r.text
    return r.json()


# ---- 1. lookup prefers in_stock ------------------------------------------

def test_lookup_returns_in_stock_when_mixed_status_pieces_exist():
    """For barcode 11391001 the seed has both sold and in_stock pieces; the
    lookup endpoint MUST return status='in_stock' (the prefer-in-stock
    sort gate)."""
    detail = _fetch_sku_detail()
    rows_by_code = {}
    for row in detail["barcodes"]:
        rows_by_code.setdefault(row["code"], []).append(row["status"])

    # Need at least one barcode whose pieces include in_stock AND sold
    target = None
    for code, statuses in rows_by_code.items():
        if "in_stock" in statuses and "sold" in statuses:
            target = code
            break
    if not target:
        pytest.skip("No barcode with mixed in_stock+sold pieces in seed dataset")

    look = _lookup(target)
    assert look is not None, f"lookup returned None for {target}"
    assert look["code"] == target
    assert look["status"] == "in_stock", (
        f"Expected in_stock for {target} (statuses={rows_by_code[target]}) "
        f"but got {look['status']}"
    )


def test_lookup_returns_sold_when_no_in_stock_pieces_remain():
    """If every piece for a barcode is non-in_stock, the lookup falls
    through to sold/returned. We synthesize this by finding a barcode
    whose pieces are entirely sold OR returned."""
    detail = _fetch_sku_detail()
    rows_by_code = {}
    for row in detail["barcodes"]:
        rows_by_code.setdefault(row["code"], []).append(row["status"])

    fully_consumed = [
        c for c, ss in rows_by_code.items()
        if all(s != "in_stock" for s in ss) and len(ss) > 0
    ]
    if not fully_consumed:
        pytest.skip("No fully consumed (no-in-stock) barcode in seed dataset")
    code = fully_consumed[0]
    look = _lookup(code)
    assert look is not None
    assert look["status"] in ("sold", "returned", "customer_returned"), look


def test_lookup_unknown_barcode_returns_none():
    r = requests.get(f"{BASE_URL}/api/barcodes/lookup/DOES_NOT_EXIST_XYZ", timeout=20)
    assert r.status_code == 200
    assert r.json() is None


# ---- 2. sku-detail still returns one row per piece -----------------------

def test_sku_detail_still_per_piece_rows():
    """The new grouped UI does the grouping client-side, so the backend
    must continue to return ONE row per piece (not pre-grouped)."""
    d = _fetch_sku_detail()
    rows = d["barcodes"]
    assert len(rows) == d["counts"]["total"], (
        f"Expected one row per piece (total={d['counts']['total']}) but "
        f"got {len(rows)}"
    )
    # Each row should have the per-piece status field
    for r in rows:
        assert r["status"] in (
            "in_stock", "sold", "returned", "customer_returned"
        )


# ---- 3. sale-return restocks barcode -------------------------------------

def test_sale_return_restocks_barcode_to_in_stock():
    """Regression: create a sale-return for a currently-sold barcode and
    confirm /api/barcodes/lookup reports it as in_stock again. Skipped if
    no sold piece exists."""
    detail = _fetch_sku_detail()
    sold_rows = [r for r in detail["barcodes"] if r["status"] == "sold"]
    if not sold_rows:
        pytest.skip("No sold piece available to test sale-return restock")
    code = sold_rows[0]["code"]

    # POST sale return
    r = requests.post(
        f"{BASE_URL}/api/sale-returns",
        json={"barcode": code, "reason": "customer_choice"},
        timeout=20,
    )
    assert r.status_code in (200, 201), r.text
    return_doc = r.json()
    assert return_doc["barcode"] == code

    # Lookup must now reflect in_stock for this code (because the sold
    # piece flipped back to in_stock AND the prefer-in-stock sort
    # would pick the freshly-restocked piece anyway).
    look = _lookup(code)
    assert look is not None
    assert look["status"] == "in_stock", look

    # Cleanup — undo the sale-return so the dataset is unchanged
    rid = return_doc.get("id")
    if rid:
        requests.delete(f"{BASE_URL}/api/sale-returns/{rid}", timeout=20)
