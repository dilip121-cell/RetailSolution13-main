"""Iter 26 — Loyalty config save now ALSO updates per-sale points_earned
+ customer balance in Customer History data (auto-recompute on save)."""
import os
import uuid
import pytest
import requests

# Both iter23 + iter26 mutate the SHARED /loyalty-config doc. Pin them to
# the same xdist worker so the parallel runs don't race each other.
pytestmark = pytest.mark.xdist_group(name="loyalty_config")


API = os.environ.get("API") or "http://localhost:8001/api"


def _post(p, body):
    return requests.post(f"{API}{p}", json=body, timeout=15)


def _put(p, body):
    return requests.put(f"{API}{p}", json=body, timeout=15)


def _get(p):
    return requests.get(f"{API}{p}", timeout=15)


def test_loyalty_config_save_rewrites_points_earned_on_sales():
    """When the cashier changes the earn_threshold, every existing sale's
    `points_earned` must be recomputed using the new rate so the Purchase
    History modal (CustomerBillsModal) sees the updated number."""
    # Use a unique customer per run so we never cross-contaminate balances
    # with previous test runs.
    uniq = uuid.uuid4().hex[:8].upper()
    phone = f"977{uniq[:7]}"
    name = f"TEST_REC_{uniq}"

    # ---- 1) Seed: set earn_threshold = 100 so a ₹500 bill earns 5 pts.
    _put("/loyalty-config", {"earn_threshold": 100.0, "redeem_value": 1.0,
                             "min_redemption": 0}).json()

    _post("/customers", {"phone": phone, "name": name, "loyalty_points": 0})

    sale = {
        "customer_phone": phone,
        "customer_name": name,
        "total": 500,
        "items": [{"barcode": "", "sell_price": 500, "salesperson_number": "ABC"}],
    }
    r = _post("/sales", sale)
    assert r.status_code == 200, r.text
    sale_id = r.json()["id"]
    assert int(r.json()["points_earned"]) == 5, r.json()

    # ---- 2) Lower earn_threshold to 50 → same ₹500 bill should now earn 10 pts.
    r2 = _put("/loyalty-config", {"earn_threshold": 50.0, "redeem_value": 1.0,
                                  "min_redemption": 0})
    assert r2.status_code == 200, r2.text
    body = r2.json()
    # Auto-recompute touched at least our customer.
    assert int(body.get("recomputed_customers") or 0) >= 1

    # ---- 3) The sale itself is updated → per-bill points_earned reflects new rate.
    sales = _get("/sales").json()
    target = next(s for s in sales if s["id"] == sale_id)
    assert int(target["points_earned"]) == 10, target

    # ---- 4) Raise earn_threshold to 250 → same ₹500 bill earns 2 pts.
    _put("/loyalty-config", {"earn_threshold": 250.0, "redeem_value": 1.0,
                             "min_redemption": 0})
    sales = _get("/sales").json()
    target = next(s for s in sales if s["id"] == sale_id)
    assert int(target["points_earned"]) == 2, target

    # ---- 5) Restore default for other tests.
    _put("/loyalty-config", {"earn_threshold": 100.0, "redeem_value": 1.0,
                             "min_redemption": 50.0})


def test_loyalty_config_save_returns_recomputed_customers_count():
    r = _put("/loyalty-config", {"earn_threshold": 100.0, "redeem_value": 1.0,
                                 "min_redemption": 50.0})
    assert r.status_code == 200
    body = r.json()
    assert "recomputed_customers" in body
    assert isinstance(body["recomputed_customers"], int)


def test_loyalty_config_save_updates_isolated_customer_balance():
    """End-to-end: a fresh-phone customer with a single ₹1000 bill must
    see their balance change from 10 → 20 when earn_threshold halves."""
    uniq = uuid.uuid4().hex[:8].upper()
    phone = f"988{uniq[:7]}"
    name = f"TEST_ISO_{uniq}"

    _put("/loyalty-config", {"earn_threshold": 100.0, "redeem_value": 1.0,
                             "min_redemption": 0})
    _post("/customers", {"phone": phone, "name": name, "loyalty_points": 0})
    _post("/sales", {
        "customer_phone": phone, "customer_name": name, "total": 1000,
        "items": [{"barcode": "", "sell_price": 1000, "salesperson_number": "ABC"}],
    })
    # Starting balance = 10 pts.
    bal = float(_get(f"/loyalty/by-phone/{phone}").json()["points"])
    assert bal == 10.0, bal

    # Halve the threshold → balance must double.
    _put("/loyalty-config", {"earn_threshold": 50.0, "redeem_value": 1.0,
                             "min_redemption": 0})
    bal = float(_get(f"/loyalty/by-phone/{phone}").json()["points"])
    assert bal == 20.0, bal

    # Restore.
    _put("/loyalty-config", {"earn_threshold": 100.0, "redeem_value": 1.0,
                             "min_redemption": 50.0})
