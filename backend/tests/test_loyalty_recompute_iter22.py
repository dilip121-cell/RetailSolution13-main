"""Iteration 22 — Loyalty recompute + customer upsert merge guarantees.

Tests:
 1. POST /api/loyalty/recompute matches sales by phone OR name (so a
    bill saved without a phone but with a customer name still credits
    the right customer record), and is idempotent on repeat calls.
 2. POST /api/customers never wipes an existing loyalty balance when
    the payload omits/zeros loyalty_points (the "Add Customer" form
    leaves the field untouched on phones that already have a stub).
 3. POST /api/customers does honour a legitimate manual top-up
    (payload value > existing).
 4. PUT /api/customers/{id} (explicit "Modify Customer" path) still
    allows manual adjustment downward.
 5. POST /api/sales credits a customer matched by NAME (no phone in
    sale payload) and back-stamps the resolved phone onto the sale.
 6. POST /api/loyalty/recompute returns shape {"updated": N}.
"""

import os
import time
import uuid

import pytest
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', '').rstrip('/')
if not BASE_URL:
    pytest.skip("REACT_APP_BACKEND_URL not set", allow_module_level=True)

API = f"{BASE_URL}/api"

# A phone unlikely to clash with the production DILIP record (8369212669).
SEED_PHONE = "9999000333"
SEED_NAME = f"TEST_DILIP_{int(time.time())}"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def loyalty_threshold(session):
    r = session.get(f"{API}/loyalty-config")
    assert r.status_code == 200, r.text
    cfg = r.json()
    # Default is 100 per problem statement.
    return float(cfg.get("earn_threshold") or 100.0)


@pytest.fixture(scope="module")
def seeded_customer(session):
    """Create a fresh customer with phone+name, zero balance.
    Yields the doc; cleans up the customer + every sale it created.
    """
    payload = {"phone": SEED_PHONE, "name": SEED_NAME, "loyalty_points": 0}
    r = session.post(f"{API}/customers", json=payload)
    assert r.status_code == 200, r.text
    cust = r.json()
    assert cust.get("id"), f"no id in response: {cust}"

    created_sale_ids = []

    yield {"cust": cust, "sales": created_sale_ids}

    # Teardown — delete every TEST sale and the customer itself.
    for sid in created_sale_ids:
        try:
            session.delete(f"{API}/sales/{sid}")
        except Exception:
            pass
    try:
        session.delete(f"{API}/customers/{cust['id']}")
    except Exception:
        pass


def _make_sale_payload(total, customer_phone="", customer_name=""):
    """Minimal valid sale payload — single line item, no real barcode so
    nothing in stock gets flipped to 'sold'."""
    return {
        "items": [{
            "barcode": f"TESTBC-{uuid.uuid4().hex[:8]}",
            "qty": 1,
            "mrp": total,
            "total": total,
            "item": "Test Item",
        }],
        "customer_phone": customer_phone,
        "customer_name": customer_name,
        "subtotal": total,
        "discount": 0,
        "total": total,
        "payment_mode": "Cash",
        "date": "2026-06-26",
    }


# -------------------- Test 1: recompute (phone OR name) --------------------

def test_recompute_matches_phone_or_name_and_is_idempotent(session, seeded_customer, loyalty_threshold):
    cust = seeded_customer["cust"]

    # Sale A — name-only (no phone). 2880 / 100 = 28 pts.
    sale_a = session.post(f"{API}/sales",
                          json=_make_sale_payload(2880, customer_phone="", customer_name=SEED_NAME))
    assert sale_a.status_code == 200, sale_a.text
    seeded_customer["sales"].append(sale_a.json()["id"])

    # Sale B — phone-only. 1000 / 100 = 10 pts.
    sale_b = session.post(f"{API}/sales",
                          json=_make_sale_payload(1000, customer_phone=SEED_PHONE, customer_name=""))
    assert sale_b.status_code == 200, sale_b.text
    seeded_customer["sales"].append(sale_b.json()["id"])

    # The per-sale crediting already gave the customer 28+10 = 38 (name fallback
    # works on sale A because the customer exists). Reset to 0 manually so the
    # recompute test isn't a no-op and is truly testing the rebuild path.
    cur = session.get(f"{API}/customers")
    assert cur.status_code == 200
    me = next(c for c in cur.json() if c["id"] == cust["id"])
    # Force balance back to 0 via PUT.
    reset = session.put(f"{API}/customers/{cust['id']}",
                        json={**me, "loyalty_points": 0})
    assert reset.status_code == 200

    # First recompute — must rebuild to 38.
    r1 = session.post(f"{API}/loyalty/recompute")
    assert r1.status_code == 200, r1.text
    body1 = r1.json()
    assert "updated" in body1, body1
    assert body1["updated"] >= 1, f"expected at least our customer to be updated, got {body1}"

    # Verify the customer is now at 38.
    cur = session.get(f"{API}/customers")
    me = next(c for c in cur.json() if c["id"] == cust["id"])
    assert float(me.get("loyalty_points") or 0) == 38.0, \
        f"expected 38 after recompute, got {me.get('loyalty_points')}"

    # Second recompute — must be idempotent (our customer no longer in delta).
    # NOTE: other stale customers in DB may still show up, so we just assert
    # *our* customer is unchanged rather than asserting updated == 0 globally.
    r2 = session.post(f"{API}/loyalty/recompute")
    assert r2.status_code == 200
    cur = session.get(f"{API}/customers")
    me2 = next(c for c in cur.json() if c["id"] == cust["id"])
    assert float(me2.get("loyalty_points") or 0) == 38.0, \
        f"recompute not idempotent: {me2.get('loyalty_points')}"


