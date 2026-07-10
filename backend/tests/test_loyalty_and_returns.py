"""Tests for iteration 13: loyalty engine + sale-return reason."""
import os
import uuid
import pytest
import requests
from concurrent.futures import ThreadPoolExecutor
from dotenv import load_dotenv

load_dotenv("/app/frontend/.env")
BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"

PHONE_NEW = f"99000{uuid.uuid4().hex[:5]}"
PHONE_EXISTING = f"98000{uuid.uuid4().hex[:5]}"

_created = {"customers": [], "sales": [], "sale_returns": [], "purchases": []}


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    # Restore defaults
    try:
        requests.put(f"{API}/loyalty-config",
                     json={"earn_threshold": 100, "redeem_value": 1, "min_redemption": 50},
                     timeout=10)
    except Exception:
        pass
    for sid in _created["sale_returns"]:
        try: requests.delete(f"{API}/sale-returns/{sid}", timeout=10)
        except Exception: pass
    for sid in _created["sales"]:
        try: requests.delete(f"{API}/sales/{sid}", timeout=10)
        except Exception: pass
    for cid in _created["customers"]:
        try: requests.delete(f"{API}/customers/{cid}", timeout=10)
        except Exception: pass
    for pid in _created["purchases"]:
        try: requests.delete(f"{API}/purchases/{pid}", timeout=10)
        except Exception: pass


# ============ Loyalty config ============

