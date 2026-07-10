"""Iteration 18 — Per-SKU detail endpoint regression.

Covers the new endpoint added at /app/backend/server.py ~line 2065:
  GET /api/stock-summary/sku-detail?item=&brand=&fit=&colour=&mrp=

Tests run against the live preview backend so they ride on the existing
seeded data (3 SKUs as noted in the iter17 report).
"""
import os
import requests
import pytest

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    # Fall back to reading frontend/.env (test agent runtime safeguard)
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
                break


# ---- Regression: legacy stock-summary still works ------------------------

def test_stock_summary_regression():
    r = requests.get(f"{BASE_URL}/api/stock-summary", timeout=20)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "rows" in data
    assert isinstance(data["rows"], list) and len(data["rows"]) >= 1
    sample = data["rows"][0]
    for k in ("item", "brand", "fit", "colour", "mrp",
              "inward", "sold", "returned", "on_hand", "barcodes"):
        assert k in sample, f"missing key {k} in stock-summary row"
    assert isinstance(sample["barcodes"], list)


# ---- New endpoint shape ---------------------------------------------------

JEANS_PARAMS = {
    "item": "JEANS", "brand": "HIGH COMMAND",
    "fit": "N.FIT", "colour": "", "mrp": 1399,
}


def _fetch_detail(params):
    r = requests.get(f"{BASE_URL}/api/stock-summary/sku-detail",
                     params=params, timeout=20)
    assert r.status_code == 200, r.text
    return r.json()


def test_sku_detail_shape_keys():
    d = _fetch_detail(JEANS_PARAMS)
    for k in ("item", "brand", "fit", "colour", "mrp",
             "barcodes", "counts", "supplier_returned"):
        assert k in d, f"top-level key {k} missing"
    assert isinstance(d["barcodes"], list)
    for k in ("total", "in_stock", "sold", "returned", "customer_returned"):
        assert k in d["counts"], f"counts.{k} missing"


def test_sku_detail_per_piece_row_fields():
    d = _fetch_detail(JEANS_PARAMS)
    assert len(d["barcodes"]) > 0
    row = d["barcodes"][0]
    # required keys per problem statement
    for k in ("code", "size", "status", "source", "ref", "party", "date"):
        assert k in row, f"per-piece field {k} missing"
    # status normalized to canonical values
    assert row["status"] in (
        "in_stock", "sold", "returned", "customer_returned"
    )


def test_sku_detail_counts_consistent_with_summary():
    """counts.total == len(barcodes) and in_stock+sold+returned+customer_returned == total."""
    d = _fetch_detail(JEANS_PARAMS)
    c = d["counts"]
    assert c["total"] == len(d["barcodes"]) , (c, len(d["barcodes"]))
    s = c["in_stock"] + c["sold"] + c["returned"] + c["customer_returned"]
    assert s == c["total"], f"{c} sums to {s}, expected {c['total']}"


def test_sku_detail_matches_stock_summary_row():
    """For the same SKU the new endpoint's totals should reconcile with
    the existing /api/stock-summary row (on_hand=in_stock, sold=sold,
    returned matches the summary's returned bucket)."""
    summary = requests.get(f"{BASE_URL}/api/stock-summary", timeout=20).json()
    jeans_row = next(
        r for r in summary["rows"]
        if r["item"].upper() == "JEANS" and r["brand"].upper() == "HIGH COMMAND"
        and r["fit"].upper() == "N.FIT"
    )
    d = _fetch_detail(JEANS_PARAMS)
    c = d["counts"]
    # in_stock should == on_hand from summary
    assert int(c["in_stock"]) == int(jeans_row["on_hand"]), (c, jeans_row)
    assert int(c["sold"]) == int(jeans_row["sold"])
    # 'returned' in summary covers supplier returns; new endpoint splits
    # supplier-returned (status 'returned') and customer-returned. Sum should
    # not exceed the summary 'returned' (which includes any outward non-sale).
    assert int(c["returned"]) + int(c["customer_returned"]) <= int(jeans_row["returned"]) + int(jeans_row["sold"])  # sanity


def test_sku_detail_sold_pieces_have_sale_enrichment_keys_present():
    """Sold rows should expose sale_bill / sale_date / customer keys (even
    if empty when sales collection has no matching barcode)."""
    d = _fetch_detail(JEANS_PARAMS)
    sold_rows = [r for r in d["barcodes"] if r["status"] == "sold"]
    if not sold_rows:
        pytest.skip("no sold pieces in this dataset to verify enrichment keys")
    for r in sold_rows:
        for k in ("sale_bill", "sale_date", "customer"):
            assert k in r, f"sold row missing key {k}"


def test_sku_detail_unknown_sku_returns_empty_counts():
    d = _fetch_detail({"item": "DOES_NOT_EXIST_XYZ", "brand": "NONE",
                       "fit": "NONE", "colour": "NONE", "mrp": 999999})
    assert d["counts"]["total"] == 0
    assert d["barcodes"] == []
