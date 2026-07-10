"""Smoke tests for POS Sale flow used by the new Billing > New Bill tab."""
import os
import uuid
import requests
import pytest

BASE = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
assert BASE, "REACT_APP_BACKEND_URL must be set"
API = f"{BASE}/api"


SEED_BARCODE = "1099UD"  # invoice 26 / MK CREATION
ALT_BARCODE = "1099M3"


@pytest.fixture(scope="module")
def cleanup_ids():
    ids = {"sales": []}
    yield ids
    # Cleanup created sales (this also reverts barcode statuses).
    for sid in ids["sales"]:
        try:
            requests.delete(f"{API}/sales/{sid}", timeout=10)
        except Exception:
            pass


def _ensure_in_stock(code):
    r = requests.get(f"{API}/barcodes/lookup/{code}", timeout=10)
    if r.status_code == 200 and r.json().get("status") == "sold":
        # find recent sale containing this barcode and delete it to revert
        sl = requests.get(f"{API}/sales", timeout=10).json()
        for s in sl:
            if any((it.get("barcode") == code) for it in s.get("items", [])):
                requests.delete(f"{API}/sales/{s['id']}", timeout=10)
                break


def test_barcode_lookup_for_pos(cleanup_ids):
    _ensure_in_stock(SEED_BARCODE)
    r = requests.get(f"{API}/barcodes/lookup/{SEED_BARCODE}", timeout=10)
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["code"] == SEED_BARCODE
    assert b["status"] == "in_stock"
    assert "selling_price" in b
    assert isinstance(b["selling_price"], (int, float))


def test_create_sale_via_pos_payload(cleanup_ids):
    _ensure_in_stock(SEED_BARCODE)
    lookup = requests.get(f"{API}/barcodes/lookup/{SEED_BARCODE}", timeout=10).json()
    mrp = float(lookup.get("selling_price") or 0)
    disc_rs = float(lookup.get("selling_discount") or 0)
    total = max(0, mrp - disc_rs)
    gst = round(total * 0.05, 2)
    final = round(total + gst, 2)
    payload = {
        "customer_phone": f"TEST{uuid.uuid4().hex[:6]}",
        "customer_name": "TEST_POS_CUST",
        "payment_mode": "Cash",
        "items": [{
            "barcode": SEED_BARCODE,
            "item": lookup.get("item_name") or lookup.get("item") or "",
            "qty": 1, "mrp": mrp, "sub_total": mrp,
            "dis_pct": (disc_rs / mrp * 100) if mrp else 0,
            "dis_rs": disc_rs, "total": total,
            "selling_discount": disc_rs, "sell_price": total,
            "source": lookup.get("source"), "source_id": lookup.get("source_id"),
            "invoice_no": lookup.get("invoice_no"),
            "salesperson_number": "ABC",
        }],
        "subtotal": mrp,
        "discount": disc_rs,
        "total": final,
    }
    r = requests.post(f"{API}/sales", json=payload, timeout=20)
    assert r.status_code in (200, 201), r.text
    sale = r.json()
    assert "id" in sale and "bill_no" in sale
    assert sale["payment_mode"] == "Cash"
    assert len(sale["items"]) == 1
    cleanup_ids["sales"].append(sale["id"])

    # Verify barcode is marked sold
    b = requests.get(f"{API}/barcodes/lookup/{SEED_BARCODE}", timeout=10).json()
    assert b["status"] == "sold"


def test_create_sale_card_mode(cleanup_ids):
    _ensure_in_stock(ALT_BARCODE)
    lookup = requests.get(f"{API}/barcodes/lookup/{ALT_BARCODE}", timeout=10).json()
    if lookup.get("status") != "in_stock":
        pytest.skip("ALT barcode not in stock")
    mrp = float(lookup.get("selling_price") or 0)
    payload = {
        "customer_phone": "", "customer_name": "",
        "payment_mode": "Card",
        "items": [{
            "barcode": ALT_BARCODE, "item": lookup.get("item_name") or "",
            "qty": 1, "mrp": mrp, "sub_total": mrp,
            "dis_pct": 0, "dis_rs": 0, "total": mrp,
            "selling_discount": 0, "sell_price": mrp,
            "source": lookup.get("source"), "source_id": lookup.get("source_id"),
            "invoice_no": lookup.get("invoice_no"),
            "salesperson_number": "ABC",
        }],
        "subtotal": mrp, "discount": 0, "total": round(mrp * 1.05, 2),
    }
    r = requests.post(f"{API}/sales", json=payload, timeout=20)
    assert r.status_code in (200, 201), r.text
    sale = r.json()
    assert sale["payment_mode"] == "Card"
    cleanup_ids["sales"].append(sale["id"])
