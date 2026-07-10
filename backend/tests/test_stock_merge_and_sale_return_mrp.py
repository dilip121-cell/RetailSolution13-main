"""Tests for the three new changes in iter 16.

Coverage:
  - POST /api/sale-returns persists `mrp` field.
  - GET /api/stock-ledger Customer Return uses src purchase mrp (selling_price)
    and inherits item/brand/fit/colour when missing.
  - GET /api/stock-summary buckets Customer Return into SAME row as the
    Purchase row (no phantom row at discounted sell_price).
"""

import os
import uuid
import time
import requests
import pytest

def _read_frontend_env(key):
    try:
        with open('/app/frontend/.env', 'r') as f:
            for line in f:
                line = line.strip()
                if line.startswith(f'{key}='):
                    return line.split('=', 1)[1].strip()
    except Exception:
        return None
    return None


BASE_URL = (os.environ.get('REACT_APP_BACKEND_URL') or _read_frontend_env('REACT_APP_BACKEND_URL') or '').rstrip('/')
assert BASE_URL, "REACT_APP_BACKEND_URL not configured"
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def seed(session):
    """Seed a unique purchase + sale + sale-return, return ids/keys + cleanup."""
    tag = uuid.uuid4().hex[:8].upper()
    supplier = f"TEST_SUP_{tag}"
    invoice_no = f"TEST_INV_{tag}"
    item_name = f"TEST_ITEM_{tag}"
    brand = "TESTBRAND"
    fit = "TESTFIT"
    colour = "TESTCOL"
    selling_price = 999.0
    selling_discount = 99.0

    purchase_payload = {
        "supplier": supplier,
        "invoice_no": invoice_no,
        "invoice_date": "2026-01-15",
        "gross": 1000.0,
        "discount": 0.0,
        "cgst": 0.0,
        "sgst": 0.0,
        "igst": 0.0,
        "gst_amount": 0.0,
        "round_off": 0.0,
        "net": 1000.0,
        "ref_items": [{
            "item": item_name,
            "brand": brand,
            "fit": fit,
            "colour": colour,
            "purchase_price": 500.0,
            "purchase_discount": 0.0,
            "cgst": 0.0,
            "sgst": 0.0,
            "igst": 0.0,
            "selling_price": selling_price,
            "selling_discount": selling_discount,
            "size_type": "alpha",
            "sizes": {"M": 2},
            "qty": 2,
            "barcodes": [],
        }],
    }
    r = session.post(f"{API}/purchases", json=purchase_payload)
    assert r.status_code == 200, f"create purchase failed: {r.status_code} {r.text}"
    purchase = r.json()
    purchase_id = purchase['id']

    # Backend auto-generates barcodes — fetch them back
    r = session.get(f"{API}/purchases")
    assert r.status_code == 200
    found = next((p for p in r.json() if p['id'] == purchase_id), None)
    assert found, "Created purchase not found in list"
    ref_item = found['ref_items'][0]
    barcodes = ref_item.get('barcodes') or []
    assert len(barcodes) == 2, f"Expected 2 barcodes, got {len(barcodes)}: {barcodes}"
    bc_to_sell = barcodes[0]['code']

    # POST a sale at the discounted sell_price
    sell_price = selling_price - selling_discount  # 900
    sale_payload = {
        "bill_no": "",  # backend allocates
        "items": [{
            "barcode": bc_to_sell,
            "item": item_name,
            "brand": brand,
            "fit": fit,
            "colour": colour,
            "size": "M",
            "mrp": selling_price,
            "sell_price": sell_price,
            "selling_price": selling_price,
        }],
        "subtotal": sell_price,
        "total": sell_price,
        "payment_mode": "Cash",
        "customer_phone": "",
        "customer_name": f"TEST_CUST_{tag}",
    }
    r = session.post(f"{API}/sales", json=sale_payload)
    assert r.status_code == 200, f"create sale failed: {r.status_code} {r.text}"
    sale = r.json()

    # Sale return — POST /api/sale-returns body {"barcode": bc, "reason": "..."}
    r = session.post(f"{API}/sale-returns", json={"barcode": bc_to_sell, "reason": "customer_choice"})
    assert r.status_code == 200, f"create sale-return failed: {r.status_code} {r.text}"
    sale_return = r.json()

    info = {
        "tag": tag,
        "supplier": supplier,
        "invoice_no": invoice_no,
        "item_name": item_name,
        "brand": brand,
        "fit": fit,
        "colour": colour,
        "selling_price": selling_price,
        "selling_discount": selling_discount,
        "sell_price": sell_price,
        "barcode": bc_to_sell,
        "purchase_id": purchase_id,
        "sale_id": sale['id'],
        "sale_return_id": sale_return['id'],
        "sale_return": sale_return,
    }
    yield info

    # Teardown
    try:
        session.delete(f"{API}/sale-returns/{sale_return['id']}")
    except Exception:
        pass
    try:
        session.delete(f"{API}/sales/{sale['id']}")
    except Exception:
        pass
    try:
        session.delete(f"{API}/purchases/{purchase_id}")
    except Exception:
        pass


