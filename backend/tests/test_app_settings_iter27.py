"""Tests for new persisted app-settings + login flow + regression endpoints.

Covers:
 - GET /api/app-settings defaults
 - PUT /api/app-settings partial merge
 - /api/auth/login reads from settings
 - Regression: suppliers/purchases/employees/sales 200s
"""
import os
import requests
import pytest

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL")
if not BASE_URL:
    # local fallback for in-cluster tests
    BASE_URL = "http://localhost:8001"
BASE_URL = BASE_URL.rstrip("/")
API = f"{BASE_URL}/api"

DEFAULTS = {
    "auth": {"hubPassword": "ADMIN", "cashierPassword": "CASHIER", "purchasePassword": "PO"},
    "tax": {"inputGstRate": 5, "outputGstRate": 1},
}


@pytest.fixture(scope="module", autouse=True)
def reset_settings():
    # Always restore defaults after tests
    yield
    requests.put(f"{API}/app-settings", json=DEFAULTS, timeout=10)


def _put(payload):
    r = requests.put(f"{API}/app-settings", json=payload, timeout=10)
    assert r.status_code == 200, r.text
    return r.json()


def _get():
    r = requests.get(f"{API}/app-settings", timeout=10)
    assert r.status_code == 200, r.text
    return r.json()


# ---------- app-settings ----------
class TestAppSettings:
    def test_defaults_present(self):
        # reset first
        _put(DEFAULTS)
        s = _get()
        assert s["auth"]["hubPassword"] == "ADMIN"
        assert s["auth"]["cashierPassword"] == "CASHIER"
        assert s["auth"]["purchasePassword"] == "PO"
        assert float(s["tax"]["inputGstRate"]) == 5.0
        assert float(s["tax"]["outputGstRate"]) == 1.0

    def test_partial_merge_preserves_other_keys(self):
        _put(DEFAULTS)
        # Update only hubPassword
        merged = _put({"auth": {"hubPassword": "NEWHUB"}})
        assert merged["auth"]["hubPassword"] == "NEWHUB"
        # Other auth keys preserved
        assert merged["auth"]["cashierPassword"] == "CASHIER"
        assert merged["auth"]["purchasePassword"] == "PO"
        # Tax rates preserved
        assert float(merged["tax"]["inputGstRate"]) == 5.0
        assert float(merged["tax"]["outputGstRate"]) == 1.0

        # Now update only tax.outputGstRate
        merged2 = _put({"tax": {"outputGstRate": 12}})
        assert float(merged2["tax"]["outputGstRate"]) == 12.0
        # Other tax key preserved
        assert float(merged2["tax"]["inputGstRate"]) == 5.0
        # auth.hubPassword still NEWHUB from prior step
        assert merged2["auth"]["hubPassword"] == "NEWHUB"

        # GET to verify persistence
        again = _get()
        assert again["auth"]["hubPassword"] == "NEWHUB"
        assert float(again["tax"]["outputGstRate"]) == 12.0

    def test_persistence_across_request(self):
        _put({"tax": {"inputGstRate": 7.5}})
        s = _get()
        assert float(s["tax"]["inputGstRate"]) == 7.5


# ---------- login flow tied to settings ----------
class TestLoginUsesSettings:
    def test_default_login_admin(self):
        _put(DEFAULTS)
        r = requests.post(f"{API}/auth/login", json={"password": "ADMIN"}, timeout=10)
        assert r.status_code == 200
        data = r.json()
        assert data["success"] is True
        assert data["role"] == "admin"

    def test_default_login_cashier(self):
        _put(DEFAULTS)
        r = requests.post(f"{API}/auth/login", json={"password": "CASHIER"}, timeout=10)
        assert r.status_code == 200
        assert r.json()["role"] == "cashier"

    def test_default_login_purchase(self):
        _put(DEFAULTS)
        r = requests.post(f"{API}/auth/login", json={"password": "PO"}, timeout=10)
        assert r.status_code == 200
        assert r.json()["role"] == "purchase"

    def test_changed_hub_password_works_and_old_fails(self):
        _put(DEFAULTS)
        _put({"auth": {"hubPassword": "NEWHUB123"}})
        # new
        r = requests.post(f"{API}/auth/login", json={"password": "NEWHUB123"}, timeout=10)
        assert r.json()["role"] == "admin"
        # old should fail
        r = requests.post(f"{API}/auth/login", json={"password": "ADMIN"}, timeout=10)
        assert r.json()["success"] is False
        assert r.json()["role"] == ""
        # restore
        _put(DEFAULTS)
        r = requests.post(f"{API}/auth/login", json={"password": "ADMIN"}, timeout=10)
        assert r.json()["role"] == "admin"

    def test_invalid_password(self):
        _put(DEFAULTS)
        r = requests.post(f"{API}/auth/login", json={"password": "WRONG_XYZ"}, timeout=10)
        assert r.status_code == 200
        assert r.json()["success"] is False


# ---------- regression ----------
class TestRegression:
    def test_suppliers(self):
        r = requests.get(f"{API}/suppliers", timeout=10)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_purchases(self):
        r = requests.get(f"{API}/purchases", timeout=10)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_employees(self):
        r = requests.get(f"{API}/employees", timeout=10)
        assert r.status_code == 200
        assert isinstance(r.json(), list)

    def test_sales(self):
        r = requests.get(f"{API}/sales", timeout=10)
        assert r.status_code == 200
        assert isinstance(r.json(), list)
