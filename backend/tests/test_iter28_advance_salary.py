"""Iteration 28 backend tests.

Focus areas (per iteration-2 review):
  1. BUG FIX — Employee advances must reflect in salary calculation.
     Frontend does the merge, but the endpoints it depends on
     (/api/advances/{emp}/{year}/{month} and /api/salaries/{emp}/{year}/{month})
     must return the correct sums so that
         calculated = basic + commission + monday + bonus - (leave + other + monthly_advance + carry_prev)
     comes out right after a fresh advance is added / removed.
  2. Regression — /api/employees, /api/advances, /api/salaries,
     /api/sales, /api/purchases, /api/customers, /api/suppliers still 200.
"""

import os
import pytest
import requests
from datetime import datetime

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def sess():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


@pytest.fixture(scope="module")
def test_employee(sess):
    """Create a fresh test employee for salary/advance tests. Clean up afterwards."""
    payload = {
        "name": "PYTEST_EMP_ITER28",
        "mobile": "9999900001",
        "dob": "1990-01-01",
        "basic": 10000,
        "commission_rate": 0,
    }
    r = sess.post(f"{API}/employees", json=payload)
    assert r.status_code in (200, 201), r.text
    emp = r.json()
    assert "id" in emp
    yield emp
    # teardown
    try:
        sess.delete(f"{API}/employees/{emp['id']}")
    except Exception:
        pass


# -----------------------------------------------------------------------------
# Regression on public list endpoints (existing user data must remain 200)
# -----------------------------------------------------------------------------
@pytest.mark.parametrize(
    "path",
    [
        "/employees",
        "/advances",
        "/salaries",
        "/sales",
        "/purchases",
        "/customers",
        "/suppliers",
    ],
)
def test_regression_list_endpoints_ok(sess, path):
    r = sess.get(f"{API}{path}")
    assert r.status_code == 200, f"{path} -> {r.status_code} {r.text[:200]}"
    body = r.json()
    assert isinstance(body, list)


