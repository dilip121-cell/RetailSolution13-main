"""Tests for MJ/<FY>/<NNNNN> bill_no generation (iteration_12)."""
import os
from datetime import datetime, timezone
import requests
import pytest

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"


def _expected_fy_label():
    n = datetime.now(timezone.utc)
    if n.month >= 4:
        y1, y2 = n.year, n.year + 1
    else:
        y1, y2 = n.year - 1, n.year
    return f"{str(y1)[-2:]}-{str(y2)[-2:]}"


FY = _expected_fy_label()
PREFIX = f"MJ/{FY}/"


@pytest.fixture(scope="module")
def created_sale_ids():
    ids = []
    yield ids
    for sid in ids:
        try:
            requests.delete(f"{API}/sales/{sid}", timeout=10)
        except Exception:
            pass


# ---- helpers ----
def _all_sales():
    r = requests.get(f"{API}/sales", timeout=10)
    r.raise_for_status()
    return r.json()


def _max_existing_seq_for_fy():
    nums = []
    for s in _all_sales():
        bn = str(s.get("bill_no") or "")
        if bn.startswith(PREFIX):
            try:
                nums.append(int(bn[len(PREFIX):]))
            except ValueError:
                pass
    return max(nums) if nums else 0


# ---- tests ----

def test_fy_label_is_current_indian_fy():
    """At Jan 2026 the label must be 25-26."""
    now = datetime.now(timezone.utc)
    if now.year == 2026 and now.month <= 3:
        assert FY == "25-26", f"Expected 25-26 at Jan-Mar 2026, got {FY}"


def test_next_bill_no_endpoint_format():
    r = requests.get(f"{API}/sales/next-bill-no", timeout=10)
    assert r.status_code == 200, r.text
    data = r.json()
    assert "bill_no" in data
    bn = data["bill_no"]
    assert bn.startswith(PREFIX), f"Expected prefix {PREFIX}, got {bn}"
    tail = bn[len(PREFIX):]
    assert tail.isdigit() and len(tail) == 5, f"Tail must be 5-digit: {tail}"
    expected = _max_existing_seq_for_fy() + 1
    assert int(tail) == expected, f"Expected seq {expected}, got {int(tail)}"


def test_post_sales_auto_increments_per_fy(created_sale_ids):
    """Two consecutive sales auto-generate sequential MJ/FY/NNNNN, peek reflects +2."""
    peek_before = requests.get(f"{API}/sales/next-bill-no", timeout=10).json()["bill_no"]
    seq_before = int(peek_before[len(PREFIX):])

    # POST sale 1 (no bill_no)
    payload1 = {"customer_name": "TEST_BILLNO_1", "payment_mode": "Cash",
                "items": [], "subtotal": 0, "discount": 0, "total": 0}
    r1 = requests.post(f"{API}/sales", json=payload1, timeout=10)
    assert r1.status_code == 200, r1.text
    s1 = r1.json()
    created_sale_ids.append(s1["id"])
    assert s1["bill_no"].startswith(PREFIX)
    seq1 = int(s1["bill_no"][len(PREFIX):])
    assert seq1 == seq_before, f"First save expected {seq_before}, got {seq1}"

    # POST sale 2
    payload2 = {"customer_name": "TEST_BILLNO_2", "payment_mode": "Cash",
                "items": [], "subtotal": 0, "discount": 0, "total": 0}
    r2 = requests.post(f"{API}/sales", json=payload2, timeout=10)
    assert r2.status_code == 200, r2.text
    s2 = r2.json()
    created_sale_ids.append(s2["id"])
    seq2 = int(s2["bill_no"][len(PREFIX):])
    assert seq2 == seq1 + 1, f"Second bill must be seq1+1; got {seq1} then {seq2}"

    # Peek now reflects next free (seq2 + 1)
    peek_after = requests.get(f"{API}/sales/next-bill-no", timeout=10).json()["bill_no"]
    seq_after = int(peek_after[len(PREFIX):])
    assert seq_after == seq2 + 1, f"Peek must be {seq2 + 1}, got {seq_after}"


def test_legacy_b_series_does_not_collide(created_sale_ids):
    """Posting a legacy B-style bill must NOT affect MJ/FY counter."""
    peek_before = requests.get(f"{API}/sales/next-bill-no", timeout=10).json()["bill_no"]
    seq_before = int(peek_before[len(PREFIX):])

    legacy = {"bill_no": "B00099", "customer_name": "TEST_BILLNO_LEGACY",
              "payment_mode": "Cash", "items": [], "subtotal": 0, "discount": 0, "total": 0}
    r = requests.post(f"{API}/sales", json=legacy, timeout=10)
    assert r.status_code == 200, r.text
    leg = r.json()
    created_sale_ids.append(leg["id"])
    assert leg["bill_no"] == "B00099"  # respected explicit bill_no

    peek_after = requests.get(f"{API}/sales/next-bill-no", timeout=10).json()["bill_no"]
    seq_after = int(peek_after[len(PREFIX):])
    assert seq_after == seq_before, (
        f"Legacy B-series must not shift MJ/{FY} counter "
        f"(before={seq_before}, after={seq_after})"
    )


def test_explicit_bill_no_respected(created_sale_ids):
    """If bill_no is supplied explicitly in POST, server keeps it."""
    explicit = f"{PREFIX}99999"
    payload = {"bill_no": explicit, "customer_name": "TEST_BILLNO_EXPLICIT",
               "payment_mode": "Cash", "items": [], "subtotal": 0, "discount": 0, "total": 0}
    r = requests.post(f"{API}/sales", json=payload, timeout=10)
    assert r.status_code == 200, r.text
    s = r.json()
    created_sale_ids.append(s["id"])
    assert s["bill_no"] == explicit
