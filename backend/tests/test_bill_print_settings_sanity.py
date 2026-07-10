"""Backend sanity tests for bill-print-settings iteration.

Covers:
- API root health
- Auth login with ADMIN password
- Read-only listing endpoints used by Billing app
"""
import os
import requests
import pytest

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "https://bill-print-settings.preview.emergentagent.com").rstrip("/")


@pytest.fixture
def api_client():
    s = requests.Session()
    s.headers.update({"Content-Type": "application/json"})
    return s


# ---------- Health ----------
def test_root_running(api_client):
    r = api_client.get(f"{BASE_URL}/api/")
    assert r.status_code == 200
    data = r.json()
    assert "Retail Solutions API" in data.get("message", "")
    assert data.get("database") == "MongoDB"


# ---------- Auth ----------
def test_login_admin_ok(api_client):
    r = api_client.post(f"{BASE_URL}/api/auth/login", json={"password": "ADMIN"})
    assert r.status_code == 200
    data = r.json()
    assert data.get("success") is True
    assert data.get("role") == "admin"


def test_login_wrong_password(api_client):
    r = api_client.post(f"{BASE_URL}/api/auth/login", json={"password": "WRONG"})
    # Backend returns 200 with success=false OR 401 — either is fine, just must NOT grant admin
    if r.status_code == 200:
        assert r.json().get("success") is not True
    else:
        assert r.status_code in (400, 401, 403)


# ---------- Mongo wiring ----------
@pytest.mark.parametrize("path", ["/api/items", "/api/customers", "/api/sales"])
def test_list_endpoints_return_200(api_client, path):
    r = api_client.get(f"{BASE_URL}{path}")
    assert r.status_code == 200, f"{path} -> {r.status_code}: {r.text[:200]}"
    body = r.json()
    # Should be a list (possibly empty) OR an object containing a list
    assert isinstance(body, (list, dict))
