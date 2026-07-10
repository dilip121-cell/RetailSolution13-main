"""Tests for 8-digit barcode generation + Payment CRUD (PUT/DELETE)."""
import os
import uuid
import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"


# ---------------- 8-digit barcode tests ----------------

class TestPurchaseBarcodes:
    def test_alpha_sizes_purchase_format(self):
        payload = {
            "supplier": "TEST_SUP_BC",
            "invoice_no": f"TEST_INV_{uuid.uuid4().hex[:8]}",
            "invoice_date": "2026-01-15",
            "ref_items": [{
                "item": "SHIRT", "fit": "REGULAR", "colour": "BLUE",
                "selling_discount": 99,
                "sizes": {"S": 2, "M": 2, "L": 2, "XL": 2},
            }],
        }
        r = requests.post(f"{API}/purchases", json=payload)
        assert r.status_code == 200, r.text
        data = r.json()
        ri = data['ref_items'][0]
        codes_by_size = {}
        for bc in ri['barcodes']:
            codes_by_size.setdefault(bc['size'], []).append(bc['code'])
            assert bc['status'] == 'in_stock'
            assert len(bc['code']) == 8, f"Expected 8-digit barcode, got {bc['code']}"
            assert bc['code'].isdigit()
        # 8 pieces total (2 per size x 4 sizes)
        all_codes = [bc['code'] for bc in ri['barcodes']]
        assert len(all_codes) == 8
        # All pieces of same SKU share same code -> 4 unique codes
        assert len(set(all_codes)) == 4
        # Expected: 10990601 (S), 10990602 (M), 10990603 (L), 10990604 (XL)
        assert codes_by_size['S'][0] == "10990601", f"S got {codes_by_size['S'][0]}"
        assert codes_by_size['M'][0] == "10990602"
        assert codes_by_size['L'][0] == "10990603"
        assert codes_by_size['XL'][0] == "10990604"
        # Cleanup
        requests.delete(f"{API}/purchases/{data['id']}")

    def test_numeric_sizes_ranking(self):
        payload = {
            "supplier": "TEST_SUP_NUM",
            "invoice_no": f"TEST_INV_{uuid.uuid4().hex[:8]}",
            "invoice_date": "2026-01-15",
            "ref_items": [{
                "item": "PANT", "fit": "SLIM", "colour": "BLACK",
                "selling_discount": 50,
                "sizes": {"30": 1, "28": 2, "32": 1},
            }],
        }
        r = requests.post(f"{API}/purchases", json=payload)
        assert r.status_code == 200, r.text
        data = r.json()
        ri = data['ref_items'][0]
        # Map size->rank suffix (last 2 digits)
        size_rank = {bc['size']: bc['code'][-2:] for bc in ri['barcodes']}
        assert size_rank.get('28') == "01", f"28 -> {size_rank.get('28')}"
        assert size_rank.get('30') == "02", f"30 -> {size_rank.get('30')}"
        assert size_rank.get('32') == "03", f"32 -> {size_rank.get('32')}"
        # First digit must be "1" (purchase)
        for bc in ri['barcodes']:
            assert bc['code'][0] == "1"
            assert len(bc['code']) == 8
        # 4 pieces total: 2+1+1
        assert len(ri['barcodes']) == 4
        requests.delete(f"{API}/purchases/{data['id']}")


class TestCOPurchaseBarcodes:
    def test_co_purchase_starts_with_2(self):
        payload = {
            "supplier": "TEST_CO_SUP",
            "challan": f"TEST_CH_{uuid.uuid4().hex[:8]}",
            "date": "2026-01-15",
            "items": [{
                "name": "TSHIRT", "fit": "SLIM", "colour": "RED",
                "selling_discount": 200,
                "sizes": {"M": 1, "L": 1},
            }],
            "total_qty": 2, "final_amount": 1000,
        }
        r = requests.post(f"{API}/co-purchases", json=payload)
        assert r.status_code == 200, r.text
        data = r.json()
        it = data['items'][0]
        assert len(it['barcodes']) == 2
        for bc in it['barcodes']:
            assert len(bc['code']) == 8
            assert bc['code'][0] == "2", f"CO barcode should start with 2, got {bc['code']}"
            assert bc['code'][1:4] == "200"
        requests.delete(f"{API}/co-purchases/{data['id']}")


# ---------------- Payment CRUD tests ----------------

class TestPaymentCRUD:
    def test_create_update_delete(self):
        # Create
        payload = {
            "supplier": "TEST_PSUP",
            "invoice_no": f"TEST_PINV_{uuid.uuid4().hex[:6]}",
            "invoice_date": "2026-01-10",
            "amount": 500.0,
            "payment_date": "2026-01-15",
            "payment_mode": "Cash",
            "reference": "init",
        }
        r = requests.post(f"{API}/payments", json=payload)
        assert r.status_code == 200, r.text
        created = r.json()
        pid = created['id']
        original_created_at = created.get('created_at')
        assert created['amount'] == 500.0
        assert original_created_at

        # Update amount + mode + reference
        upd_payload = {**payload, "amount": 750.0, "payment_mode": "UPI", "reference": "TXN123"}
        r = requests.put(f"{API}/payments/{pid}", json=upd_payload)
        assert r.status_code == 200, r.text
        updated = r.json()
        assert updated['id'] == pid
        assert updated['amount'] == 750.0
        assert updated['payment_mode'] == "UPI"
        assert updated['reference'] == "TXN123"
        assert 'updated_at' in updated

        # GET verify persisted
        r = requests.get(f"{API}/payments")
        assert r.status_code == 200
        found = next((p for p in r.json() if p.get('id') == pid), None)
        assert found is not None
        assert found['amount'] == 750.0
        assert found['payment_mode'] == "UPI"
        assert found.get('created_at') == original_created_at, "created_at must be preserved"

        # Delete
        r = requests.delete(f"{API}/payments/{pid}")
        assert r.status_code == 200
        assert r.json().get('success') is True

        # Verify removed
        r = requests.get(f"{API}/payments")
        assert all(p.get('id') != pid for p in r.json())


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
