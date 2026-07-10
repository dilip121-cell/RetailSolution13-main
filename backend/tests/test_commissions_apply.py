"""Tests for POST /api/commissions/apply-to-salary and regression on GET /api/commissions.

Covers:
 - Employee creation, sale creation
 - apply-to-salary upserts a Salary row with computed commission + calculated
 - Idempotent re-apply
 - Pre-existing salary with paid -> recompute carry_next
 - Unknown salesperson goes to 'skipped'
"""
import os
import uuid
from datetime import date

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def today_info():
    t = date.today()
    return {
        "year": t.year,
        "month": t.month,
        "today": t.isoformat(),
        "first": t.replace(day=1).isoformat(),
    }


@pytest.fixture(scope="module")
def test_employee(client):
    """Create a fresh employee with a unique name we can match as salesperson_number."""
    name = f"TestSP_{uuid.uuid4().hex[:6]}"
    payload = {"name": name, "basic": 10000, "commission_rate": 50}
    r = client.post(f"{API}/employees", json=payload)
    assert r.status_code == 200, r.text
    emp = r.json()
    assert emp["name"] == name
    assert emp["basic"] == 10000
    assert emp["commission_rate"] == 50
    assert "id" in emp
    yield emp
    # teardown
    client.delete(f"{API}/employees/{emp['id']}")


@pytest.fixture(scope="module")
def test_sale(client, test_employee, today_info):
    payload = {
        "date": today_info["today"],
        "customer_name": "TEST_Customer",
        "items": [{
            "barcode": f"TESTBC_{uuid.uuid4().hex[:6]}",
            "item": "TEST_ITEM",
            "sell_price": 500,
            "salesperson_number": test_employee["name"],
        }],
        "subtotal": 500, "discount": 0, "total": 500,
    }
    r = client.post(f"{API}/sales", json=payload)
    assert r.status_code == 200, r.text
    sale = r.json()
    assert sale.get("id")
    assert sale["items"][0]["salesperson_number"] == test_employee["name"]
    yield sale
    client.delete(f"{API}/sales/{sale['id']}")


# ---------- GET /api/commissions regression ----------
def test_get_commissions_shape(client, test_employee, test_sale, today_info):
    r = client.get(f"{API}/commissions", params={
        "start": today_info["first"], "end": today_info["today"],
    })
    assert r.status_code == 200, r.text
    data = r.json()
    for key in ("totals", "by_salesperson", "items"):
        assert key in data
    # our salesperson should be in by_salesperson
    sp_name = test_employee["name"]
    rows = [x for x in data["by_salesperson"] if x["salesperson_number"].lower() == sp_name.lower()]
    assert rows, f"expected row for {sp_name} in {data['by_salesperson']}"
    row = rows[0]
    assert row["net"] >= 1
    assert row["commission_rate"] == 50
    assert row["commission"] >= 50


# ---------- POST apply-to-salary: fresh create ----------
def test_apply_creates_salary_with_commission(client, test_employee, test_sale, today_info):
    # Ensure no pre-existing salary for this emp/month
    emp_id = test_employee["id"]
    # cleanup leftovers
    sals = client.get(f"{API}/salaries").json()
    for s in sals:
        if s.get("emp_id") == emp_id and s.get("year") == today_info["year"] and s.get("month") == today_info["month"]:
            # Use the generic endpoint - delete via direct mongo not available; we will overwrite via POST anyway.
            pass

    body = {
        "start": today_info["first"], "end": today_info["today"],
        "year": today_info["year"], "month": today_info["month"],
    }
    r = client.post(f"{API}/commissions/apply-to-salary", json=body)
    assert r.status_code == 200, r.text
    out = r.json()
    assert "updated" in out and "skipped" in out
    upd = [u for u in out["updated"] if u["emp_id"] == emp_id]
    assert upd, f"expected emp {emp_id} in updated: {out}"
    assert upd[0]["commission"] == 50

    # Verify salary persisted
    g = client.get(f"{API}/salaries/{emp_id}/{today_info['year']}/{today_info['month']}")
    assert g.status_code == 200
    sal = g.json()
    assert sal is not None
    assert sal["commission"] == 50
    # basic was 10000 -> calculated should be 10050 (no paid yet)
    assert sal["basic"] == 10000
    assert sal["calculated"] == 10050


# ---------- POST apply-to-salary: idempotent ----------
def test_apply_is_idempotent(client, test_employee, today_info):
    body = {
        "start": today_info["first"], "end": today_info["today"],
        "year": today_info["year"], "month": today_info["month"],
    }
    r = client.post(f"{API}/commissions/apply-to-salary", json=body)
    assert r.status_code == 200
    g = client.get(f"{API}/salaries/{test_employee['id']}/{today_info['year']}/{today_info['month']}")
    sal = g.json()
    assert sal["commission"] == 50
    assert sal["calculated"] == 10050


# ---------- POST apply-to-salary: pre-existing salary with paid ----------
def test_apply_recomputes_carry_next_when_paid(client, test_employee, today_info):
    emp_id = test_employee["id"]
    # Update existing salary to set paid=200, basic=10000
    g = client.get(f"{API}/salaries/{emp_id}/{today_info['year']}/{today_info['month']}").json()
    g["paid"] = 200
    g["basic"] = 10000
    r = client.post(f"{API}/salaries", json=g)
    assert r.status_code == 200

    # Re-apply commissions
    body = {
        "start": today_info["first"], "end": today_info["today"],
        "year": today_info["year"], "month": today_info["month"],
    }
    r = client.post(f"{API}/commissions/apply-to-salary", json=body)
    assert r.status_code == 200, r.text

    sal = client.get(f"{API}/salaries/{emp_id}/{today_info['year']}/{today_info['month']}").json()
    assert sal["commission"] == 50
    assert sal["calculated"] == 10050
    # carry_next = calculated - paid = 10050 - 200 = 9850
    assert sal["carry_next"] == 9850


# ---------- skipped: salesperson 'ABC' should not match any employee ----------
def test_unknown_salesperson_goes_to_skipped(client, today_info):
    # Create a sale with salesperson_number 'ABC' (default), which should be in skipped
    sale_payload = {
        "date": today_info["today"],
        "items": [{
            "barcode": f"TESTBC_{uuid.uuid4().hex[:6]}",
            "item": "TEST_ABC_ITEM",
            "sell_price": 100,
            "salesperson_number": "ABC",
        }],
        "subtotal": 100, "total": 100,
    }
    sr = client.post(f"{API}/sales", json=sale_payload)
    assert sr.status_code == 200
    sid = sr.json()["id"]

    body = {
        "start": today_info["first"], "end": today_info["today"],
        "year": today_info["year"], "month": today_info["month"],
    }
    r = client.post(f"{API}/commissions/apply-to-salary", json=body)
    assert r.status_code == 200
    out = r.json()
    skipped_sps = [s["salesperson_number"].lower() for s in out["skipped"]]
    assert "abc" in skipped_sps

    client.delete(f"{API}/sales/{sid}")


# ---------- validation ----------
def test_apply_requires_year_month(client):
    r = client.post(f"{API}/commissions/apply-to-salary", json={"start": "2026-01-01", "end": "2026-01-31"})
    assert r.status_code == 400
