"""Backend tests for WhatsApp Settings (wa-settings) endpoints.

Covers:
- GET /api/wa-settings defaults
- PUT /api/wa-settings persistence
- POST /api/wa-settings/upload happy path + rejections
- POST /api/wa-settings/reset
"""
import io
import os
import pytest
import requests
from PIL import Image

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL", "").rstrip("/")
if not BASE_URL:
    # Read from frontend/.env as fallback
    with open("/app/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
                break

API = f"{BASE_URL}/api"


@pytest.fixture(scope="module")
def session():
    s = requests.Session()
    yield s
    # Final cleanup
    try:
        s.post(f"{API}/wa-settings/reset", timeout=10)
    except Exception:
        pass


def _png_bytes(color="red", size=(8, 8)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


# ---------------- GET defaults ----------------

class TestWASettingsDefaults:
    def test_reset_then_get_returns_defaults(self, session):
        r = session.post(f"{API}/wa-settings/reset", timeout=10)
        assert r.status_code == 200
        data = r.json()
        assert data["thank_you_image"] == "/whatsapp/thank-you.png"
        assert data["scan_image"] == "/whatsapp/scan-to-connect.png"
        assert data["template"].startswith("Hi {name},")

        r2 = session.get(f"{API}/wa-settings", timeout=10)
        assert r2.status_code == 200
        d2 = r2.json()
        assert set(["template", "thank_you_image", "scan_image"]).issubset(d2.keys())
        assert d2["template"].startswith("Hi {name},")


# ---------------- PUT persists ----------------

class TestWASettingsPut:
    def test_put_persists_template_and_images(self, session):
        payload = {
            "template": "Hi {name}, TEST_TEMPLATE_TAG — STORE_TAG",
            "thank_you_image": "/whatsapp/thank-you.png",
            "scan_image": "/whatsapp/scan-to-connect.png",
        }
        r = session.put(f"{API}/wa-settings", json=payload, timeout=10)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["template"] == payload["template"]

        # GET to verify persistence
        r2 = session.get(f"{API}/wa-settings", timeout=10)
        assert r2.status_code == 200
        d2 = r2.json()
        assert d2["template"] == payload["template"]
        assert d2["thank_you_image"] == payload["thank_you_image"]
        assert d2["scan_image"] == payload["scan_image"]


# ---------------- POST upload ----------------

class TestWASettingsUpload:
    def test_upload_thank_you_happy_path(self, session):
        png = _png_bytes("red")
        files = {"file": ("ty.png", png, "image/png")}
        data = {"slot": "thank_you"}
        r = session.post(f"{API}/wa-settings/upload", files=files, data=data, timeout=15)
        assert r.status_code == 200, r.text
        body = r.json()
        assert "url" in body and "settings" in body
        url = body["url"]
        assert url.startswith("/api/uploads/whatsapp/")
        assert body["settings"]["thank_you_image"] == url

        # File must be fetchable
        full = f"{BASE_URL}{url}"
        r2 = session.get(full, timeout=10)
        assert r2.status_code == 200
        assert r2.headers.get("content-type", "").startswith("image/")
        assert len(r2.content) == len(png)

    def test_upload_scan_happy_path(self, session):
        png = _png_bytes("blue")
        files = {"file": ("scan.png", png, "image/png")}
        data = {"slot": "scan"}
        r = session.post(f"{API}/wa-settings/upload", files=files, data=data, timeout=15)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["url"].startswith("/api/uploads/whatsapp/")
        assert body["settings"]["scan_image"] == body["url"]

    def test_upload_rejects_wrong_slot(self, session):
        png = _png_bytes("red")
        files = {"file": ("a.png", png, "image/png")}
        r = session.post(
            f"{API}/wa-settings/upload",
            files=files,
            data={"slot": "bogus"},
            timeout=10,
        )
        assert r.status_code == 400

    def test_upload_rejects_non_image(self, session):
        files = {"file": ("a.txt", b"hello world", "text/plain")}
        r = session.post(
            f"{API}/wa-settings/upload",
            files=files,
            data={"slot": "thank_you"},
            timeout=10,
        )
        assert r.status_code == 400

    def test_upload_rejects_empty_body(self, session):
        # No file part at all -> 422 from FastAPI for missing required form file
        r = session.post(
            f"{API}/wa-settings/upload",
            data={"slot": "thank_you"},
            timeout=10,
        )
        # FastAPI returns 422 for missing required form fields, but the spec
        # asks for 400 specifically on empty file body. Try both: also test
        # case where file is present but content is empty.
        # First — missing-file scenario:
        assert r.status_code in (400, 422)

        # Empty file body scenario:
        files = {"file": ("empty.png", b"", "image/png")}
        r2 = session.post(
            f"{API}/wa-settings/upload",
            files=files,
            data={"slot": "thank_you"},
            timeout=10,
        )
        assert r2.status_code == 400, r2.text


# ---------------- POST reset ----------------

class TestWASettingsReset:
    def test_reset_clears_settings(self, session):
        # Save something custom first
        session.put(
            f"{API}/wa-settings",
            json={
                "template": "CUSTOM",
                "thank_you_image": "/api/uploads/whatsapp/x.png",
                "scan_image": "/api/uploads/whatsapp/y.png",
            },
            timeout=10,
        )
        r = session.post(f"{API}/wa-settings/reset", timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert d["thank_you_image"] == "/whatsapp/thank-you.png"
        assert d["scan_image"] == "/whatsapp/scan-to-connect.png"
        assert d["template"].startswith("Hi {name},")

        # GET re-confirms defaults
        r2 = session.get(f"{API}/wa-settings", timeout=10).json()
        assert r2["thank_you_image"] == "/whatsapp/thank-you.png"
        assert r2["scan_image"] == "/whatsapp/scan-to-connect.png"