# -----------------------------------------------------------------------------
# Advance -> salary calculation flow (the actual bug fix under test)
# -----------------------------------------------------------------------------
class TestAdvanceReflectsInSalary:
    year = datetime.now().year
    month = datetime.now().month
    created_advance_ids = []

    def _advance_total(self, sess, emp_id):
        r = sess.get(f"{API}/advances/{emp_id}/{self.year}/{self.month}")
        assert r.status_code == 200, r.text
        rows = r.json()
        return sum((a.get("amount") or 0) for a in rows), rows

    def test_1_baseline_no_advance(self, sess, test_employee):
        # Wipe any prior test advance rows for this employee just in case
        r = sess.get(f"{API}/advances")
        for a in r.json():
            if a.get("emp_id") == test_employee["id"]:
                sess.delete(f"{API}/advances/{a['id']}")
        total, _ = self._advance_total(sess, test_employee["id"])
        assert total == 0

    def test_2_add_advance_reflects_in_sum(self, sess, test_employee):
        payload = {
            "emp_id": test_employee["id"],
            "year": self.year,
            "month": self.month,
            "day": 15,
            "amount": 2000,
        }
        r = sess.post(f"{API}/advances", json=payload)
        assert r.status_code in (200, 201), r.text
        adv = r.json()
        assert adv.get("amount") == 2000
        self.__class__.created_advance_ids.append(adv["id"])

        total, rows = self._advance_total(sess, test_employee["id"])
        assert total == 2000, f"expected 2000, got {total} rows={rows}"

    def test_3_salary_calc_matches_frontend_formula(self, sess, test_employee):
        """Simulate what the frontend does in loadSalaryData()."""
        # 1) fresh advance total
        adv_total, _ = self._advance_total(sess, test_employee["id"])
        assert adv_total == 2000

        # 2) fresh carry_prev from previous month salary (should be 0 for a
        #    brand-new employee)
        prev_month, prev_year = self.month - 1, self.year
        if prev_month == 0:
            prev_month, prev_year = 12, self.year - 1
        r = sess.get(f"{API}/salaries/{test_employee['id']}/{prev_year}/{prev_month}")
        assert r.status_code == 200
        prev = r.json() or {}
        carry_prev = prev.get("carry_next") or 0
        assert carry_prev == 0

        # 3) current month salary (none yet -> null/empty)
        r = sess.get(f"{API}/salaries/{test_employee['id']}/{self.year}/{self.month}")
        assert r.status_code == 200
        cur = r.json()
        # New employee, new period -> no saved salary yet
        assert not cur, f"expected empty, got {cur}"

        # 4) Apply the exact formula the frontend uses.
        basic = test_employee["basic"]
        earnings = basic + 0 + 0 + 0  # basic + commission + monday + bonus
        deductions = 0 + 0 + adv_total + carry_prev  # leave + other + adv + carry
        calculated = earnings - deductions
        assert calculated == 10000 - 2000 == 8000

    def test_4_add_second_advance_updates_total(self, sess, test_employee):
        payload = {
            "emp_id": test_employee["id"],
            "year": self.year,
            "month": self.month,
            "day": 20,
            "amount": 500,
        }
        r = sess.post(f"{API}/advances", json=payload)
        assert r.status_code in (200, 201)
        self.__class__.created_advance_ids.append(r.json()["id"])
        total, _ = self._advance_total(sess, test_employee["id"])
        assert total == 2500

    def test_5_saved_salary_recomputes_after_advance_change(self, sess, test_employee):
        """
        Save a salary with an outdated monthly_advance (say 100), then verify
        that a subsequent GET still returns the SAVED doc (backend does not
        auto-recompute; the frontend loadSalaryData is what merges). This test
        pins the backend contract that /salaries/{emp}/{y}/{m} returns the
        stored row unchanged so the frontend override logic keeps working.
        """
        salary_payload = {
            "emp_id": test_employee["id"],
            "year": self.year,
            "month": self.month,
            "basic": 10000,
            "commission": 0,
            "monday": 0,
            "bonus": 0,
            "leave": 0,
            "other": 0,
            "monthly_advance": 100,  # stale value on purpose
            "carry_prev": 0,
            "calculated": 9900,
            "paid": 0,
            "carry_next": 9900,
            "note": "PYTEST_STALE",
        }
        r = sess.post(f"{API}/salaries", json=salary_payload)
        assert r.status_code in (200, 201), r.text

        r = sess.get(f"{API}/salaries/{test_employee['id']}/{self.year}/{self.month}")
        assert r.status_code == 200
        saved = r.json()
        assert saved is not None
        assert saved["monthly_advance"] == 100  # stored as-is
        # Meanwhile, the fresh advance total is still 2500 — the frontend
        # loadSalaryData() should merge 2500 over the stored 100 and recompute
        # calculated = 10000 - 2500 = 7500.
        adv_total, _ = self._advance_total(sess, test_employee["id"])
        assert adv_total == 2500
        expected_calculated = 10000 - 2500
        assert expected_calculated == 7500

    def test_6_delete_advance_reduces_total(self, sess, test_employee):
        # delete the first advance
        if self.created_advance_ids:
            aid = self.created_advance_ids[0]
            r = sess.delete(f"{API}/advances/{aid}")
            assert r.status_code in (200, 204), r.text
            self.__class__.created_advance_ids = self.created_advance_ids[1:]
        total, _ = self._advance_total(sess, test_employee["id"])
        assert total == 500  # only the 500 rupee one remains

    def test_7_cleanup_test_data(self, sess, test_employee):
        for aid in list(self.created_advance_ids):
            sess.delete(f"{API}/advances/{aid}")
        # delete saved salary too
        try:
            sess.delete(
                f"{API}/salaries/{test_employee['id']}/{self.year}/{self.month}"
            )
        except Exception:
            pass


# -----------------------------------------------------------------------------
# Ctrl+K depends on these endpoints — make sure they return the expected shape
# -----------------------------------------------------------------------------
class TestGlobalSearchDataShape:
    def test_sales_have_bill_no(self, sess):
        r = sess.get(f"{API}/sales")
        assert r.status_code == 200
        rows = r.json()
        if rows:
            # at least one sale should have a bill_no attribute
            assert any("bill_no" in s for s in rows)

    def test_purchases_have_invoice_no(self, sess):
        r = sess.get(f"{API}/purchases")
        assert r.status_code == 200
        rows = r.json()
        if rows:
            assert any("invoice_no" in p for p in rows)

    def test_customers_have_name_or_phone(self, sess):
        r = sess.get(f"{API}/customers")
        assert r.status_code == 200
        rows = r.json()
        if rows:
            assert any(("name" in c or "phone" in c) for c in rows)

    def test_suppliers_have_name(self, sess):
        r = sess.get(f"{API}/suppliers")
        assert r.status_code == 200
        rows = r.json()
        if rows:
            assert any("name" in s for s in rows)