def test_sale_return_persists_mrp_field(seed):
    """POST /api/sale-returns now stores `mrp` on the return record (line item mrp)."""
    sr = seed['sale_return']
    assert 'mrp' in sr, f"sale_return record missing `mrp` field: keys={list(sr.keys())}"
    assert float(sr['mrp']) == float(seed['selling_price']), (
        f"Expected mrp={seed['selling_price']}, got {sr['mrp']}"
    )


def test_stock_ledger_customer_return_uses_source_mrp(session, seed):
    """Customer Return entry in stock-ledger must have mrp == original purchase selling_price."""
    r = session.get(f"{API}/stock-ledger")
    assert r.status_code == 200
    ledger = r.json()
    # Find the CR entry for our sale_return id
    cr = next((e for e in ledger if e.get('type') == 'Customer Return' and e.get('id') == seed['sale_return_id']), None)
    assert cr is not None, "Customer Return entry not found in stock-ledger"
    assert float(cr['mrp']) == float(seed['selling_price']), (
        f"CR mrp expected {seed['selling_price']}, got {cr['mrp']}. "
        f"This indicates the barcode→source-MRP fallback is broken."
    )
    # Inheritance: item / brand / fit / colour must come from src purchase
    assert cr.get('item') == seed['item_name'], f"item not inherited: {cr.get('item')}"
    assert cr.get('brand') == seed['brand'], f"brand not inherited: {cr.get('brand')}"
    assert cr.get('fit') == seed['fit'], f"fit not inherited: {cr.get('fit')}"
    assert cr.get('colour') == seed['colour'], f"colour not inherited: {cr.get('colour')}"


def test_stock_summary_merges_customer_return_into_purchase_row(session, seed):
    """Customer Return must fold into the SAME SKU bucket as the Purchase (no phantom row)."""
    r = session.get(f"{API}/stock-summary")
    assert r.status_code == 200
    data = r.json()
    rows = data.get('rows') or []
    # Filter rows for our test SKU
    matching = [
        row for row in rows
        if (row.get('item') or '').strip() == seed['item_name']
        and (row.get('brand') or '').strip() == seed['brand']
        and (row.get('fit') or '').strip() == seed['fit']
        and (row.get('colour') or '').strip() == seed['colour']
    ]
    assert len(matching) == 1, (
        f"Expected EXACTLY 1 row for the test SKU (Customer Return must merge into Purchase row), "
        f"got {len(matching)}: {matching}"
    )
    row = matching[0]
    # Purchase added 2 inward + Customer Return added 1 inward = 3 inward
    # Sale outward = 1
    # on_hand = 3 - 1 = 2 (back to original after return)
    assert float(row['mrp']) == float(seed['selling_price']), f"row mrp mismatch: {row['mrp']}"
    assert float(row['inward']) == 3.0, f"Expected inward=3, got {row['inward']}"
    assert float(row['outward']) == 1.0, f"Expected outward=1, got {row['outward']}"
    assert float(row['on_hand']) == 2.0, f"Expected on_hand=2 (back to original), got {row['on_hand']}"


def test_no_phantom_row_at_discounted_sell_price(session, seed):
    """Explicitly assert there is NO stock-summary row at the discounted sell_price (900)."""
    r = session.get(f"{API}/stock-summary")
    rows = r.json().get('rows') or []
    phantom = [
        row for row in rows
        if (row.get('item') or '').strip() == seed['item_name']
        and abs(float(row.get('mrp') or 0) - float(seed['sell_price'])) < 0.01
    ]
    assert phantom == [], f"Phantom row at discounted sell_price (900) found: {phantom}"