# -------------------- Test 2: POST /customers never wipes balance --------------------

def test_post_customers_does_not_wipe_balance_when_payload_is_zero(session, seeded_customer):
    cust = seeded_customer["cust"]
    # Confirm starting balance is 38 from previous test.
    cur = session.get(f"{API}/customers")
    me = next(c for c in cur.json() if c["id"] == cust["id"])
    assert float(me.get("loyalty_points") or 0) == 38.0

    # Simulate "Add Customer" form submitting loyalty_points=0.
    r = session.post(f"{API}/customers",
                     json={"phone": SEED_PHONE, "name": SEED_NAME, "loyalty_points": 0})
    assert r.status_code == 200, r.text

    cur = session.get(f"{API}/customers")
    me_after = next(c for c in cur.json() if c["id"] == cust["id"])
    assert float(me_after.get("loyalty_points") or 0) == 38.0, \
        f"POST wiped balance to {me_after.get('loyalty_points')}"


# -------------------- Test 3: POST /customers honours legit top-up --------------------

def test_post_customers_honours_manual_topup_higher_value(session, seeded_customer):
    cust = seeded_customer["cust"]
    r = session.post(f"{API}/customers",
                     json={"phone": SEED_PHONE, "name": SEED_NAME, "loyalty_points": 50})
    assert r.status_code == 200, r.text
    cur = session.get(f"{API}/customers")
    me = next(c for c in cur.json() if c["id"] == cust["id"])
    assert float(me.get("loyalty_points") or 0) == 50.0, \
        f"top-up didn't take, got {me.get('loyalty_points')}"


# -------------------- Test 4: PUT allows downward adjustment --------------------

def test_put_customer_allows_downward_loyalty_adjustment(session, seeded_customer):
    cust = seeded_customer["cust"]
    cur = session.get(f"{API}/customers")
    me = next(c for c in cur.json() if c["id"] == cust["id"])
    payload = {**me, "loyalty_points": 25}
    r = session.put(f"{API}/customers/{cust['id']}", json=payload)
    assert r.status_code == 200, r.text
    cur = session.get(f"{API}/customers")
    me_after = next(c for c in cur.json() if c["id"] == cust["id"])
    assert float(me_after.get("loyalty_points") or 0) == 25.0, \
        f"PUT downward failed, got {me_after.get('loyalty_points')}"


# -------------------- Test 5: per-sale name-fallback credits + back-stamps phone --------------------

def test_sale_with_name_only_credits_via_name_fallback(session, seeded_customer):
    cust = seeded_customer["cust"]
    # Reset customer to 0.
    cur = session.get(f"{API}/customers")
    me = next(c for c in cur.json() if c["id"] == cust["id"])
    r = session.put(f"{API}/customers/{cust['id']}", json={**me, "loyalty_points": 0})
    assert r.status_code == 200

    # Sale with name only — 500 / 100 = 5 pts.
    sale = session.post(f"{API}/sales",
                       json=_make_sale_payload(500, customer_phone="", customer_name=SEED_NAME))
    assert sale.status_code == 200, sale.text
    sale_body = sale.json()
    seeded_customer["sales"].append(sale_body["id"])

    # (a) points_earned == 5
    assert int(sale_body.get("points_earned") or 0) == 5, \
        f"points_earned wrong: {sale_body.get('points_earned')}"

    # (b) customer balance jumped from 0 → 5
    cur = session.get(f"{API}/customers")
    me_after = next(c for c in cur.json() if c["id"] == cust["id"])
    assert float(me_after.get("loyalty_points") or 0) == 5.0, \
        f"name-fallback credit failed: {me_after.get('loyalty_points')}"

    # (c) sale's customer_phone was back-stamped to the seed phone
    assert (sale_body.get("customer_phone") or "").strip() == SEED_PHONE, \
        f"phone not back-stamped, got {sale_body.get('customer_phone')!r}"


# -------------------- Test 6: recompute response shape --------------------

def test_recompute_response_shape(session):
    r = session.post(f"{API}/loyalty/recompute")
    assert r.status_code == 200, r.text
    body = r.json()
    assert isinstance(body, dict), body
    assert "updated" in body, body
    assert isinstance(body["updated"], int), body
    assert body["updated"] >= 0, body
