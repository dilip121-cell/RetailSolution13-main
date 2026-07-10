"""Backend sanity smoke test for iteration_21 — no backend code was touched."""
import os
import requests

BASE_URL = os.environ.get('REACT_APP_BACKEND_URL', 'https://bill-print-settings.preview.emergentagent.com').rstrip('/')


def test_root_api():
    r = requests.get(f"{BASE_URL}/api/", timeout=15)
    assert r.status_code == 200, f"GET /api/ -> {r.status_code}: {r.text[:200]}"


def test_login_admin():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"password": "ADMIN"}, timeout=15)
    assert r.status_code == 200, f"login -> {r.status_code}: {r.text[:200]}"
    data = r.json()
    assert data.get('ok') is True or data.get('token') or data.get('access_token') or data.get('success'), \
        f"unexpected login payload: {data}"


def test_items_list():
    r = requests.get(f"{BASE_URL}/api/items", timeout=20)
    assert r.status_code == 200, f"items -> {r.status_code}: {r.text[:200]}"
    assert isinstance(r.json(), list)


def test_customers_list():
    r = requests.get(f"{BASE_URL}/api/customers", timeout=20)
    assert r.status_code == 200, f"customers -> {r.status_code}: {r.text[:200]}"
    assert isinstance(r.json(), list)


def test_sales_list():
    r = requests.get(f"{BASE_URL}/api/sales", timeout=20)
    assert r.status_code == 200, f"sales -> {r.status_code}: {r.text[:200]}"
    assert isinstance(r.json(), list)