class TestLoyaltyConfig:
    def test_get_defaults(self):
        # Make sure we start from defaults
        requests.put(f"{API}/loyalty-config",
                     json={"earn_threshold": 100, "redeem_value": 1, "min_redemption": 50},
                     timeout=10)
        r = requests.get(f"{API}/loyalty-config", timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert d["earn_threshold"] == 100
        assert d["redeem_value"] == 1
        assert d["min_redemption"] == 50

    def test_put_persists(self):
        payload = {"earn_threshold": 50, "redeem_value": 0.5, "min_redemption": 25}
        r = requests.put(f"{API}/loyalty-config", json=payload, timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert d["earn_threshold"] == 50
        assert d["redeem_value"] == 0.5
        assert d["min_redemption"] == 25
        # Verify via GET
        r2 = requests.get(f"{API}/loyalty-config", timeout=10)
        d2 = r2.json()
        assert d2["earn_threshold"] == 50
        assert d2["redeem_value"] == 0.5
        assert d2["min_redemption"] == 25
        # Restore defaults
        requests.put(f"{API}/loyalty-config",
                     json={"earn_threshold": 100, "redeem_value": 1, "min_redemption": 50},
                     timeout=10)


# ============ Loyalty by-phone ============

class TestLoyaltyByPhone:
    def test_unknown_phone(self):
        r = requests.get(f"{API}/loyalty/by-phone/{PHONE_NEW}_unknown", timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert d["points"] == 0
        assert d["customer_id"] is None
        assert d["can_redeem_value"] == 0

    def test_known_customer_with_points(self):
        # Create a customer with 10 pts
        cust = {"phone": PHONE_EXISTING, "name": "TEST_LOYALTY_Known", "loyalty_points": 10}
        r = requests.post(f"{API}/customers", json=cust, timeout=10)
        assert r.status_code == 200
        cust_doc = r.json()
        _created["customers"].append(cust_doc["id"])
        # Lookup
        r2 = requests.get(f"{API}/loyalty/by-phone/{PHONE_EXISTING}", timeout=10)
        d = r2.json()
        assert d["points"] == 10
        assert d["customer_id"] == cust_doc["id"]
        # default redeem_value=1, so can_redeem_value = 10
        assert d["can_redeem_value"] == 10


# ============ Loyalty crediting / redemption via /api/sales ============

class TestLoyaltySalesCredit:
    def test_sale_credits_points_auto_creates_customer(self):
        phone = f"97{uuid.uuid4().hex[:8]}"
        sale = {
            "customer_phone": phone,
            "customer_name": "TEST_LOYALTY_AutoStub",
            "total": 520,
            "items": [{"barcode": "", "sell_price": 520, "salesperson_number": "ABC"}],
        }
        r = requests.post(f"{API}/sales", json=sale, timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        _created["sales"].append(d["id"])
        # 520 // 100 == 5
        assert d["points_earned"] == 5
        assert d["points_balance_after"] == 5
        # Verify customer was created
        r2 = requests.get(f"{API}/loyalty/by-phone/{phone}", timeout=10)
        d2 = r2.json()
        assert d2["points"] == 5
        if d2.get("customer_id"):
            _created["customers"].append(d2["customer_id"])

    def test_redemption_clamped_and_balance(self):
        # Create customer with 10 pts
        phone = f"97{uuid.uuid4().hex[:8]}"
        rc = requests.post(f"{API}/customers",
                           json={"phone": phone, "name": "TEST_LOYALTY_Redeem", "loyalty_points": 10},
                           timeout=10)
        cust = rc.json()
        _created["customers"].append(cust["id"])
        # Sell ₹520 with points_redeemed=5
        sale = {
            "customer_phone": phone,
            "customer_name": "TEST_LOYALTY_Redeem",
            "total": 520,
            "points_redeemed": 5,
            "items": [{"barcode": "", "sell_price": 520, "salesperson_number": "ABC"}],
        }
        r = requests.post(f"{API}/sales", json=sale, timeout=15)
        assert r.status_code == 200, r.text
        d = r.json()
        _created["sales"].append(d["id"])
        assert d["points_redeemed"] == 5
        assert d["points_earned"] == 5
        # 10 - 5 + 5 = 10
        assert d["points_balance_after"] == 10

    def test_redeem_more_than_available_clamped(self):
        phone = f"97{uuid.uuid4().hex[:8]}"
        rc = requests.post(f"{API}/customers",
                           json={"phone": phone, "name": "TEST_LOYALTY_Clamp", "loyalty_points": 3},
                           timeout=10)
        cust = rc.json()
        _created["customers"].append(cust["id"])
        sale = {
            "customer_phone": phone,
            "customer_name": "TEST_LOYALTY_Clamp",
            "total": 200,
            "points_redeemed": 50,
            "items": [{"barcode": "", "sell_price": 200, "salesperson_number": "ABC"}],
        }
        r = requests.post(f"{API}/sales", json=sale, timeout=15)
        d = r.json()
        _created["sales"].append(d["id"])
        # Available was 3 → clamp redemption to 3
        assert d["points_redeemed"] == 3
        # earned = 200//100 = 2; balance = 3 - 3 + 2 = 2
        assert d["points_earned"] == 2
        assert d["points_balance_after"] == 2


# ============ Atomic bill_no under concurrency ============

class TestAtomicBillNo:
    def test_concurrent_sales_unique_bill_no(self):
        def post_sale(i):
            return requests.post(f"{API}/sales",
                                 json={"total": 100, "items": [{"sell_price": 100}]},
                                 timeout=15)
        with ThreadPoolExecutor(max_workers=5) as ex:
            results = list(ex.map(post_sale, range(5)))
        bill_nos = []
        for r in results:
            assert r.status_code == 200
            d = r.json()
            _created["sales"].append(d["id"])
            bill_nos.append(d["bill_no"])
        # All unique
        assert len(set(bill_nos)) == len(bill_nos), f"Duplicate bill_nos: {bill_nos}"
        # Format MJ/<FY>/<NNNNN>
        for bn in bill_nos:
            assert bn.startswith("MJ/"), bn
            parts = bn.split("/")
            assert len(parts) == 3 and len(parts[2]) == 5


# ============ Sale return reason ============

class TestSaleReturnReason:
    def _create_purchase_with_one_barcode(self):
        """Create a purchase via /api/purchases so the barcode lookup works."""
        purchase = {
            "supplier": "TEST_RET_Supp",
            "invoice_no": f"TESTRET-{uuid.uuid4().hex[:6]}",
            "invoice_date": "2026-01-01",
            "ref_items": [{
                "item": "TEST_RET_Item",
                "qty": 1,
                "selling_price": 300,
                "selling_discount": 0,
                "sizes": {"M": 1},
            }],
        }
        r = requests.post(f"{API}/purchases", json=purchase, timeout=15)
        assert r.status_code == 200, r.text
        pdoc = r.json()
        _created["purchases"].append(pdoc["id"])
        bc = pdoc["ref_items"][0]["barcodes"][0]["code"]
        return bc

    def test_sale_return_with_reason(self):
        bc = self._create_purchase_with_one_barcode()
        # Sell it
        sale = {
            "total": 300,
            "items": [{"barcode": bc, "item": "TEST_RET_Item", "sell_price": 300, "salesperson_number": "ABC"}],
        }
        sr = requests.post(f"{API}/sales", json=sale, timeout=15)
        assert sr.status_code == 200, sr.text
        sd = sr.json()
        _created["sales"].append(sd["id"])
        # Return it with reason
        rr = requests.post(f"{API}/sale-returns",
                           json={"barcode": bc, "reason": "defective"},
                           timeout=15)
        assert rr.status_code == 200, rr.text
        rd = rr.json()
        _created["sale_returns"].append(rd["id"])
        assert rd["reason"] == "defective"
        # Verify the sale's line item has return_reason
        sales_resp = requests.get(f"{API}/sales", timeout=10).json()
        updated_sale = next(s for s in sales_resp if s["id"] == sd["id"])
        line = updated_sale["items"][0]
        assert line.get("returned") is True
        assert line.get("return_reason") == "defective"

    def test_sale_return_default_reason_other(self):
        bc = self._create_purchase_with_one_barcode()
        sr = requests.post(f"{API}/sales",
                           json={"total": 300, "items": [{"barcode": bc, "sell_price": 300}]},
                           timeout=15)
        _created["sales"].append(sr.json()["id"])
        rr = requests.post(f"{API}/sale-returns", json={"barcode": bc}, timeout=15)
        assert rr.status_code == 200
        rd = rr.json()
        _created["sale_returns"].append(rd["id"])
        assert rd["reason"] == "other"
