import hashlib
import hmac
import secrets
from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi import FastAPI, APIRouter, HTTPException, Body, UploadFile, File, Form
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
import mimetypes
from pathlib import Path
from pydantic import BaseModel, Field, ConfigDict
from typing import List, Optional, Dict, Any
import uuid
import secrets
import string
from datetime import datetime, timezone
from database import FinanceDatabase

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# Database
db = FinanceDatabase()

app = FastAPI(title="Retail Solutions API")
api_router = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


# ==================== MODELS ====================

class LoginRequest(BaseModel):
    password: str

class LoginResponse(BaseModel):
    success: bool
    message: str
    role: str = ""  # 'admin' or 'cashier' or '' when failed

class _Base(BaseModel):
    model_config = ConfigDict(extra="allow")  # tolerate legacy/extra fields

class Supplier(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    contact: str = ""
    gst: str = ""
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class Item(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class RefItem(_Base):
    """Detailed reference item — supports both old {item,qty} and new wizard fields."""
    item: str = ""
    qty: float = 0
    fit: Optional[str] = ""
    brand: Optional[str] = ""
    colour: Optional[str] = ""
    purchase_price: Optional[float] = 0
    purchase_discount: Optional[float] = 0
    cgst: Optional[float] = 0
    sgst: Optional[float] = 0
    igst: Optional[float] = 0
    selling_price: Optional[float] = 0
    selling_discount: Optional[float] = 0
    size_type: Optional[str] = ""   # 'alpha' | 'numeric' | ''
    sizes: Optional[Dict[str, float]] = {}   # {'S': 2, 'M': 3} or {'26': 1, '28': 2}
    barcodes: Optional[List[Dict[str, Any]]] = []  # [{code, size, status}]
    dp: bool = False  # put on sale (shown as DP/<item> in Stock Report)

class Purchase(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    type: str = "purchase"
    supplier: str
    invoice_no: str
    invoice_date: str
    gross: float = 0
    discount: float = 0
    cgst: float = 0
    sgst: float = 0
    igst: float = 0
    gst_amount: float = 0
    round_off: float = 0
    net: float = 0
    ref_items: List[RefItem] = []
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class GoodsReturn(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    type: str = "gr"
    supplier: str
    invoice_no: str
    invoice_date: str
    ref_invoice: str = ""
    gross: float = 0
    discount: float = 0
    cgst: float = 0
    sgst: float = 0
    igst: float = 0
    gst_amount: float = 0
    round_off: float = 0
    net: float = 0
    ref_items: List[RefItem] = []
    returned_barcodes: List[str] = []  # list of scanned barcodes
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class Payment(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    type: str = "payment"
    supplier: str
    invoice_no: str
    invoice_date: str
    amount: float
    payment_date: str
    payment_mode: str
    reference: str = ""
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class RoundOff(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    invoice_no: str
    value: float

class COItemDetail(_Base):
    name: str = ""
    description: str = ""
    qty: float = 0
    rate: float = 0
    total: float = 0
    # New wizard fields (optional)
    fit: Optional[str] = ""
    brand: Optional[str] = ""
    colour: Optional[str] = ""
    purchase_price: Optional[float] = 0
    purchase_discount: Optional[float] = 0
    cgst: Optional[float] = 0
    sgst: Optional[float] = 0
    igst: Optional[float] = 0
    selling_price: Optional[float] = 0
    selling_discount: Optional[float] = 0
    size_type: Optional[str] = ""
    sizes: Optional[Dict[str, float]] = {}
    barcodes: Optional[List[Dict[str, Any]]] = []
    dp: bool = False

class COPurchase(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    supplier: str
    challan: str
    date: str
    items: List[COItemDetail] = []
    total_qty: float = 0
    final_amount: float = 0
    discount: float = 0
    payment_status: str = "Pending"
    payment_date: str = ""
    payment_mode: str = ""
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class COGR(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    supplier: str
    challan: str
    date: str
    ref_challan: str = ""
    items: List[COItemDetail] = []
    total_qty: float = 0
    final_amount: float = 0
    discount: float = 0
    note: str = ""
    returned_barcodes: List[str] = []
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class StandaloneGR(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    supplier: str
    invoice_no: str
    invoice_date: str
    ref_invoice: str = ""
    gross: float = 0
    discount: float = 0
    cgst: float = 0
    sgst: float = 0
    igst: float = 0
    gst_amount: float = 0
    round_off: float = 0
    net: float = 0
    ref_items: List[RefItem] = []
    entry_mode: str = "manual"  # 'manual' | 'barcode'
    returned_barcodes: List[str] = []
    settled: bool = False
    pushed: bool = False
    pushed_at: str = ""
    pushed_to_id: str = ""
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class StandaloneCOGR(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    supplier: str
    challan: str
    date: str
    items: List[COItemDetail] = []
    total_qty: float = 0
    final_amount: float = 0
    discount: float = 0
    note: str = ""
    entry_mode: str = "manual"  # 'manual' | 'barcode'
    returned_barcodes: List[str] = []
    settled: bool = False
    pushed: bool = False
    pushed_at: str = ""
    pushed_to_id: str = ""
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class Expense(_Base):
    type: str
    amount: float
    description: str = ""
    category: str = "Shop"

class DailyEntry(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    date: str
    opening_balance: float = 0
    day_sale: float = 0
    creditors_amt_left: float = 0
    purchase: float = 0
    co_purchase: float = 0
    expenses: List[Expense] = []
    creditors_amt_right: float = 0
    creditors_amount: float = 0
    closing_balance: float = 0
    holiday: bool = False
    days_to_advance: int = 1
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class ExpenseCategory(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    group: str = "General"

class Creditor(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    phone: str = ""
    amount: float = 0

class StockInfo(_Base):
    initial_value: float = 0
    stock_count: float = 0

class Employee(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    mobile: str = ""
    dob: str = ""
    basic: float = 0
    commission_rate: float = 0  # ₹ per net piece sold

class Attendance(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    emp_id: str
    year: int
    month: int
    days: Dict[str, str] = {}

class Advance(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    emp_id: str
    year: int
    month: int
    day: int
    amount: float
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())

class Salary(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    emp_id: str
    year: int
    month: int
    basic: float = 0
    commission: float = 0
    monday: float = 0
    bonus: float = 0
    leave: float = 0
    other: float = 0
    monthly_advance: float = 0
    carry_prev: float = 0
    calculated: float = 0
    paid: float = 0
    carry_next: float = 0
    note: str = ""
    saved_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


# ==================== APP SETTINGS (persisted in DB) ====================
# Single document keyed by key='app' in the `settings` collection. Holds the
# auth passwords (per-role) and tax rates (input/output GST %) so the
# shopkeeper can change them from Settings → System and have the change
# survive logouts / cross-device.

APP_SETTINGS_DEFAULTS = {
    "auth": {
        "hubPassword": "ADMIN",
        "cashierPassword": "CASHIER",
        "purchasePassword": "PO",
    },
    "tax": {
        "inputGstRate": 5.0,   # default % used in Purchase wizard
        "outputGstRate": 1.0,  # default % used at POS / billing
    },
    # Master lists of free-typed values (Fit / Brand / Colour) that shopkeepers
    # accumulate through the Add-Item wizard. Persisted here so they appear as
    # dropdown suggestions on every device — not just the one where they were
    # first typed.
    "masters": {
        "brands": [],
        "fits": [],
        "colours": [],
    },
}


def _merge_settings(defaults: dict, override: dict) -> dict:
    """Deep-merge `override` on top of `defaults`. Unknown top-level keys
    from either side are preserved so the DB can store slices that aren't
    listed in `APP_SETTINGS_DEFAULTS` (bill / barcode / branding / whatsapp
    / display etc. — all UI preferences that the shopkeeper now expects to
    survive across devices)."""
    out = {}
    keys = set((defaults or {}).keys()) | set((override or {}).keys())
    for k in keys:
        dv = (defaults or {}).get(k)
        ov = (override or {}).get(k)
        if isinstance(dv, dict) and isinstance(ov, dict):
            out[k] = _merge_settings(dv, ov)
        elif isinstance(ov, dict):
            out[k] = _merge_settings({}, ov)
        elif ov is not None:
            out[k] = ov
        else:
            out[k] = dv
    return out


async def _load_app_settings() -> dict:
    doc = await db.find_one("settings", {"key": "app"}) or {}
    doc.pop("key", None)
    doc.pop("updated_at", None)
    return _merge_settings(APP_SETTINGS_DEFAULTS, doc)


# ---- Password hashing: the database and backups never hold readable passwords.
_PW_DEFAULTS = {"hubPassword": "ADMIN", "cashierPassword": "CASHIER", "purchasePassword": "PO"}


def _hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000).hex()
    return f"pbkdf2${salt}${digest}"


def _check_password(password: str, stored: str) -> bool:
    if stored.startswith("pbkdf2$"):
        _, salt, digest = stored.split("$", 2)
        given = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000).hex()
        return hmac.compare_digest(given, digest)
    return hmac.compare_digest(password.encode(), stored.encode())


# Extra locks for single apps: no default, so open until a password is set.
_APP_LOCKS = {"daily": "dailyPassword", "copurchase": "coPurchasePassword"}


def _without_passwords(settings: dict) -> dict:
    return {**settings, "auth": {k: "" for k in [*_PW_DEFAULTS, *_APP_LOCKS.values()]}}


class UnlockRequest(BaseModel):
    app: str
    password: str


@api_router.get("/auth/locks")
async def get_app_locks():
    auth = (await _load_app_settings()).get("auth") or {}
    return {name: bool(auth.get(key)) for name, key in _APP_LOCKS.items()}


@api_router.post("/auth/unlock")
async def unlock_app(request: UnlockRequest):
    auth = (await _load_app_settings()).get("auth") or {}
    stored = auth.get(_APP_LOCKS.get(request.app, ""))
    if stored and not _check_password(request.password, stored):
        raise HTTPException(401, "Wrong password")
    return {"success": True}


@app.on_event("startup")
async def _hash_stored_passwords():
    """Convert passwords saved as plain text by older versions (or restored
    from an old backup)."""
    doc = await db.find_one("settings", {"key": "app"}) or {}
    auth = dict(doc.get("auth") or {})
    plain = {k: v for k, v in auth.items() if v and not str(v).startswith("pbkdf2$")}
    if plain:
        auth.update({k: _hash_password(str(v)) for k, v in plain.items()})
        await db.upsert_one("settings", {"key": "app"}, {**doc, "key": "app", "auth": auth})


@api_router.get("/app-settings")
async def get_app_settings():
    return _without_passwords(await _load_app_settings())


@api_router.put("/app-settings")
async def update_app_settings(payload: Dict[str, Any] = Body(...)):
    current = await _load_app_settings()
    payload = dict(payload or {})
    # A blank box means "keep the current password"; anything typed is hashed.
    new_auth = payload.pop("auth", None) or {}
    merged = _merge_settings(current, payload)
    merged["auth"] = {
        **(current.get("auth") or {}),
        **{k: _hash_password(str(v)) for k, v in new_auth.items()
           if k in [*_PW_DEFAULTS, *_APP_LOCKS.values()] and v and v != "__off__"},
    }
    for key in _APP_LOCKS.values():
        if new_auth.get(key) == "__off__":
            merged["auth"].pop(key, None)
    merged["key"] = "app"
    merged["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.upsert_one("settings", {"key": "app"}, merged)
    return _without_passwords(await _load_app_settings())


# ==================== AUTH ====================

@api_router.post("/auth/login", response_model=LoginResponse)
async def login(request: LoginRequest):
    s = await _load_app_settings()
    auth = s.get("auth") or {}
    if _check_password(request.password, auth.get("hubPassword") or "ADMIN"):
        return LoginResponse(success=True, message="Login successful", role="admin")
    if _check_password(request.password, auth.get("cashierPassword") or "CASHIER"):
        return LoginResponse(success=True, message="Login successful", role="cashier")
    if _check_password(request.password, auth.get("purchasePassword") or "PO"):
        return LoginResponse(success=True, message="Login successful", role="purchase")
    return LoginResponse(success=False, message="Invalid password", role="")


# ==================== Helper: barcode generation ====================
#
# 10-DIGIT NUMERIC barcode format (SKU-level, not piece-level):
#   - Digit  1   : "1" for PO purchase, "2" for CO purchase
#   - Digits 2-4 : zero-padded 3-digit selling-discount amount (000-999)
#   - Digit  5   : 1-digit FIT code   (deterministic hash of fit text, 0-9)
#   - Digit  6   : 1-digit COLOUR code (deterministic hash of colour text, 0-9)
#   - Digits 7-8 : 2-digit ITEM code  (deterministic hash of item name, 00-99)
#   - Digits 9-10: 2-digit SIZE RANK — 01 for the smallest size in this item,
#                  02 for the next, 03, …  Numeric sizes sort ascending;
#                  alpha sizes follow S < M < L < XL < 2XL < 3XL < 4XL < 5XL.
#
# Pieces that share the same (source, discount, fit, colour, item, size) share
# the same barcode by design — the code identifies a SKU; the per-piece
# `status` field on each barcode entry tracks how many pieces of that SKU
# are still in_stock vs sold vs returned. The 2-digit ITEM hash prevents
# collisions between different items that happen to share the same brand /
# fit / colour / discount / size (e.g. "T.SHIRT/COLLAR" vs "T.SHIRT/R.N").
#
# Pre-existing 8-digit barcodes generated before this change keep working —
# the lookup endpoint matches by exact string against the stored records,
# so old codes resolve to old purchases and new codes resolve to new ones.

_ALPHA_SIZE_ORDER = {
    "S": 1, "M": 2, "L": 3,
    "XL": 4, "XXL": 5, "2XL": 5,
    "XXXL": 6, "3XL": 6,
    "XXXXL": 7, "4XL": 7,
    "XXXXXL": 8, "5XL": 8,
}


def _format_disc(value) -> str:
    try:
        d = int(round(float(value or 0)))
    except (ValueError, TypeError):
        d = 0
    d = max(0, min(d, 999))
    return f"{d:03d}"


def _single_digit_hash(value) -> str:
    """Deterministic single digit (0-9) from a free-text field."""
    s = (str(value or "")).strip().upper()
    if not s:
        return "0"
    h = sum(ord(c) for c in s) % 10
    return str(h)


def _two_digit_hash(value) -> str:
    """Deterministic 2-digit (00-99) hash from a free-text field. Used for
    the ITEM-name slot of the barcode so that two items with identical
    brand / fit / colour / discount / size no longer share a code. Uses a
    weighted character-position sum so simple anagrams ("R.N" vs "N.R")
    still map to different buckets.
    """
    s = (str(value or "")).strip().upper()
    if not s:
        return "00"
    h = 0
    for i, c in enumerate(s):
        h = (h * 31 + ord(c) * (i + 1)) % 100
    return f"{h:02d}"


def _size_sort_key(size_value):
    """Sortable key for sizes: numeric sizes by int value, alpha by the
    standard S<M<L<XL… order, anything else lexicographic at the end."""
    s = (str(size_value or "")).strip().upper()
    if not s:
        return (2, 0, "")
    try:
        return (0, int(s), s)
    except ValueError:
        if s in _ALPHA_SIZE_ORDER:
            return (1, _ALPHA_SIZE_ORDER[s], s)
        return (3, 0, s)


def _ranked_size_codes(sizes_dict: dict):
    """Return [(size_label, rank_code "01"/"02"/…)] sorted by natural size order."""
    if not sizes_dict:
        return []
    ordered = sorted(sizes_dict.keys(), key=_size_sort_key)
    return [(label, f"{i + 1:02d}") for i, label in enumerate(ordered)]


def _build_barcode(source_digit: str, disc_str: str, fit_d: str, colour_d: str, item_d2: str, size_str: str) -> str:
    # The sale discount (disc_str) is deliberately left out: 7 digits =
    # source + fit + colour + item (2) + size (2).
    return f"{source_digit}{fit_d}{colour_d}{item_d2}{size_str}"


def _lot_key(item: dict, size_label) -> tuple:
    """What must match for two lots to share a sticker code."""
    text = tuple(str(v or '').strip().lower() for v in (
        item.get('supplier'), item.get('item') or item.get('name'), item.get('brand'), item.get('fit'), item.get('colour'), size_label))
    return text + (float(item.get('selling_price') or 0), float(item.get('selling_discount') or 0))


async def _codes_in_use() -> dict:
    """{barcode: lot key} for every sticker already issued."""
    used = {}
    for collection, field in (("purchases", "ref_items"), ("co_purchases", "items")):
        for p in await db.find_all(collection):
            for it in p.get(field, []) or []:
                for bc in it.get('barcodes', []) or []:
                    used.setdefault(bc.get('code'), _lot_key({**it, 'supplier': p.get('supplier')}, bc.get('size')))
    return used


def _unique_code(base: str, key: tuple, used: dict) -> str:
    """The 7-digit code; a different lot (MRP, discount, brand...) gets a
    2-digit suffix. 9 digits, so it is never mistaken for an old 8-digit code."""
    code, n = base, 0
    while used.setdefault(code, key) != key:
        n += 1
        code = f"{base}{n:02d}"
    return code


async def _generate_barcodes_for_item(ref_item: dict, source_digit: str, used: dict):
    """Generate one barcode entry per piece. All pieces of the same SKU
    (source+disc+fit+colour+item+size-rank) share the same 7-digit barcode.
    The per-piece `status` field tracks individual life-cycle (in_stock /
    sold / returned) so a multi-piece SKU can still be sold and returned
    piecewise. The 2-digit item-name hash prevents collisions between
    different items that share the same brand / fit / colour / discount /
    size — e.g. "T.SHIRT/COLLAR" and "T.SHIRT/R.N" now get distinct codes.
    """
    disc_str = _format_disc(ref_item.get('selling_discount'))
    fit_d = _single_digit_hash(ref_item.get('fit'))
    colour_d = _single_digit_hash(ref_item.get('colour'))
    # PO purchases store the item name on `item`, CO purchases store it on
    # `name` — accept either so the same helper works for both flows.
    item_name = ref_item.get('item') or ref_item.get('name') or ''
    item_d2 = _two_digit_hash(item_name)
    sizes = (ref_item.get('sizes') or {})
    out = []

    if sizes:
        for size_label, rank_code in _ranked_size_codes(sizes):
            q = int(sizes.get(size_label) or 0)
            if q <= 0:
                continue
            base = _build_barcode(source_digit, disc_str, fit_d, colour_d, item_d2, rank_code)
            code = _unique_code(base, _lot_key(ref_item, size_label), used)
            for _ in range(q):
                out.append({"code": code, "size": str(size_label), "status": "in_stock"})
    else:
        total = int(ref_item.get('qty') or 0)
        base = _build_barcode(source_digit, disc_str, fit_d, colour_d, item_d2, "01")
        code = _unique_code(base, _lot_key(ref_item, ""), used)
        for _ in range(total):
            out.append({"code": code, "size": "", "status": "in_stock"})
    return out


async def _ensure_barcodes_purchase(purchase: dict) -> dict:
    used = await _codes_in_use()
    for ri in purchase.get('ref_items', []) or []:
        if not (ri.get('barcodes') or []):
            ri['barcodes'] = await _generate_barcodes_for_item({**ri, 'supplier': purchase.get('supplier')}, "1", used)
    return purchase


async def _ensure_barcodes_co(purchase: dict) -> dict:
    used = await _codes_in_use()
    for it in purchase.get('items', []) or []:
        if not (it.get('barcodes') or []):
            it['barcodes'] = await _generate_barcodes_for_item({**it, 'supplier': purchase.get('supplier')}, "2", used)
    return purchase


def _size_to_new_code_map(ref_item: dict, source_digit: str) -> dict:
    """Build a `{size_label: new_10-digit_code}` map for one item without
    creating new piece entries. Used by the one-off migration that
    re-codes legacy 8-digit barcodes in place while preserving each
    piece's status. Falls back to a `{'': code}` entry when the item has
    no size dictionary (free-form qty)."""
    disc_str = _format_disc(ref_item.get('selling_discount'))
    fit_d = _single_digit_hash(ref_item.get('fit'))
    colour_d = _single_digit_hash(ref_item.get('colour'))
    item_name = ref_item.get('item') or ref_item.get('name') or ''
    item_d2 = _two_digit_hash(item_name)
    sizes = (ref_item.get('sizes') or {})
    out = {}
    if sizes:
        for size_label, rank_code in _ranked_size_codes(sizes):
            out[str(size_label)] = _build_barcode(
                source_digit, disc_str, fit_d, colour_d, item_d2, rank_code
            )
    else:
        out[''] = _build_barcode(source_digit, disc_str, fit_d, colour_d, item_d2, "01")
    return out


@api_router.post("/admin/regenerate-barcodes")
async def regenerate_legacy_barcodes():
    """One-off migration: rewrite every existing purchase + co-purchase
    barcode from the old 8-digit format (no item hash) to the new
    10-digit format with the 2-digit item-name hash baked in.

    Per-piece `status` (in_stock / sold / returned / customer_returned)
    is preserved — only the `code` field on each barcode entry is
    rewritten in place. The endpoint is idempotent: re-running it on a
    fully-migrated database produces no changes.

    Note: this only updates the codes stored on purchase records. Any
    physical stickers already printed will need to be reprinted. The
    response includes a per-item old → new map the shopkeeper can use
    to re-issue stickers for in-stock pieces.
    """
    updated_purchases = 0
    updated_co_purchases = 0
    updated_pieces = 0
    changes = []  # [{kind, supplier, invoice_no, item, size, old, new, status}]

    purchases = await db.find_all("purchases")
    for p in purchases:
        changed = False
        for ri in p.get('ref_items', []) or []:
            cmap = _size_to_new_code_map(ri, source_digit="1")
            default_new = cmap.get('')
            for bc in ri.get('barcodes', []) or []:
                size = str(bc.get('size', '') or '')
                old_code = bc.get('code', '')
                # Only very old 8-digit codes are re-coded; printed 10-digit and
                # current 7-digit stickers stay valid.
                new_code = (cmap.get(size) or default_new) if len(old_code) == 8 else old_code
                if new_code and new_code != old_code:
                    changes.append({
                        "kind": "purchase",
                        "supplier": p.get('supplier', ''),
                        "invoice_no": p.get('invoice_no', ''),
                        "item": ri.get('item', ''),
                        "size": size,
                        "old": old_code,
                        "new": new_code,
                        "status": bc.get('status', 'in_stock'),
                    })
                    bc['code'] = new_code
                    updated_pieces += 1
                    changed = True
        if changed:
            await db.update_one("purchases", {"id": p.get('id')}, {"$set": p})
            updated_purchases += 1

    co_purchases = await db.find_all("co_purchases")
    for p in co_purchases:
        changed = False
        for it in p.get('items', []) or []:
            cmap = _size_to_new_code_map(it, source_digit="2")
            default_new = cmap.get('')
            for bc in it.get('barcodes', []) or []:
                size = str(bc.get('size', '') or '')
                old_code = bc.get('code', '')
                # Only very old 8-digit codes are re-coded; printed 10-digit and
                # current 7-digit stickers stay valid.
                new_code = (cmap.get(size) or default_new) if len(old_code) == 8 else old_code
                if new_code and new_code != old_code:
                    changes.append({
                        "kind": "co_purchase",
                        "supplier": p.get('supplier', ''),
                        "invoice_no": p.get('challan', ''),
                        "item": it.get('name', ''),
                        "size": size,
                        "old": old_code,
                        "new": new_code,
                        "status": bc.get('status', 'in_stock'),
                    })
                    bc['code'] = new_code
                    updated_pieces += 1
                    changed = True
        if changed:
            await db.update_one("co_purchases", {"id": p.get('id')}, {"$set": p})
            updated_co_purchases += 1

    return {
        "updated_purchases": updated_purchases,
        "updated_co_purchases": updated_co_purchases,
        "updated_pieces": updated_pieces,
        "changes": changes,
    }


# ==================== SUPPLIERS ====================

@api_router.get("/suppliers", response_model=List[Supplier])
async def get_suppliers():
    return await db.find_all("suppliers")

@api_router.post("/suppliers", response_model=Supplier)
async def create_supplier(supplier: Supplier):
    await db.insert_one("suppliers", supplier.model_dump())
    return supplier

@api_router.put("/suppliers/{supplier_id}", response_model=Supplier)
async def update_supplier(supplier_id: str, supplier: Supplier):
    doc = supplier.model_dump(); doc['id'] = supplier_id
    await db.update_one("suppliers", {"id": supplier_id}, {"$set": doc})
    return supplier

@api_router.delete("/suppliers/{supplier_id}")
async def delete_supplier(supplier_id: str):
    await db.delete_one("suppliers", {"id": supplier_id})
    return {"success": True}


# ==================== CO PURCHASE SUPPLIERS ====================
# Kept apart from the Purchase (GST) suppliers.

async def _split_co_suppliers():
    """One-time move of suppliers already used by CO Purchase into their own list."""
    if await db.find_all("co_suppliers"):
        return
    async def names(*collections):
        return {str(r.get("supplier") or "").strip() for c in collections for r in await db.find_all(c)} - {""}
    co = await names("co_purchases", "co_grs", "standalone_co_grs")
    gst = await names("purchases", "grs", "payments", "standalone_grs")
    known = {s.get("name"): s for s in await db.find_all("suppliers")}
    for name in sorted(co):
        row = known.get(name) or Supplier(name=name).model_dump()
        await db.insert_one("co_suppliers", {k: v for k, v in row.items() if k != "_id"})
        if name in known and name not in gst:
            await db.delete_one("suppliers", {"id": known[name]["id"]})


app.on_event("startup")(_split_co_suppliers)


@api_router.get("/co-suppliers", response_model=List[Supplier])
async def get_co_suppliers():
    return await db.find_all("co_suppliers")

@api_router.post("/co-suppliers", response_model=Supplier)
async def create_co_supplier(supplier: Supplier):
    await db.insert_one("co_suppliers", supplier.model_dump())
    return supplier

@api_router.delete("/co-suppliers/{supplier_id}")
async def delete_co_supplier(supplier_id: str):
    await db.delete_one("co_suppliers", {"id": supplier_id})
    return {"success": True}


# ==================== ITEMS ====================

@api_router.get("/items", response_model=List[Item])
async def get_items():
    return await db.find_all("items")

@api_router.post("/items", response_model=Item)
async def create_item(item: Item):
    await db.insert_one("items", item.model_dump())
    return item

@api_router.delete("/items/{item_id}")
async def delete_item(item_id: str):
    await db.delete_one("items", {"id": item_id})
    return {"success": True}


# ==================== PURCHASES ====================

@api_router.get("/purchases", response_model=List[Purchase])
async def get_purchases():
    return await db.find_all("purchases")

@api_router.post("/purchases", response_model=Purchase)
async def create_purchase(purchase: Purchase):
    doc = purchase.model_dump()
    doc = await _ensure_barcodes_purchase(doc)
    await db.insert_one("purchases", doc)
    return Purchase(**doc)

@api_router.put("/purchases/{purchase_id}", response_model=Purchase)
async def update_purchase(purchase_id: str, purchase: Purchase):
    doc = purchase.model_dump(); doc['id'] = purchase_id
    doc = await _ensure_barcodes_purchase(doc)
    await db.update_one("purchases", {"id": purchase_id}, {"$set": doc})
    return Purchase(**doc)

@api_router.delete("/purchases/{purchase_id}")
async def delete_purchase(purchase_id: str):
    await db.delete_one("purchases", {"id": purchase_id})
    return {"success": True}


# ==================== GOODS RETURNS ====================

@api_router.get("/grs", response_model=List[GoodsReturn])
async def get_grs():
    return await db.find_all("grs")

@api_router.post("/grs", response_model=GoodsReturn)
async def create_gr(gr: GoodsReturn):
    doc = gr.model_dump()
    await db.insert_one("grs", doc)
    # mark scanned barcodes in linked purchase as 'returned'
    await _mark_purchase_barcodes_returned(doc.get('ref_invoice', ''), doc.get('supplier', ''), doc.get('returned_barcodes', []))
    return gr

@api_router.put("/grs/{gr_id}", response_model=GoodsReturn)
async def update_gr(gr_id: str, gr: GoodsReturn):
    doc = gr.model_dump(); doc['id'] = gr_id
    await db.update_one("grs", {"id": gr_id}, {"$set": doc})
    await _mark_purchase_barcodes_returned(doc.get('ref_invoice', ''), doc.get('supplier', ''), doc.get('returned_barcodes', []))
    return gr

@api_router.delete("/grs/{gr_id}")
async def delete_gr(gr_id: str):
    existing = await db.find_one("grs", {"id": gr_id})
    await db.delete_one("grs", {"id": gr_id})
    if existing:
        # revert: barcodes back to in_stock
        await _mark_purchase_barcodes_returned(
            existing.get('ref_invoice', ''), existing.get('supplier', ''),
            existing.get('returned_barcodes', []), status="in_stock"
        )
    return {"success": True}


async def _reconcile_purchase_barcodes(supplier: str, ref_invoice: str):
    """Self-healing reconciliation. For the (supplier, invoice_no) purchase,
    rebuild the per-barcode 'returned' state from ALL GR entries that
    reference it. Idempotent — calling it any number of times converges to
    the same correct state, so even buggy callers can never double-deduct.

    The source of truth is the GR ledger:
      • `standalone_grs` rows are ALWAYS counted (they're what the GR Entry
        app writes at SAVE time — the single source of truth for stock).
      • `grs` rows are counted only when they have NO standalone parent
        (legacy direct POST /grs entries from the Purchase app).
    Push-mirror `grs` rows (linked by standalone.pushed_to_id) are ignored
    so the same logical return never counts twice.
    """
    if not ref_invoice:
        return
    purchase = await db.find_one("purchases", {"invoice_no": ref_invoice, "supplier": supplier})
    if not purchase:
        return

    from collections import Counter
    expected = Counter()
    std_grs_rows = await db.find_all("standalone_grs")
    for s in std_grs_rows:
        if (s.get('supplier') or '') != supplier:
            continue
        if (s.get('ref_invoice') or s.get('invoice_no') or '') != ref_invoice:
            continue
        for code in (s.get('returned_barcodes') or []):
            expected[code] += 1
    pushed_grs_ids = {s.get('pushed_to_id') for s in std_grs_rows if s.get('pushed_to_id')}
    for g in await db.find_all("grs"):
        if g.get('id') in pushed_grs_ids:
            continue
        if (g.get('supplier') or '') != supplier:
            continue
        if (g.get('ref_invoice') or g.get('invoice_no') or '') != ref_invoice:
            continue
        for code in (g.get('returned_barcodes') or []):
            expected[code] += 1

    changed = False
    for ri in purchase.get('ref_items', []) or []:
        bcs = ri.get('barcodes', []) or []
        # Per code, ensure exactly `expected[code]` pieces are 'returned'.
        # Leave 'sold' / 'customer_returned' pieces untouched.
        by_code: Dict[str, List[dict]] = {}
        for bc in bcs:
            by_code.setdefault(bc.get('code'), []).append(bc)
        for code, pieces in by_code.items():
            want = expected.get(code, 0)
            cur_returned = [b for b in pieces if b.get('status') == 'returned']
            cur_in_stock = [b for b in pieces if b.get('status') == 'in_stock']
            if len(cur_returned) > want:
                # Over-returned — revert extras back to in_stock.
                for b in cur_returned[want:]:
                    b['status'] = 'in_stock'
                    changed = True
            elif len(cur_returned) < want:
                # Under-returned — flip more in_stock pieces to returned.
                need = want - len(cur_returned)
                for b in cur_in_stock[:need]:
                    b['status'] = 'returned'
                    changed = True
    if changed:
        await db.update_one("purchases", {"id": purchase['id']}, {"$set": {"ref_items": purchase['ref_items']}})


async def _reconcile_co_purchase_barcodes(supplier: str, ref_challan: str):
    """Same as `_reconcile_purchase_barcodes` but for CO purchases."""
    if not ref_challan:
        return
    purchase = await db.find_one("co_purchases", {"challan": ref_challan, "supplier": supplier})
    if not purchase:
        return

    from collections import Counter
    expected = Counter()
    std_co_rows = await db.find_all("standalone_co_grs")
    for s in std_co_rows:
        if (s.get('supplier') or '') != supplier:
            continue
        if (s.get('ref_challan') or s.get('note') or s.get('challan') or '') != ref_challan:
            continue
        for code in (s.get('returned_barcodes') or []):
            expected[code] += 1
    pushed_co_grs_ids = {s.get('pushed_to_id') for s in std_co_rows if s.get('pushed_to_id')}
    for g in await db.find_all("co_grs"):
        if g.get('id') in pushed_co_grs_ids:
            continue
        if (g.get('supplier') or '') != supplier:
            continue
        if (g.get('ref_challan') or g.get('note') or g.get('challan') or '') != ref_challan:
            continue
        for code in (g.get('returned_barcodes') or []):
            expected[code] += 1

    changed = False
    for it in purchase.get('items', []) or []:
        bcs = it.get('barcodes', []) or []
        by_code: Dict[str, List[dict]] = {}
        for bc in bcs:
            by_code.setdefault(bc.get('code'), []).append(bc)
        for code, pieces in by_code.items():
            want = expected.get(code, 0)
            cur_returned = [b for b in pieces if b.get('status') == 'returned']
            cur_in_stock = [b for b in pieces if b.get('status') == 'in_stock']
            if len(cur_returned) > want:
                for b in cur_returned[want:]:
                    b['status'] = 'in_stock'
                    changed = True
            elif len(cur_returned) < want:
                need = want - len(cur_returned)
                for b in cur_in_stock[:need]:
                    b['status'] = 'returned'
                    changed = True
    if changed:
        await db.update_one("co_purchases", {"id": purchase['id']}, {"$set": {"items": purchase['items']}})


async def _mark_purchase_barcodes_returned(ref_invoice: str, supplier: str, barcodes: List[str], status: str = "returned"):
    # Kept for API compatibility — delegates to the idempotent reconciler so
    # repeated calls / save+push cycles can never double-mark a barcode.
    await _reconcile_purchase_barcodes(supplier, ref_invoice)


# ==================== BARCODE LOOKUP ====================

class BarcodeLookup(BaseModel):
    code: str
    source: str  # 'purchase' | 'co_purchase'
    purchase_id: str
    invoice_no: str
    supplier: str
    item: str
    fit: str = ""
    brand: str = ""
    colour: str = ""
    size: str = ""
    status: str = "in_stock"
    selling_price: float = 0
    selling_discount: float = 0
    purchase_price: float = 0
    purchase_discount: float = 0
    cgst: float = 0
    sgst: float = 0
    igst: float = 0
    # Total pieces with this exact `code` that are currently in stock.
    # Used by the GR Entry app to prevent scanning more pieces than exist.
    in_stock_count: int = 0
    total_count: int = 0


# ==================== SALE (MARKDOWN) ====================
_AVAILABLE = ("in_stock", "customer_returned")
_LINES = (("purchases", "ref_items", "item"), ("co_purchases", "items", "name"))


class MarkdownChange(BaseModel):
    code: str
    qty: int = 1
    mrp: float
    discount: float


class MarkdownRequest(BaseModel):
    changes: List[MarkdownChange]


def _available(bc: dict, code: str) -> bool:
    return bc.get("code") == code and (bc.get("status") or "in_stock") in _AVAILABLE


@api_router.get("/sale-markdown/{code}")
async def sale_markdown_info(code: str):
    info, count = None, 0
    for collection, field, name_key in _LINES:
        for record in await db.find_all(collection):
            for line in record.get(field) or []:
                units = [bc for bc in line.get("barcodes") or [] if _available(bc, code)]
                if units and info is None:
                    info = {
                        "code": code, "item": line.get(name_key) or line.get("item") or "",
                        "brand": line.get("brand") or "", "size": str(units[0].get("size") or ""),
                        "mrp": float(line.get("selling_price") or 0),
                        "discount": float(line.get("selling_discount") or 0), "dp": bool(line.get("dp")),
                    }
                count += len(units)
    if not info:
        raise HTTPException(status_code=404, detail="No piece of this barcode is in stock")
    return {**info, "in_stock": count}


@api_router.post("/sale-markdown")
async def sale_markdown(request: MarkdownRequest):
    """Raise the sale discount (same sticker, all pieces of that code) or lower
    the MRP (chosen pieces get a new code and sticker). The affected pieces move
    to their own purchase line marked dp, so quantities and cost stay correct."""
    plans = []
    for change in request.changes:  # check everything before writing anything
        now = await sale_markdown_info(change.code)
        lower_mrp = change.mrp < now["mrp"] - 0.001
        if change.mrp > now["mrp"] + 0.001 or change.mrp <= 0:
            raise HTTPException(400, f"{change.code}: the new MRP must be lower than {now['mrp']:g}")
        if not 0 <= change.discount < change.mrp:
            raise HTTPException(400, f"{change.code}: the discount must be less than the MRP")
        if not lower_mrp and change.discount <= now["discount"] + 0.001:
            raise HTTPException(400, f"{change.code}: raise the discount or lower the MRP")
        if lower_mrp and not 1 <= change.qty <= now["in_stock"]:
            raise HTTPException(400, f"{change.code}: only {now['in_stock']} in stock")
        plans.append((change, lower_mrp))
    if len({c.code for c, _ in plans}) != len(plans):
        raise HTTPException(400, "The same barcode is listed twice")

    used = await _codes_in_use()
    stickers = []
    for change, lower_mrp in plans:
        new_code = change.code
        if lower_mrp:
            n = 1
            while f"3{n:08d}" in used:
                n += 1
            new_code = f"3{n:08d}"
            used[new_code] = ("sale", change.code)
        remaining = change.qty if lower_mrp else 10 ** 9
        for collection, field, name_key in _LINES:
            for record in await db.find_all(collection):
                lines, changed = [], False
                for line in record.get(field) or []:
                    units = list(line.get("barcodes") or [])
                    move = [i for i, bc in enumerate(units) if _available(bc, change.code)][:max(remaining, 0)]
                    if not move:
                        lines.append(line)
                        continue
                    changed = True
                    remaining -= len(move)
                    moved = [{**units[i], "code": new_code} for i in move]
                    if lower_mrp:
                        moved = [{**bc, "old_code": change.code} for bc in moved]
                    kept = [bc for i, bc in enumerate(units) if i not in move]
                    sizes = {k: float(v or 0) for k, v in (line.get("sizes") or {}).items()}
                    new_sizes = {}
                    for bc in moved:
                        size = str(bc.get("size") or "")
                        if size in sizes:
                            sizes[size] -= 1
                            new_sizes[size] = new_sizes.get(size, 0) + 1
                    sale_line = {**line, "selling_price": change.mrp, "selling_discount": change.discount,
                                 "dp": True, "barcodes": moved, "sizes": new_sizes, "qty": len(moved)}
                    if kept:
                        lines.append({**line, "barcodes": kept, "sizes": {k: v for k, v in sizes.items() if v > 0},
                                      "qty": max(float(line.get("qty") or len(units)) - len(moved), 0)})
                    lines.append(sale_line)
                    if lower_mrp:
                        stickers.append(sale_line)
                if changed:
                    await db.update_one(collection, {"id": record["id"]}, {"$set": {field: lines}})
    # sticker lines use one shape for both sources
    return {"updated": len(plans),
            "stickers": [{**line, "item": line.get("item") or line.get("name") or ""} for line in stickers]}


# ==================== CARRY-FORWARD (OLD) STOCK ====================
# Kept apart from purchases, so it never appears in Stock Report.

class CarryImport(BaseModel):
    rows: List[Dict[str, Any]]
    replace: bool = False


@api_router.get("/carry-stock")
async def get_carry_stock():
    return await db.find_all("carry_stock")


@api_router.post("/carry-stock")
async def import_carry_stock(request: CarryImport):
    merged: Dict[str, Dict[str, Any]] = {}
    for row in request.rows:
        code = str(row.get("code") or "").strip()
        try:
            qty = int(float(row.get("qty") or 0))
            mrp = float(row.get("mrp") or 0)
            discount = float(row.get("discount") or 0)
        except (TypeError, ValueError):
            raise HTTPException(400, f"{code or 'A row'}: quantity, MRP and discount must be numbers")
        if not code or qty <= 0:
            continue
        text = {k: str(row.get(k) or "").strip() for k in ("item", "brand", "fit", "colour", "size")}
        if code in merged:
            merged[code]["qty"] += qty
            merged[code]["qty_left"] += qty
        else:
            merged[code] = {"id": str(uuid.uuid4()), "code": code, **text, "mrp": mrp,
                            "discount": discount, "qty": qty, "qty_left": qty}
    if not merged:
        raise HTTPException(400, "No rows with a barcode and a quantity")
    if request.replace:
        await db.delete_many("carry_stock", {})
    existing = {r.get("code") for r in await db.find_all("carry_stock")}
    added = [row for code, row in merged.items() if code not in existing]
    for row in added:
        await db.insert_one("carry_stock", row)
    return {"added": len(added), "skipped": len(merged) - len(added)}


@api_router.delete("/carry-stock")
async def clear_carry_stock():
    await db.delete_many("carry_stock", {})
    return {"success": True}


@api_router.get("/barcodes/lookup-group/{code}")
async def lookup_barcode_group(code: str):
    """Return the ENTIRE purchase-entry (or co_purchase item) that contains
    the scanned `code`, including every barcode in that entry with its
    size + per-piece status. Used by the Billing app's Stock Check modal
    so the cashier can see the whole SKU's stock at a glance instead of
    just the single scanned piece.

    Response shape::

        {
          "code": "<scanned>",
          "source": "purchase" | "co_purchase",
          "purchase_id": "...",
          "invoice_no": "...",
          "supplier": "...",
          "item": "...", "brand": "...", "fit": "...", "colour": "...",
          "selling_price": float, "selling_discount": float,
          "barcodes": [{"code": "...", "size": "...", "status": "..."}],
          "in_stock_count": int, "sold_count": int, "returned_count": int,
          "total_count": int,
          "scanned_size": "...",
          "scanned_status": "..."
        }
    """
    # Walk purchases first (most common), then co_purchases.
    purchases = await db.find_all("purchases")
    for p in purchases:
        for ri in p.get('ref_items', []) or []:
            barcodes_list = ri.get('barcodes', []) or []
            if any((bc.get('code') == code) for bc in barcodes_list):
                # Build the response payload for this ref_item.
                scanned = next((bc for bc in barcodes_list if bc.get('code') == code), {})
                in_stock = sum(1 for bc in barcodes_list if (bc.get('status') or 'in_stock') == 'in_stock')
                sold = sum(1 for bc in barcodes_list if bc.get('status') == 'sold')
                returned = sum(1 for bc in barcodes_list if bc.get('status') in ('returned', 'customer_returned'))
                return {
                    "code": code,
                    "source": "purchase",
                    "purchase_id": p.get('id', ''),
                    "invoice_no": p.get('invoice_no', ''),
                    "supplier": p.get('supplier', ''),
                    "item": ri.get('item', ''),
                    "brand": ri.get('brand', '') or '',
                    "fit": ri.get('fit', '') or '',
                    "colour": ri.get('colour', '') or '',
                    "selling_price": float(ri.get('selling_price') or 0),
                    "selling_discount": float(ri.get('selling_discount') or 0),
                    "purchase_price": float(ri.get('purchase_price') or 0),
                    "barcodes": [
                        {
                            "code": bc.get('code', ''),
                            "size": str(bc.get('size', '') or ''),
                            "status": bc.get('status', 'in_stock'),
                        } for bc in barcodes_list
                    ],
                    "in_stock_count": in_stock,
                    "sold_count": sold,
                    "returned_count": returned,
                    "total_count": len(barcodes_list),
                    "scanned_size": str(scanned.get('size', '') or ''),
                    "scanned_status": scanned.get('status', 'in_stock'),
                }

    co_purchases = await db.find_all("co_purchases")
    for p in co_purchases:
        for it in p.get('items', []) or []:
            barcodes_list = it.get('barcodes', []) or []
            if any((bc.get('code') == code) for bc in barcodes_list):
                scanned = next((bc for bc in barcodes_list if bc.get('code') == code), {})
                in_stock = sum(1 for bc in barcodes_list if (bc.get('status') or 'in_stock') == 'in_stock')
                sold = sum(1 for bc in barcodes_list if bc.get('status') == 'sold')
                returned = sum(1 for bc in barcodes_list if bc.get('status') in ('returned', 'customer_returned'))
                return {
                    "code": code,
                    "source": "co_purchase",
                    "purchase_id": p.get('id', ''),
                    "invoice_no": p.get('challan', ''),
                    "supplier": p.get('supplier', ''),
                    "item": it.get('name', ''),
                    "brand": it.get('brand', '') or '',
                    "fit": it.get('fit', '') or '',
                    "colour": it.get('colour', '') or '',
                    "selling_price": float(it.get('selling_price') or 0),
                    "selling_discount": float(it.get('selling_discount') or 0),
                    "purchase_price": float(it.get('purchase_price') or 0),
                    "barcodes": [
                        {
                            "code": bc.get('code', ''),
                            "size": str(bc.get('size', '') or ''),
                            "status": bc.get('status', 'in_stock'),
                        } for bc in barcodes_list
                    ],
                    "in_stock_count": in_stock,
                    "sold_count": sold,
                    "returned_count": returned,
                    "total_count": len(barcodes_list),
                    "scanned_size": str(scanned.get('size', '') or ''),
                    "scanned_status": scanned.get('status', 'in_stock'),
                }

    return None


@api_router.get("/barcodes/lookup/{code}", response_model=Optional[BarcodeLookup])
async def lookup_barcode(code: str):
    """Return a SKU snapshot for the scanned barcode. Multiple pieces of the
    same SKU share the same code, so we deliberately PREFER a piece whose
    per-piece `status` is `in_stock`. Only when no in-stock piece remains do
    we surface a sold / returned piece — that's the signal the POS uses to
    raise the "Not enough balance" prompt.
    """
    candidates: List[Dict[str, Any]] = []

    purchases = await db.find_all("purchases")
    for p in purchases:
        for ri in p.get('ref_items', []) or []:
            for bc in ri.get('barcodes', []) or []:
                if bc.get('code') == code:
                    candidates.append({
                        "status_pref": 0 if (bc.get('status') == 'in_stock') else 1,
                        "lookup": BarcodeLookup(
                            code=code, source='purchase',
                            purchase_id=p.get('id', ''),
                            invoice_no=p.get('invoice_no', ''),
                            supplier=p.get('supplier', ''),
                            item=ri.get('item', ''),
                            fit=ri.get('fit', '') or '',
                            brand=ri.get('brand', '') or '',
                            colour=ri.get('colour', '') or '',
                            size=str(bc.get('size', '') or ''),
                            status=bc.get('status', 'in_stock'),
                            selling_price=float(ri.get('selling_price') or 0),
                            selling_discount=float(ri.get('selling_discount') or 0),
                            purchase_price=float(ri.get('purchase_price') or 0),
                            purchase_discount=float(ri.get('purchase_discount') or 0),
                            cgst=float(ri.get('cgst') or 0),
                            sgst=float(ri.get('sgst') or 0),
                            igst=float(ri.get('igst') or 0),
                        ),
                    })

    co_purchases = await db.find_all("co_purchases")
    for p in co_purchases:
        for it in p.get('items', []) or []:
            for bc in it.get('barcodes', []) or []:
                if bc.get('code') == code:
                    candidates.append({
                        "status_pref": 0 if (bc.get('status') == 'in_stock') else 1,
                        "lookup": BarcodeLookup(
                            code=code, source='co_purchase',
                            purchase_id=p.get('id', ''),
                            invoice_no=p.get('challan', ''),
                            supplier=p.get('supplier', ''),
                            item=it.get('name', ''),
                            fit=it.get('fit', '') or '',
                            brand=it.get('brand', '') or '',
                            colour=it.get('colour', '') or '',
                            size=str(bc.get('size', '') or ''),
                            status=bc.get('status', 'in_stock'),
                            selling_price=float(it.get('selling_price') or 0),
                            selling_discount=float(it.get('selling_discount') or 0),
                            purchase_price=float(it.get('purchase_price') or 0),
                            purchase_discount=float(it.get('purchase_discount') or 0),
                            cgst=float(it.get('cgst') or 0),
                            sgst=float(it.get('sgst') or 0),
                            igst=float(it.get('igst') or 0),
                        ),
                    })

    if not candidates:
        old = await db.find_one("carry_stock", {"code": code})
        if not old:
            return None
        left = int(old.get("qty_left") or 0)
        return BarcodeLookup(
            code=code, source="carry", purchase_id="", invoice_no="", supplier="",
            item=old.get("item", ""), brand=old.get("brand", ""), fit=old.get("fit", ""),
            colour=old.get("colour", ""), size=old.get("size", ""),
            status="in_stock" if left > 0 else "sold",
            selling_price=float(old.get("mrp") or 0), selling_discount=float(old.get("discount") or 0),
            in_stock_count=max(left, 0),
        )
    candidates.sort(key=lambda c: c["status_pref"])
    # Tally how many pieces with this exact `code` are in_stock vs total
    # across all purchases/co_purchases. The GR Entry app uses
    # `in_stock_count` to enforce a "Not enough balance" guard when the
    # user tries to scan more pieces than physically remain.
    in_stock_n = 0
    total_n = 0
    for c in candidates:
        total_n += 1
        if c["status_pref"] == 0:  # 0 means status == 'in_stock'
            in_stock_n += 1
    chosen = candidates[0]["lookup"]
    chosen.in_stock_count = in_stock_n
    chosen.total_count = total_n
    return chosen


# ==================== PAYMENTS ====================

@api_router.get("/payments")
async def get_payments():
    return await db.find_all("payments")

@api_router.post("/payments")
async def create_payment(payment: Dict[str, Any]):
    # Accept any payment shape (purchase or co_payment). Ensure id + created_at.
    payment.setdefault('id', str(uuid.uuid4()))
    payment.setdefault('type', payment.get('type', 'payment'))
    payment.setdefault('created_at', datetime.now(timezone.utc).isoformat())
    await db.insert_one("payments", payment)
    return payment

@api_router.put("/payments/{payment_id}")
async def update_payment(payment_id: str, payment: Dict[str, Any]):
    # Preserve identity + creation timestamp; refresh anything else the
    # caller sent (amount, mode, date, reference, etc.).
    payment['id'] = payment_id
    payment['updated_at'] = datetime.now(timezone.utc).isoformat()
    payment.pop('_id', None)
    await db.update_one("payments", {"id": payment_id}, {"$set": payment})
    return payment

@api_router.delete("/payments/{payment_id}")
async def delete_payment(payment_id: str):
    await db.delete_one("payments", {"id": payment_id})
    return {"success": True}


# ==================== ROUND OFFS ====================

@api_router.get("/roundoffs", response_model=List[RoundOff])
async def get_roundoffs():
    return await db.find_all("roundoffs")

@api_router.post("/roundoffs", response_model=RoundOff)
async def create_roundoff(roundoff: RoundOff):
    doc = roundoff.model_dump()
    existing = await db.find_one("roundoffs", {"invoice_no": roundoff.invoice_no})
    if existing:
        await db.update_one("roundoffs", {"invoice_no": roundoff.invoice_no}, {"$set": doc})
    else:
        await db.insert_one("roundoffs", doc)
    return roundoff


# ==================== CO PURCHASES ====================

@api_router.get("/co-purchases", response_model=List[COPurchase])
async def get_co_purchases():
    return await db.find_all("co_purchases")

@api_router.post("/co-purchases", response_model=COPurchase)
async def create_co_purchase(purchase: COPurchase):
    doc = purchase.model_dump()
    doc = await _ensure_barcodes_co(doc)
    await db.insert_one("co_purchases", doc)
    return COPurchase(**doc)

@api_router.put("/co-purchases/{purchase_id}", response_model=COPurchase)
async def update_co_purchase(purchase_id: str, purchase: COPurchase):
    doc = purchase.model_dump(); doc['id'] = purchase_id
    doc = await _ensure_barcodes_co(doc)
    await db.update_one("co_purchases", {"id": purchase_id}, {"$set": doc})
    return COPurchase(**doc)

@api_router.delete("/co-purchases/{purchase_id}")
async def delete_co_purchase(purchase_id: str):
    await db.delete_one("co_purchases", {"id": purchase_id})
    return {"success": True}


# ==================== CO GOODS RETURNS ====================

@api_router.get("/co-grs", response_model=List[COGR])
async def get_co_grs():
    return await db.find_all("co_grs")

@api_router.post("/co-grs", response_model=COGR)
async def create_co_gr(gr: COGR):
    doc = gr.model_dump()
    await db.insert_one("co_grs", doc)
    await _mark_co_barcodes_returned(doc.get('ref_challan', '') or doc.get('note', ''), doc.get('supplier', ''), doc.get('returned_barcodes', []))
    return gr

@api_router.put("/co-grs/{gr_id}", response_model=COGR)
async def update_co_gr(gr_id: str, gr: COGR):
    doc = gr.model_dump(); doc['id'] = gr_id
    await db.update_one("co_grs", {"id": gr_id}, {"$set": doc})
    await _mark_co_barcodes_returned(doc.get('ref_challan', '') or doc.get('note', ''), doc.get('supplier', ''), doc.get('returned_barcodes', []))
    return gr

@api_router.delete("/co-grs/{gr_id}")
async def delete_co_gr(gr_id: str):
    existing = await db.find_one("co_grs", {"id": gr_id})
    await db.delete_one("co_grs", {"id": gr_id})
    if existing:
        await _mark_co_barcodes_returned(
            existing.get('ref_challan', '') or existing.get('note', ''),
            existing.get('supplier', ''),
            existing.get('returned_barcodes', []),
            status="in_stock"
        )
    return {"success": True}


async def _mark_co_barcodes_returned(ref_challan: str, supplier: str, barcodes: List[str], status: str = "returned"):
    # Idempotent — delegates to the reconciler so repeated calls / save+push
    # cycles can never double-mark a barcode.
    await _reconcile_co_purchase_barcodes(supplier, ref_challan)


# ==================== STANDALONE GRs ====================

@api_router.get("/standalone-grs", response_model=List[StandaloneGR])
async def get_standalone_grs():
    return await db.find_all("standalone_grs")

@api_router.post("/standalone-grs", response_model=StandaloneGR)
async def create_standalone_gr(gr: StandaloneGR):
    doc = gr.model_dump()
    await db.insert_one("standalone_grs", doc)
    # Stock impact happens at SAVE-time (not at push) so the GR is reflected
    # in stock exactly once.
    barcodes = doc.get('returned_barcodes') or []
    if barcodes:
        await _mark_purchase_barcodes_returned(
            doc.get('ref_invoice', '') or doc.get('invoice_no', ''),
            doc.get('supplier', ''), barcodes, status="returned",
        )
    return gr

@api_router.put("/standalone-grs/{gr_id}", response_model=StandaloneGR)
async def update_standalone_gr(gr_id: str, gr: StandaloneGR):
    # Revert prior barcode adjustments first so the update is idempotent.
    prev = await db.find_one("standalone_grs", {"id": gr_id})
    if prev and prev.get('returned_barcodes'):
        await _mark_purchase_barcodes_returned(
            prev.get('ref_invoice', '') or prev.get('invoice_no', ''),
            prev.get('supplier', ''), prev.get('returned_barcodes') or [],
            status="in_stock",
        )
    doc = gr.model_dump(); doc['id'] = gr_id
    await db.update_one("standalone_grs", {"id": gr_id}, {"$set": doc})
    barcodes = doc.get('returned_barcodes') or []
    if barcodes:
        await _mark_purchase_barcodes_returned(
            doc.get('ref_invoice', '') or doc.get('invoice_no', ''),
            doc.get('supplier', ''), barcodes, status="returned",
        )
    return gr

@api_router.delete("/standalone-grs/{gr_id}")
async def delete_standalone_gr(gr_id: str):
    existing = await db.find_one("standalone_grs", {"id": gr_id})
    await db.delete_one("standalone_grs", {"id": gr_id})
    if existing and existing.get('returned_barcodes'):
        await _mark_purchase_barcodes_returned(
            existing.get('ref_invoice', '') or existing.get('invoice_no', ''),
            existing.get('supplier', ''), existing.get('returned_barcodes') or [],
            status="in_stock",
        )
    return {"success": True}

@api_router.get("/standalone-co-grs", response_model=List[StandaloneCOGR])
async def get_standalone_co_grs():
    return await db.find_all("standalone_co_grs")

@api_router.post("/standalone-co-grs", response_model=StandaloneCOGR)
async def create_standalone_co_gr(gr: StandaloneCOGR):
    doc = gr.model_dump()
    await db.insert_one("standalone_co_grs", doc)
    barcodes = doc.get('returned_barcodes') or []
    if barcodes:
        await _mark_co_barcodes_returned(
            doc.get('ref_challan', '') or doc.get('note', '') or doc.get('challan', ''),
            doc.get('supplier', ''), barcodes, status="returned",
        )
    return gr

@api_router.put("/standalone-co-grs/{gr_id}", response_model=StandaloneCOGR)
async def update_standalone_co_gr(gr_id: str, gr: StandaloneCOGR):
    prev = await db.find_one("standalone_co_grs", {"id": gr_id})
    if prev and prev.get('returned_barcodes'):
        await _mark_co_barcodes_returned(
            prev.get('ref_challan', '') or prev.get('note', '') or prev.get('challan', ''),
            prev.get('supplier', ''), prev.get('returned_barcodes') or [],
            status="in_stock",
        )
    doc = gr.model_dump(); doc['id'] = gr_id
    await db.update_one("standalone_co_grs", {"id": gr_id}, {"$set": doc})
    barcodes = doc.get('returned_barcodes') or []
    if barcodes:
        await _mark_co_barcodes_returned(
            doc.get('ref_challan', '') or doc.get('note', '') or doc.get('challan', ''),
            doc.get('supplier', ''), barcodes, status="returned",
        )
    return gr

@api_router.delete("/standalone-co-grs/{gr_id}")
async def delete_standalone_co_gr(gr_id: str):
    existing = await db.find_one("standalone_co_grs", {"id": gr_id})
    await db.delete_one("standalone_co_grs", {"id": gr_id})
    if existing and existing.get('returned_barcodes'):
        await _mark_co_barcodes_returned(
            existing.get('ref_challan', '') or existing.get('note', '') or existing.get('challan', ''),
            existing.get('supplier', ''), existing.get('returned_barcodes') or [],
            status="in_stock",
        )
    return {"success": True}


# -------- Push standalone GR / CO GR into Purchase / CO Purchase app --------

@api_router.post("/standalone-grs/{gr_id}/push")
async def push_standalone_gr(gr_id: str):
    """Push a standalone PO GR entry into the Purchase app's Goods Return ledger.

    Effects:
      * Creates (or updates if already pushed) a row in the `grs` collection
        with all the fields from the standalone GR — including any scanned barcodes.
      * Marks each scanned barcode in the linked purchase invoice as `returned`
        (i.e. removed from stock).
      * Marks the standalone GR as `pushed=True` and stores the pushed row id.
    The standalone entry remains editable; re-pushing updates the same target row.
    """
    src = await db.find_one("standalone_grs", {"id": gr_id})
    if not src:
        raise HTTPException(status_code=404, detail="Standalone GR not found")

    barcodes = src.get("returned_barcodes", []) or []
    target_id = src.get("pushed_to_id") or str(uuid.uuid4())
    gr_doc = {
        "id": target_id,
        "type": "gr",
        "supplier": src.get("supplier", ""),
        "invoice_no": src.get("invoice_no", ""),
        "invoice_date": src.get("invoice_date", ""),
        "ref_invoice": src.get("ref_invoice", ""),
        "gross": float(src.get("gross") or 0),
        "discount": float(src.get("discount") or 0),
        "cgst": float(src.get("cgst") or 0),
        "sgst": float(src.get("sgst") or 0),
        "igst": float(src.get("igst") or 0),
        "gst_amount": float(src.get("gst_amount") or 0),
        "round_off": float(src.get("round_off") or 0),
        "net": float(src.get("net") or 0),
        "ref_items": src.get("ref_items", []) or [],
        "returned_barcodes": barcodes,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    existing = await db.find_one("grs", {"id": target_id})
    if existing:
        await db.update_one("grs", {"id": target_id}, {"$set": gr_doc})
    else:
        await db.insert_one("grs", gr_doc)

    # NOTE: Stock impact (barcode → returned) is applied at SAVE-time
    # (create_standalone_gr / update_standalone_gr). The push step is
    # ledger-only so a single GR never affects stock twice.

    now_iso = datetime.now(timezone.utc).isoformat()
    await db.update_one(
        "standalone_grs",
        {"id": gr_id},
        {"$set": {"pushed": True, "pushed_at": now_iso, "pushed_to_id": target_id}},
    )

    return {
        "success": True,
        "gr_id": gr_id,
        "pushed_to_id": target_id,
        "barcodes_adjusted": len(barcodes),
        "pushed_at": now_iso,
        "target": gr_doc,
    }


@api_router.post("/standalone-co-grs/{gr_id}/push")
async def push_standalone_co_gr(gr_id: str):
    """Push a standalone CO GR entry into the CO Purchase app's GR ledger."""
    src = await db.find_one("standalone_co_grs", {"id": gr_id})
    if not src:
        raise HTTPException(status_code=404, detail="Standalone CO GR not found")

    barcodes = src.get("returned_barcodes", []) or []
    target_id = src.get("pushed_to_id") or str(uuid.uuid4())
    gr_doc = {
        "id": target_id,
        "supplier": src.get("supplier", ""),
        "challan": src.get("challan", ""),
        "date": src.get("date", ""),
        "ref_challan": src.get("note", "") or "",
        "items": src.get("items", []) or [],
        "total_qty": float(src.get("total_qty") or 0),
        "final_amount": float(src.get("final_amount") or 0),
        "discount": float(src.get("discount") or 0),
        "note": src.get("note", "") or "",
        "returned_barcodes": barcodes,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }

    existing = await db.find_one("co_grs", {"id": target_id})
    if existing:
        await db.update_one("co_grs", {"id": target_id}, {"$set": gr_doc})
    else:
        await db.insert_one("co_grs", gr_doc)

    # NOTE: Stock impact is applied at SAVE-time on the standalone entry — the
    # push step copies the row into the canonical `co_grs` ledger only.

    now_iso = datetime.now(timezone.utc).isoformat()
    await db.update_one(
        "standalone_co_grs",
        {"id": gr_id},
        {"$set": {"pushed": True, "pushed_at": now_iso, "pushed_to_id": target_id}},
    )

    return {
        "success": True,
        "gr_id": gr_id,
        "pushed_to_id": target_id,
        "barcodes_adjusted": len(barcodes),
        "pushed_at": now_iso,
        "target": gr_doc,
    }


# ==================== DAILY ENTRIES ====================

@api_router.get("/daily-entries", response_model=List[DailyEntry])
async def get_daily_entries():
    return await db.find_all("daily_entries")

@api_router.get("/daily-entries/{date}")
async def get_daily_entry(date: str):
    return await db.find_one("daily_entries", {"date": date})

@api_router.post("/daily-entries", response_model=DailyEntry)
async def create_daily_entry(entry: DailyEntry):
    doc = entry.model_dump()
    existing = await db.find_one("daily_entries", {"date": entry.date})
    if existing:
        doc['id'] = existing.get('id', entry.id)
        await db.update_one("daily_entries", {"date": entry.date}, {"$set": doc})
    else:
        await db.insert_one("daily_entries", doc)
    return entry

@api_router.delete("/daily-entries/{date}")
async def delete_daily_entry(date: str):
    await db.delete_one("daily_entries", {"date": date})
    return {"success": True}


# ==================== EXPENSE CATEGORIES / CREDITORS / STOCK ====================

@api_router.get("/expense-categories", response_model=List[ExpenseCategory])
async def get_expense_categories():
    return await db.find_all("expense_categories")

@api_router.post("/expense-categories", response_model=ExpenseCategory)
async def create_expense_category(category: ExpenseCategory):
    await db.insert_one("expense_categories", category.model_dump())
    return category

@api_router.delete("/expense-categories/{category_id}")
async def delete_expense_category(category_id: str):
    await db.delete_one("expense_categories", {"id": category_id})
    return {"success": True}

@api_router.get("/creditors", response_model=List[Creditor])
async def get_creditors():
    return await db.find_all("creditors")

@api_router.post("/creditors", response_model=Creditor)
async def create_creditor(creditor: Creditor):
    await db.insert_one("creditors", creditor.model_dump())
    return creditor

@api_router.put("/creditors/{creditor_id}", response_model=Creditor)
async def update_creditor(creditor_id: str, creditor: Creditor):
    doc = creditor.model_dump(); doc['id'] = creditor_id
    await db.update_one("creditors", {"id": creditor_id}, {"$set": doc})
    return creditor

@api_router.delete("/creditors/{creditor_id}")
async def delete_creditor(creditor_id: str):
    await db.delete_one("creditors", {"id": creditor_id})
    return {"success": True}

@api_router.get("/stock-info", response_model=StockInfo)
async def get_stock_info():
    info = await db.find_one("stock_info", {})
    return info or StockInfo().model_dump()

@api_router.post("/stock-info", response_model=StockInfo)
async def save_stock_info(info: StockInfo):
    await db.delete_many("stock_info")
    await db.insert_one("stock_info", info.model_dump())
    return info


# ==================== EMPLOYEES / ATTENDANCE / ADVANCES / SALARIES ====================

@api_router.get("/employees", response_model=List[Employee])
async def get_employees():
    return await db.find_all("employees")

@api_router.post("/employees", response_model=Employee)
async def create_employee(employee: Employee):
    await db.insert_one("employees", employee.model_dump())
    return employee

@api_router.put("/employees/{employee_id}", response_model=Employee)
async def update_employee(employee_id: str, employee: Employee):
    doc = employee.model_dump(); doc['id'] = employee_id
    await db.update_one("employees", {"id": employee_id}, {"$set": doc})
    return employee

@api_router.delete("/employees/{employee_id}")
async def delete_employee(employee_id: str):
    await db.delete_one("employees", {"id": employee_id})
    return {"success": True}

@api_router.get("/attendance/{emp_id}/{year}/{month}")
async def get_attendance(emp_id: str, year: int, month: int):
    return await db.find_one("attendance", {"emp_id": emp_id, "year": year, "month": month})

@api_router.post("/attendance", response_model=Attendance)
async def save_attendance(attendance: Attendance):
    doc = attendance.model_dump()
    existing = await db.find_one("attendance", {
        "emp_id": attendance.emp_id, "year": attendance.year, "month": attendance.month
    })
    if existing:
        doc['id'] = existing.get('id', attendance.id)
        await db.update_one(
            "attendance",
            {"emp_id": attendance.emp_id, "year": attendance.year, "month": attendance.month},
            {"$set": doc}
        )
    else:
        await db.insert_one("attendance", doc)
    return attendance

@api_router.get("/advances", response_model=List[Advance])
async def get_advances():
    return await db.find_all("advances")

@api_router.get("/advances/{emp_id}/{year}/{month}", response_model=List[Advance])
async def get_employee_advances(emp_id: str, year: int, month: int):
    return await db.find("advances", {"emp_id": emp_id, "year": year, "month": month})

@api_router.post("/advances", response_model=Advance)
async def create_advance(advance: Advance):
    await db.insert_one("advances", advance.model_dump())
    return advance

@api_router.delete("/advances/{advance_id}")
async def delete_advance(advance_id: str):
    await db.delete_one("advances", {"id": advance_id})
    return {"success": True}

@api_router.get("/salaries", response_model=List[Salary])
async def get_salaries():
    return await db.find_all("salaries")

@api_router.get("/salaries/{emp_id}/{year}/{month}")
async def get_employee_salary(emp_id: str, year: int, month: int):
    return await db.find_one("salaries", {"emp_id": emp_id, "year": year, "month": month})

@api_router.post("/salaries", response_model=Salary)
async def save_salary(salary: Salary):
    doc = salary.model_dump()
    existing = await db.find_one("salaries", {
        "emp_id": salary.emp_id, "year": salary.year, "month": salary.month
    })
    if existing:
        doc['id'] = existing.get('id', salary.id)
        await db.update_one(
            "salaries",
            {"emp_id": salary.emp_id, "year": salary.year, "month": salary.month},
            {"$set": doc}
        )
    else:
        await db.insert_one("salaries", doc)
    return salary


# ==================== BILLING / SALES ====================

async def _mark_purchase_barcodes_status(barcodes: List[str], status: str = "sold"):
    """Update barcode `status` field across purchases and co_purchases.
    status='sold' marks them sold; status='in_stock' reverts them on bill delete.

    Barcodes may legitimately repeat (8-digit SKU codes — one code per SKU,
    multiple pieces per code). We therefore flip exactly N pieces for N
    occurrences of a given code, preferring the matching prior-state piece
    (in_stock when selling, sold when reverting/returning).
    """
    if not barcodes:
        return
    from collections import Counter
    needed = Counter(barcodes)
    # When marking 'sold' we look for pieces currently in_stock; for any other
    # target status (in_stock / returned) we look for pieces currently 'sold'.
    src_status = "in_stock" if status == "sold" else "sold"

    async def _flip_collection(coll_name: str, items_key: str):
        nonlocal needed
        docs = await db.find_all(coll_name)
        for p in docs:
            if not any(v > 0 for v in needed.values()):
                return
            changed = False
            for ri in p.get(items_key, []) or []:
                for bc in ri.get('barcodes', []) or []:
                    code = bc.get('code')
                    if needed.get(code, 0) <= 0:
                        continue
                    # Prefer pieces in the expected source status; fall back to
                    # any piece if no exact match remains (defensive).
                    if bc.get('status') == src_status:
                        bc['status'] = status
                        needed[code] -= 1
                        changed = True
            if changed:
                await db.update_one(coll_name, {"id": p.get('id', '')}, p)

        # Fallback pass — flip whatever remains regardless of source status.
        if any(v > 0 for v in needed.values()):
            docs = await db.find_all(coll_name)
            for p in docs:
                if not any(v > 0 for v in needed.values()):
                    return
                changed = False
                for ri in p.get(items_key, []) or []:
                    for bc in ri.get('barcodes', []) or []:
                        code = bc.get('code')
                        if needed.get(code, 0) <= 0:
                            continue
                        if bc.get('status') != status:
                            bc['status'] = status
                            needed[code] -= 1
                            changed = True
                if changed:
                    await db.update_one(coll_name, {"id": p.get('id', '')}, p)

    await _flip_collection("purchases", "ref_items")
    await _flip_collection("co_purchases", "items")

    # Codes no purchase has: carried-forward old stock.
    for code, count in needed.items():
        old = await db.find_one("carry_stock", {"code": code}) if count > 0 else None
        if old:
            change = -count if status == "sold" else count
            left = max(0, min(int(old.get("qty") or 0), int(old.get("qty_left") or 0) + change))
            await db.update_one("carry_stock", {"code": code}, {"$set": {"qty_left": left}})


def _current_fy_label(now: Optional[datetime] = None) -> str:
    """Indian financial year label as 'YY-YY' (Apr 1 → Mar 31). Example: Jun 2026 → '26-27'."""
    n = now or datetime.now(timezone.utc)
    if n.month >= 4:
        y1, y2 = n.year, n.year + 1
    else:
        y1, y2 = n.year - 1, n.year
    return f"{str(y1)[-2:]}-{str(y2)[-2:]}"


import asyncio
_BILL_NO_LOCK = asyncio.Lock()


async def _next_bill_no() -> str:
    """Generates MJ/<FY>/<NNNNN> where NNNNN is the per-FY 5-digit sequence starting at 00001."""
    fy = _current_fy_label()
    prefix = f"MJ/{fy}/"
    sales = await db.find_all("sales")
    nums = []
    for s in sales:
        bn = str(s.get('bill_no', '') or '')
        if bn.startswith(prefix):
            tail = bn[len(prefix):]
            try:
                nums.append(int(tail))
            except Exception:
                pass
    nxt = (max(nums) + 1) if nums else 1
    return f"{prefix}{nxt:05d}"


@api_router.get("/sales/next-bill-no")
async def peek_next_bill_no():
    return {"bill_no": await _next_bill_no()}


# ==================== LOYALTY ENGINE ====================

LOYALTY_DEFAULTS = {
    "earn_threshold": 100.0,   # ₹ spent to earn 1 point
    "redeem_value": 1.0,       # ₹ value per redeemed point
    "min_redemption": 50.0,    # minimum redemption value (₹) per bill
}


async def _load_loyalty_config() -> Dict[str, float]:
    doc = await db.find_one("settings", {"key": "loyalty"})
    if not doc:
        return {**LOYALTY_DEFAULTS}
    return {
        "earn_threshold": float(doc.get("earn_threshold") or LOYALTY_DEFAULTS["earn_threshold"]),
        "redeem_value": float(doc.get("redeem_value") or LOYALTY_DEFAULTS["redeem_value"]),
        "min_redemption": float(doc.get("min_redemption") or LOYALTY_DEFAULTS["min_redemption"]),
    }


class LoyaltyConfig(BaseModel):
    earn_threshold: float = LOYALTY_DEFAULTS["earn_threshold"]
    redeem_value: float = LOYALTY_DEFAULTS["redeem_value"]
    min_redemption: float = LOYALTY_DEFAULTS["min_redemption"]


@api_router.get("/loyalty-config")
async def get_loyalty_config():
    return await _load_loyalty_config()


@api_router.put("/loyalty-config")
async def update_loyalty_config(payload: LoyaltyConfig):
    data = payload.model_dump()
    data["key"] = "loyalty"
    data["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.upsert_one("settings", {"key": "loyalty"}, data)
    # Iter 26: Saving the config now AUTOMATICALLY recomputes every
    # customer balance + the per-sale `points_earned` so the Customer
    # Data table + Purchase History modal reflect the new earn-rate
    # immediately (no separate "Recompute now" click required). The
    # endpoint still returns the config payload (not the updated count)
    # so the existing UI consumer stays compatible.
    try:
        recomputed = await _recompute_all_customer_loyalty_points()
    except Exception:
        recomputed = 0
    cfg = await _load_loyalty_config()
    cfg["recomputed_customers"] = recomputed
    return cfg


async def _recompute_all_customer_loyalty_points() -> int:
    """Recalculate `loyalty_points` for every customer AND `points_earned`
    on every sale using the current earn_threshold against full sales
    history. Sales are matched to a customer by phone OR by name
    (case-insensitive, trimmed) — the same matching rule the Purchase
    History modal uses — so bills saved without a phone (name-only
    walk-in regulars, legacy data) still credit the right customer.
    Redemptions already applied on past sales are preserved as a
    deduction so balances can never go negative.

    Iter 26: ALSO rewrites the per-sale `points_earned` field using the
    current earn_threshold so the Purchase History modal (and any other
    UI reading sale.points_earned) reflects the new rate immediately,
    not just the per-customer aggregate balance.

    Returns the count of customers updated.
    """
    cfg = await _load_loyalty_config()
    earn_threshold = max(1.0, float(cfg.get('earn_threshold') or 100.0))

    sales = await db.find_all("sales")
    customers = await db.find_all("customers")

    # ---- Pass 1: rewrite per-sale `points_earned` using the new rate.
    # We touch every sale (regardless of whether it's tied to a customer)
    # so the Sales History view + Purchase History modal both see the
    # updated number after a config change.
    for s in sales:
        total = float(s.get('total') or 0)
        new_earned = int(total // earn_threshold) if total > 0 else 0
        if int(s.get('points_earned') or 0) != new_earned:
            await db.update_one(
                "sales",
                {"id": s.get('id')},
                {"$set": {"points_earned": new_earned}},
            )
            s['points_earned'] = new_earned  # keep local copy in sync for pass 2

    def _digits(v: Any) -> str:
        return ''.join(ch for ch in str(v or '') if ch.isdigit())

    def _norm(v: Any) -> str:
        return str(v or '').strip().lower()

    updated = 0
    for cust in customers:
        target_phone = _digits(cust.get('phone'))
        target_name = _norm(cust.get('name'))
        if not target_phone and not target_name:
            continue
        earned = 0
        redeemed = 0
        for s in sales:
            sp = _digits(s.get('customer_phone'))
            sn = _norm(s.get('customer_name'))
            phone_match = bool(target_phone and sp and sp == target_phone)
            name_match = bool(target_name and sn and sn == target_name)
            if not (phone_match or name_match):
                continue
            total = float(s.get('total') or 0)
            if total > 0:
                earned += int(total // earn_threshold)
            redeemed += int(float(s.get('points_redeemed') or 0))
        new_balance = max(0.0, float(earned - redeemed))
        cur_balance = float(cust.get('loyalty_points') or 0)
        if abs(new_balance - cur_balance) > 1e-9:
            await db.update_one(
                "customers",
                {"id": cust.get('id')},
                {"$set": {"loyalty_points": new_balance,
                          "updated_at": datetime.now(timezone.utc).isoformat()}},
            )
            updated += 1
    return updated


@api_router.post("/loyalty/recompute")
async def recompute_loyalty_points():
    """Manual trigger to recompute all customer loyalty balances against the
    current earn-threshold. Same logic that runs automatically when the
    loyalty config is saved — exposed separately so the UI can offer a
    'recompute now' action if needed."""
    n = await _recompute_all_customer_loyalty_points()
    return {"updated": n}


async def _get_customer_by_phone(phone: str) -> Optional[Dict[str, Any]]:
    if not phone:
        return None
    return await db.find_one("customers", {"phone": phone.strip()})


@api_router.get("/loyalty/by-phone/{phone}")
async def loyalty_by_phone(phone: str):
    """Lookup customer's available loyalty balance + the current earning rules.
    Returns {points, redeem_value, min_redemption, earn_threshold, can_redeem_value}.
    """
    cfg = await _load_loyalty_config()
    cust = await _get_customer_by_phone(phone)
    pts = float((cust or {}).get('loyalty_points') or 0)
    return {
        "phone": phone,
        "customer_id": (cust or {}).get('id'),
        "customer_name": (cust or {}).get('name', ''),
        "points": pts,
        "earn_threshold": cfg["earn_threshold"],
        "redeem_value": cfg["redeem_value"],
        "min_redemption": cfg["min_redemption"],
        "can_redeem_value": round(pts * cfg["redeem_value"], 2),
    }


@api_router.get("/sales")
async def get_sales():
    sales = await db.find_all("sales")
    # newest first
    sales.sort(key=lambda s: s.get('created_at', ''), reverse=True)
    return sales


@api_router.post("/sales")
async def create_sale(sale: Dict[str, Any]):
    sale.setdefault('id', str(uuid.uuid4()))
    sale.setdefault('created_at', datetime.now(timezone.utc).isoformat())
    sale.setdefault('date', datetime.now(timezone.utc).strftime('%Y-%m-%d'))
    sale.setdefault('payment_mode', 'Cash')
    sale.setdefault('customer_phone', '')
    sale.setdefault('customer_name', '')
    sale.setdefault('items', [])
    sale.setdefault('subtotal', 0)
    sale.setdefault('discount', 0)
    sale.setdefault('total', 0)
    sale.setdefault('points_redeemed', 0)

    # ----- EXCHANGE PRE-PROCESS -----------------------------------------
    # When the bill is created from the EXCHANGE flow (Sale Return tab),
    # the payload carries `exchange_returned_barcodes` — a list of barcodes
    # the customer is handing back. We mark each as "exchanged" (NOT
    # "returned"), restock the barcode, and DO NOT create any sale_returns
    # record. This way:
    #   • Sale Return value (financial report) is untouched.
    #   • The original sale stays at its original total.
    #   • Stock report decreases SOLD qty for the returned SKU and adds the
    #     new given-item to SOLD (handled in stock_ledger).
    #   • Revenue picks up only the cash *difference* via this new sale's
    #     total (positive = cashier collected extra, negative = refunded).
    ex_codes_in = sale.get('exchange_returned_barcodes') or []
    exchange_lines: List[Dict[str, Any]] = []
    if ex_codes_in:
        existing_sales = await db.find_all("sales")
        existing_sales.sort(key=lambda s: s.get('created_at', ''), reverse=True)
        for entry in ex_codes_in:
            bc = (entry.get('barcode') if isinstance(entry, dict) else str(entry)).strip()
            reason = (entry.get('reason') if isinstance(entry, dict) else '') or 'exchange'
            if not bc:
                continue
            target_sale = None
            target_item = None
            for s in existing_sales:
                for it in s.get('items', []) or []:
                    if it.get('barcode') == bc and not it.get('returned') and not it.get('exchanged'):
                        target_sale = s
                        target_item = it
                        break
                if target_sale:
                    break
            if not target_sale:
                continue
            for it in target_sale.get('items', []) or []:
                if it.get('barcode') == bc and not it.get('returned') and not it.get('exchanged'):
                    it['exchanged'] = True
                    it['exchanged_at'] = datetime.now(timezone.utc).isoformat()
                    it['exchange_reason'] = reason
                    break
            await db.update_one("sales", {"id": target_sale.get('id')}, target_sale)
            await _mark_purchase_barcodes_status([bc], status="in_stock")
            exchange_lines.append({
                "barcode": bc,
                "original_bill_no": target_sale.get('bill_no', ''),
                "original_sale_id": target_sale.get('id', ''),
                "item": target_item.get('item') or target_item.get('name', ''),
                "brand": target_item.get('brand', ''),
                "size": str(target_item.get('size', '') or ''),
                "sell_price": float(target_item.get('sell_price') or target_item.get('selling_price') or 0),
                "mrp": float(target_item.get('mrp') or target_item.get('selling_price') or 0),
                "reason": reason,
            })
        # Persist a snapshot for the exchange slip + audit.
        sale['is_exchange'] = True
        sale['exchange_returned_lines'] = exchange_lines

    # Ensure every line item carries a salesperson_number (default "ABC")
    for it in (sale.get('items') or []):
        sp = (it.get('salesperson_number') or '').strip()
        it['salesperson_number'] = sp if sp else 'ABC'

    # ----- Loyalty crediting + redemption (skipped when no customer phone) -----
    cfg = await _load_loyalty_config()
    earn_threshold = max(1.0, float(cfg.get('earn_threshold') or 100.0))
    final_amount = float(sale.get('total') or 0)
    points_earned = int(final_amount // earn_threshold) if final_amount > 0 else 0
    points_redeemed = int(float(sale.get('points_redeemed') or 0))

    sale['points_earned'] = points_earned
    sale['points_redeemed'] = points_redeemed
    # Persist the rupee-value of the redemption so printed bills + Sales
    # History "View" modal can render the RED PTS / F.TOTAL rows without
    # re-reading the loyalty config.
    redeem_value_cfg = float(cfg.get('redeem_value') or 1.0)
    incoming_redeem_value = float(sale.get('redeem_value') or 0)
    sale['redeem_value'] = incoming_redeem_value if incoming_redeem_value > 0 else redeem_value_cfg
    incoming_redeem_rupees = float(sale.get('redeem_rupees') or 0)
    if incoming_redeem_rupees <= 0 and points_redeemed > 0:
        incoming_redeem_rupees = round(points_redeemed * sale['redeem_value'], 2)
    sale['redeem_rupees'] = round(incoming_redeem_rupees, 2)

    phone = (sale.get('customer_phone') or '').strip()
    cust_name = (sale.get('customer_name') or '').strip()
    cust = None
    if phone:
        cust = await _get_customer_by_phone(phone)
    if cust is None and cust_name:
        # Fallback for walk-in bills saved without a phone — credit the
        # named customer if we can find a unique match. Mirrors the
        # phone-OR-name rule the Purchase History modal uses.
        all_custs = await db.find_all("customers")
        target = cust_name.lower()
        matches = [c for c in all_custs if (c.get('name') or '').strip().lower() == target]
        if len(matches) == 1:
            cust = matches[0]
            # Stamp the resolved phone onto the sale so future lookups stay fast.
            if not phone and (cust.get('phone') or '').strip():
                phone = (cust.get('phone') or '').strip()
                sale['customer_phone'] = phone
    if phone or cust:
        if cust:
            current_balance = float(cust.get('loyalty_points') or 0)
            # Can't redeem more than balance.
            points_redeemed = min(points_redeemed, int(current_balance))
            new_balance = max(0.0, current_balance - points_redeemed + points_earned)
            cust['loyalty_points'] = new_balance
            await db.update_one("customers", {"id": cust.get('id')}, cust)
            sale['points_redeemed'] = points_redeemed
            sale['points_balance_after'] = new_balance
        else:
            # No customer record yet — auto-create a stub so future loyalty bills can credit.
            stub = {
                "id": str(uuid.uuid4()),
                "phone": phone,
                "name": sale.get('customer_name') or '',
                "loyalty_points": float(points_earned),
                "created_at": datetime.now(timezone.utc).isoformat(),
            }
            await db.insert_one("customers", stub)
            sale['points_redeemed'] = 0
            sale['points_balance_after'] = float(points_earned)
    else:
        sale['points_balance_after'] = 0.0

    # Allocate bill_no + persist atomically so concurrent saves don't collide.
    async with _BILL_NO_LOCK:
        if not sale.get('bill_no'):
            sale['bill_no'] = await _next_bill_no()
        # Expand by qty: a line item with qty=N for one barcode must flip N
        # pieces of that barcode to 'sold' (multiple pieces share a code).
        barcodes: List[str] = []
        for it in (sale.get('items') or []):
            code = it.get('barcode')
            if code:
                q = int(float(it.get('qty') or 1))
                barcodes.extend([code] * max(1, q))
        await _mark_purchase_barcodes_status(barcodes, status="sold")
        await db.insert_one("sales", sale)
    return sale


@api_router.delete("/sales/{sale_id}")
async def delete_sale(sale_id: str):
    s = await db.find_one("sales", {"id": sale_id})
    if s:
        barcodes: List[str] = []
        for it in (s.get('items') or []):
            code = it.get('barcode')
            if code:
                q = int(float(it.get('qty') or 1))
                barcodes.extend([code] * max(1, q))
        await _mark_purchase_barcodes_status(barcodes, status="in_stock")
        await db.delete_one("sales", {"id": sale_id})
    return {"success": True}


# ==================== CUSTOMERS ====================

@api_router.get("/customers")
async def get_customers():
    customers = await db.find_all("customers")
    customers.sort(key=lambda c: (c.get('name') or '').lower())
    return customers


def _gen_customer_code(existing: List[dict]) -> str:
    nums = []
    for c in existing:
        code = str(c.get('code', '') or '')
        if code.startswith('MJCST'):
            try:
                nums.append(int(code[5:]))
            except Exception:
                pass
    nxt = (max(nums) + 1) if nums else 1
    return f"MJCST{nxt:05d}"


@api_router.post("/customers")
async def create_customer(customer: Dict[str, Any]):
    phone = (customer.get('phone') or '').strip()
    if not phone:
        return {"success": False, "message": "Phone required"}
    # Upsert by phone — MERGE into the existing doc (incoming wins on overlap)
    # so accumulated fields survive when the "Add Customer" form is used on
    # a phone that already has an auto-stub from prior bills. Critically,
    # `loyalty_points` is NEVER reduced through this endpoint: the
    # "Add Customer" form doesn't surface that field and submits 0 by
    # default, which used to wipe the accrued balance. Manual corrections
    # to loyalty go through PUT /customers/{id} (the "Modify Customer"
    # path) where the field is visible.
    existing_all = await db.find_all("customers")
    existing = next((c for c in existing_all if (c.get('phone') or '').strip() == phone), None)
    if existing:
        merged: Dict[str, Any] = {**existing, **customer}
        merged['id'] = existing.get('id')
        merged['code'] = existing.get('code') or _gen_customer_code(existing_all)
        merged.setdefault('created_at', existing.get('created_at') or datetime.now(timezone.utc).isoformat())
        merged['updated_at'] = datetime.now(timezone.utc).isoformat()
        # Preserve the existing accrued balance unless the payload explicitly
        # carries a higher value (manual top-up). Never let POST drop it.
        existing_pts = float(existing.get('loyalty_points') or 0)
        incoming_pts = customer.get('loyalty_points')
        try:
            incoming_pts_num = float(incoming_pts) if incoming_pts not in (None, '', False) else None
        except (TypeError, ValueError):
            incoming_pts_num = None
        if incoming_pts_num is None or incoming_pts_num < existing_pts:
            merged['loyalty_points'] = existing_pts
        else:
            merged['loyalty_points'] = incoming_pts_num
        await db.update_one("customers", {"id": existing.get('id')}, merged)
        return merged
    customer.setdefault('id', str(uuid.uuid4()))
    customer.setdefault('code', _gen_customer_code(existing_all))
    customer.setdefault('created_at', datetime.now(timezone.utc).isoformat())
    customer['updated_at'] = datetime.now(timezone.utc).isoformat()
    await db.insert_one("customers", customer)
    return customer


@api_router.put("/customers/{customer_id}")
async def update_customer(customer_id: str, customer: Dict[str, Any]):
    customer['id'] = customer_id
    customer['updated_at'] = datetime.now(timezone.utc).isoformat()
    await db.update_one("customers", {"id": customer_id}, customer)
    return customer


@api_router.delete("/customers/{customer_id}")
async def delete_customer(customer_id: str):
    await db.delete_one("customers", {"id": customer_id})
    return {"success": True}


@api_router.get("/customers/lookup/{phone}")
async def lookup_customer(phone: str):
    phone = phone.strip()
    customers = await db.find_all("customers")
    found = next((c for c in customers if (c.get('phone') or '').strip() == phone), None)
    return found or {}


# ==================== CUSTOMER GROUPS ====================
# Saved named lists of customer phones used by the WhatsApp bulk-send flow.
# WhatsApp's wa.me URL scheme cannot create a real chat group, so the app
# stores its own lightweight groups here. The frontend opens one wa.me tab
# per phone to fan-out a message.

@api_router.get("/customer-groups")
async def get_customer_groups():
    groups = await db.find_all("customer_groups")
    groups.sort(key=lambda g: (g.get('name') or '').lower())
    return groups


@api_router.post("/customer-groups")
async def create_customer_group(group: Dict[str, Any]):
    name = (group.get('name') or '').strip()
    if not name:
        return {"success": False, "message": "Group name required"}
    group.setdefault('id', str(uuid.uuid4()))
    group.setdefault('created_at', datetime.now(timezone.utc).isoformat())
    group['updated_at'] = datetime.now(timezone.utc).isoformat()
    # `phones` is a unique-preserving list of customer phone numbers.
    phones = [str(p).strip() for p in (group.get('phones') or []) if str(p).strip()]
    seen = set()
    group['phones'] = [p for p in phones if not (p in seen or seen.add(p))]
    await db.insert_one("customer_groups", group)
    return group


@api_router.put("/customer-groups/{group_id}")
async def update_customer_group(group_id: str, group: Dict[str, Any]):
    group['id'] = group_id
    group['updated_at'] = datetime.now(timezone.utc).isoformat()
    phones = [str(p).strip() for p in (group.get('phones') or []) if str(p).strip()]
    seen = set()
    group['phones'] = [p for p in phones if not (p in seen or seen.add(p))]
    await db.update_one("customer_groups", {"id": group_id}, group)
    return group


@api_router.delete("/customer-groups/{group_id}")
async def delete_customer_group(group_id: str):
    await db.delete_one("customer_groups", {"id": group_id})
    return {"success": True}


# ==================== SALE RETURNS (Customer Returns) ====================

@api_router.get("/sale-returns")
async def get_sale_returns():
    rows = await db.find_all("sale_returns")
    rows.sort(key=lambda s: s.get('created_at', ''), reverse=True)
    return rows


@api_router.post("/sale-returns")
async def create_sale_return(payload: Dict[str, Any]):
    """Process one unit return for a scanned/typed barcode.
    Finds the most recent sale containing this barcode whose line item is not
    already marked returned, flags that line item as returned, restocks the
    barcode (marks it back to in_stock — counted as inward in the ledger),
    and logs a sale_returns event row.
    Accepts optional `reason` (defective / wrong_size / customer_choice / other).
    """
    barcode = (payload.get('barcode') or '').strip()
    reason = (payload.get('reason') or 'other').strip().lower()
    if not barcode:
        raise HTTPException(status_code=400, detail="Barcode required")

    sales = await db.find_all("sales")
    sales.sort(key=lambda s: s.get('created_at', ''), reverse=True)

    target_sale = None
    target_item = None
    for s in sales:
        for it in s.get('items', []) or []:
            if it.get('barcode') == barcode and not it.get('returned'):
                target_sale = s
                target_item = it
                break
        if target_sale:
            break

    if not target_sale:
        raise HTTPException(status_code=404, detail="No unreturned bill found with this barcode")

    # Mark the line item as returned in the sale
    for it in target_sale.get('items', []) or []:
        if it.get('barcode') == barcode and not it.get('returned'):
            it['returned'] = True
            it['returned_at'] = datetime.now(timezone.utc).isoformat()
            it['return_reason'] = reason
            break
    await db.update_one("sales", {"id": target_sale.get('id')}, target_sale)

    # Restock barcode (inward) — revert status to in_stock so it can be sold again
    await _mark_purchase_barcodes_status([barcode], status="in_stock")

    ret = {
        "id": str(uuid.uuid4()),
        "barcode": barcode,
        "bill_no": target_sale.get('bill_no', ''),
        "sale_id": target_sale.get('id', ''),
        "customer_name": target_sale.get('customer_name', ''),
        "customer_phone": target_sale.get('customer_phone', ''),
        "item": target_item.get('item') or target_item.get('name', ''),
        "brand": target_item.get('brand', ''),
        "size": str(target_item.get('size', '') or ''),
        "sell_price": float(target_item.get('sell_price') or target_item.get('selling_price') or 0),
        # Persist the MRP at which this piece was originally received into
        # stock so the Stock Report buckets the customer return into the
        # SAME row as the original purchase — preventing a phantom new
        # stock entry at the discounted sell_price.
        "mrp": float(target_item.get('mrp') or target_item.get('selling_price') or target_item.get('sell_price') or 0),
        "salesperson_number": (target_item.get('salesperson_number') or 'ABC'),
        "reason": reason,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "date": datetime.now(timezone.utc).strftime('%Y-%m-%d'),
    }
    await db.insert_one("sale_returns", ret)
    return ret


@api_router.delete("/sale-returns/{return_id}")
async def delete_sale_return(return_id: str):
    r = await db.find_one("sale_returns", {"id": return_id})
    if r:
        sale = await db.find_one("sales", {"id": r.get('sale_id')})
        if sale:
            for it in sale.get('items', []) or []:
                if it.get('barcode') == r.get('barcode') and it.get('returned'):
                    it['returned'] = False
                    it.pop('returned_at', None)
                    break
            await db.update_one("sales", {"id": sale.get('id')}, sale)
        # Re-mark barcode as sold (reverse the restock)
        await _mark_purchase_barcodes_status([r.get('barcode')], status="sold")
        await db.delete_one("sale_returns", {"id": return_id})
    return {"success": True}


# ==================== SALESPERSON COMMISSIONS ====================

def _sale_date_str(sale: dict) -> str:
    d = (sale.get('date') or '').strip()
    if d:
        return d[:10]
    ca = (sale.get('created_at') or '')
    return ca[:10] if ca else ''


@api_router.get("/commissions")
async def commissions(
    start: Optional[str] = None,
    end: Optional[str] = None,
    salesperson: Optional[str] = None,
    default_rate: float = 0,
):
    """Return commission/pieces-sold data per salesperson over a date range.

    Query params:
      - start, end : ISO date strings YYYY-MM-DD (inclusive). Both optional.
      - salesperson: optional filter (case-insensitive exact match).

    Response shape:
      {
        "start": "...", "end": "...", "salesperson": "...",
        "totals": {"gross": int, "returned": int, "net": int, "bills": int},
        "by_salesperson": [
            {"salesperson_number": "ABC", "gross": 5, "returned": 1, "net": 4, "amount": 1234.0}
        ],
        "items": [
            {"date": "...", "bill_no": "...", "salesperson_number": "ABC",
             "barcode": "...", "item": "...", "brand": "...", "size": "...",
             "sell_price": 0.0, "returned": false}
        ]
      }
    """
    s_filter = (salesperson or '').strip().lower()

    def _in_range(d: str) -> bool:
        if not d:
            return False
        if start and d < start:
            return False
        if end and d > end:
            return False
        return True

    sales = await db.find_all("sales")
    sales.sort(key=lambda s: s.get('created_at', ''), reverse=True)

    items_out: List[Dict[str, Any]] = []
    by_sp: Dict[str, Dict[str, Any]] = {}
    bill_nos = set()

    for s in sales:
        d = _sale_date_str(s)
        if not _in_range(d):
            continue
        bill_no = s.get('bill_no', '')
        for it in (s.get('items') or []):
            sp = (it.get('salesperson_number') or 'ABC')
            if s_filter and sp.lower() != s_filter:
                continue
            returned = bool(it.get('returned'))
            price = float(it.get('sell_price') or it.get('selling_price') or 0)
            items_out.append({
                "date": d,
                "bill_no": bill_no,
                "salesperson_number": sp,
                "barcode": it.get('barcode', ''),
                "item": it.get('item') or it.get('name', ''),
                "brand": it.get('brand', ''),
                "size": str(it.get('size', '') or ''),
                "sell_price": price,
                "returned": returned,
            })
            bill_nos.add(bill_no)
            agg = by_sp.setdefault(sp, {
                "salesperson_number": sp,
                "gross": 0, "returned": 0, "net": 0, "amount": 0.0,
            })
            agg["gross"] += 1
            agg["amount"] += price if not returned else 0.0
            if returned:
                agg["returned"] += 1

    for agg in by_sp.values():
        agg["net"] = agg["gross"] - agg["returned"]

    # Build salesperson → commission_rate lookup from employees collection.
    # Match by employee_id, code, or name (case-insensitive, trimmed).
    emp_docs = await db.find_all("employees")
    rate_map: Dict[str, float] = {}
    for e in emp_docs:
        rate = float(e.get('commission_rate') or 0)
        for key in (e.get('employee_id'), e.get('code'), e.get('name')):
            if key:
                rate_map[str(key).strip().lower()] = rate

    for agg in by_sp.values():
        sp_key = str(agg["salesperson_number"]).strip().lower()
        emp_rate = rate_map.get(sp_key)
        # Default rate is used when the salesperson does not match an Employee at all,
        # OR when the matching Employee's commission_rate is 0 / unset.
        rate = float(emp_rate) if emp_rate else float(default_rate or 0)
        agg["commission_rate"] = rate
        agg["commission"] = round(agg["net"] * rate, 2)

    totals = {
        "gross": sum(a["gross"] for a in by_sp.values()),
        "returned": sum(a["returned"] for a in by_sp.values()),
        "net": sum(a["net"] for a in by_sp.values()),
        "bills": len(bill_nos),
        "commission": round(sum(a["commission"] for a in by_sp.values()), 2),
    }

    return {
        "start": start or "",
        "end": end or "",
        "salesperson": salesperson or "",
        "totals": totals,
        "by_salesperson": sorted(by_sp.values(), key=lambda x: -x["net"]),
        "items": items_out,
    }


@api_router.post("/commissions/apply-to-salary")
async def apply_commissions_to_salary(payload: Dict[str, Any] = Body(...)):
    """Recompute commissions for the given range/filter and write each matched
    salesperson's commission into their Salary record for the given year/month.

    Body:
      {
        "start": "YYYY-MM-DD", "end": "YYYY-MM-DD",
        "salesperson": "" | "ABC" | <employee_id/code/name>,
        "default_rate": 0,
        "year": 2026, "month": 2    # the salary period to update
      }

    A Salary doc is upserted per matched employee:
      - commission = computed amount
      - basic = employee.basic (only when creating a new doc)
      - calculated = (basic + commission + monday + bonus) - (leave + other + monthly_advance + carry_prev)
      - carry_next = calculated - paid
    The salesperson "ABC" (default) is skipped because it does not map to an employee.
    """
    start = payload.get("start") or None
    end = payload.get("end") or None
    salesperson = payload.get("salesperson") or None
    default_rate = float(payload.get("default_rate") or 0)
    try:
        year = int(payload.get("year"))
        month = int(payload.get("month"))
    except Exception:
        raise HTTPException(status_code=400, detail="year and month are required integers")

    # Reuse the same calculation as the GET /commissions endpoint.
    data = await commissions(start=start, end=end, salesperson=salesperson, default_rate=default_rate)

    # Build a lookup: lowercased key -> employee doc, for resolving salesperson -> emp_id.
    emp_docs = await db.find_all("employees")
    emp_by_key: Dict[str, Dict[str, Any]] = {}
    for e in emp_docs:
        for key in (e.get('employee_id'), e.get('code'), e.get('name')):
            if key:
                emp_by_key[str(key).strip().lower()] = e

    updated: List[Dict[str, Any]] = []
    skipped: List[Dict[str, Any]] = []

    for row in (data.get("by_salesperson") or []):
        sp = str(row.get("salesperson_number") or "").strip()
        commission_amt = float(row.get("commission") or 0)
        emp = emp_by_key.get(sp.lower())
        if not emp:
            skipped.append({"salesperson_number": sp, "reason": "no matching employee", "commission": commission_amt})
            continue
        emp_id = emp.get("id")

        existing = await db.find_one("salaries", {"emp_id": emp_id, "year": year, "month": month})
        if existing:
            basic = float(existing.get("basic") or 0)
            monday = float(existing.get("monday") or 0)
            bonus = float(existing.get("bonus") or 0)
            leave = float(existing.get("leave") or 0)
            other = float(existing.get("other") or 0)
            monthly_advance = float(existing.get("monthly_advance") or 0)
            carry_prev = float(existing.get("carry_prev") or 0)
            paid = float(existing.get("paid") or 0)
            calculated = (basic + commission_amt + monday + bonus) - (leave + other + monthly_advance + carry_prev)
            carry_next = calculated - paid
            await db.update_one(
                "salaries",
                {"emp_id": emp_id, "year": year, "month": month},
                {"$set": {
                    "commission": commission_amt,
                    "calculated": calculated,
                    "carry_next": carry_next,
                    "saved_at": datetime.now(timezone.utc).isoformat(),
                }},
            )
        else:
            basic = float(emp.get("basic") or 0)
            calculated = basic + commission_amt
            carry_next = calculated  # paid is 0
            new_sal = {
                "id": str(uuid.uuid4()),
                "emp_id": emp_id,
                "year": year,
                "month": month,
                "basic": basic,
                "commission": commission_amt,
                "monday": 0,
                "bonus": 0,
                "leave": 0,
                "other": 0,
                "monthly_advance": 0,
                "carry_prev": 0,
                "calculated": calculated,
                "paid": 0,
                "carry_next": carry_next,
                "note": "",
                "saved_at": datetime.now(timezone.utc).isoformat(),
            }
            await db.insert_one("salaries", new_sal)

        updated.append({
            "salesperson_number": sp,
            "emp_id": emp_id,
            "emp_name": emp.get("name", ""),
            "year": year,
            "month": month,
            "commission": commission_amt,
        })

    return {
        "year": year,
        "month": month,
        "updated": updated,
        "skipped": skipped,
        "totals": data.get("totals", {}),
    }


# ==================== STOCK LEDGER & SUMMARY ====================

def _sum_sizes_qty(item: dict) -> float:
    sizes = item.get('sizes') or {}
    if isinstance(sizes, dict) and sizes:
        try:
            return float(sum(float(v or 0) for v in sizes.values()))
        except Exception:
            pass
    try:
        return float(item.get('qty') or 0)
    except Exception:
        return 0.0


@api_router.get("/stock-ledger")
async def stock_ledger():
    """Unified stock movement ledger.
    Inward  = Purchases (PO + CO) + Customer Returns (sale_returns)
    Outward = Sales + Supplier Returns (grs, co_grs, standalone_grs, standalone_co_grs)
    """
    entries: List[Dict[str, Any]] = []

    purchases = await db.find_all("purchases")

    # Build a lookup so outward GR entries can inherit fit/colour/MRP from the
    # original purchase ref_item — this keeps the stock-summary bucketing
    # consistent (same SKU on the way in and on the way out).  We index BOTH
    # PO purchases (keyed by invoice_no) AND CO purchases (keyed by challan)
    # so CO Goods Returns also bucket against their source row instead of
    # creating a phantom outward-only row at mrp=0.
    purchase_lookup: Dict[tuple, Dict[str, Any]] = {}
    for _p in purchases:
        _sup = (_p.get('supplier') or '').strip().lower()
        _inv = (_p.get('invoice_no') or '').strip().lower()
        for _ri in (_p.get('ref_items') or []):
            _key = (_sup, _inv, (_ri.get('item') or '').strip().lower(), (_ri.get('brand') or '').strip().lower())
            purchase_lookup[_key] = _ri
    _co_purchases_for_lookup = await db.find_all("co_purchases")
    for _p in _co_purchases_for_lookup:
        _sup = (_p.get('supplier') or '').strip().lower()
        _ch = (_p.get('challan') or '').strip().lower()
        for _it in (_p.get('items') or []):
            # CO items use `name` instead of `item`; normalise so the key
            # matches what `_inherit_from_purchase` looks up.
            _key = (_sup, _ch, (_it.get('name') or '').strip().lower(), (_it.get('brand') or '').strip().lower())
            purchase_lookup[_key] = _it

    def _inherit_from_purchase(supplier: str, ref_invoice: str, item: str, brand: str, ri: dict) -> dict:
        key = ((supplier or '').strip().lower(), (ref_invoice or '').strip().lower(),
               (item or '').strip().lower(), (brand or '').strip().lower())
        src = purchase_lookup.get(key) or {}
        return {
            "fit": ri.get('fit') or src.get('fit') or '',
            "colour": ri.get('colour') or ri.get('color') or src.get('colour') or src.get('color') or '',
            "mrp": float(ri.get('selling_price') or src.get('selling_price') or 0),
        }

    for p in purchases:
        for ri in p.get('ref_items') or []:
            entries.append({
                "date": p.get('invoice_date', '') or p.get('created_at', '')[:10],
                "type": "Purchase (PO)",
                "direction": "inward",
                "ref": p.get('invoice_no', ''),
                "party": p.get('supplier', ''),
                "item": ri.get('item', ''),
                "brand": ri.get('brand', '') or '',
                "fit": ri.get('fit', '') or '',
                "colour": ri.get('colour', '') or ri.get('color', '') or '',
                "mrp": float(ri.get('selling_price') or 0),
                "qty": _sum_sizes_qty(ri),
                "id": p.get('id', ''),
            })

    co_purchases = await db.find_all("co_purchases")
    for p in co_purchases:
        for it in p.get('items') or []:
            entries.append({
                "date": p.get('date', '') or p.get('created_at', '')[:10],
                "type": "Purchase (CO)",
                "direction": "inward",
                "ref": p.get('challan', ''),
                "party": p.get('supplier', ''),
                "item": it.get('name', ''),
                "brand": it.get('brand', '') or '',
                "fit": it.get('fit', '') or '',
                "colour": it.get('colour', '') or it.get('color', '') or '',
                "mrp": float(it.get('selling_price') or 0),
                "qty": _sum_sizes_qty(it),
                "id": p.get('id', ''),
            })

    # Build a barcode → source-MRP lookup so Customer Returns fold back into
    # the same stock bucket as the original Purchase row. Without this, a
    # return is logged at the (already-discounted) sell_price and creates a
    # phantom "new" stock row in the summary.
    barcode_source: Dict[str, Dict[str, Any]] = {}
    for _p in purchases:
        for _ri in (_p.get('ref_items') or []):
            _src_mrp = float(_ri.get('selling_price') or 0)
            for _bc in (_ri.get('barcodes') or []):
                _code = _bc.get('code')
                if _code:
                    barcode_source[_code] = {
                        "mrp": _src_mrp,
                        "item": _ri.get('item') or '',
                        "fit": _ri.get('fit') or '',
                        "colour": _ri.get('colour') or _ri.get('color') or '',
                        "brand": _ri.get('brand') or '',
                    }
    for _p in (await db.find_all("co_purchases")):
        for _it in (_p.get('items') or []):
            _src_mrp = float(_it.get('selling_price') or 0)
            for _bc in (_it.get('barcodes') or []):
                _code = _bc.get('code')
                if _code:
                    barcode_source[_code] = {
                        "mrp": _src_mrp,
                        "item": _it.get('name') or '',
                        "fit": _it.get('fit') or '',
                        "colour": _it.get('colour') or _it.get('color') or '',
                        "brand": _it.get('brand') or '',
                    }

    sale_returns = await db.find_all("sale_returns")
    # Build a set of (sale_id, barcode) pairs for fast "is this line returned?"
    # lookup when iterating the sales ledger below. Customer returns no longer
    # produce their own inward ledger row — instead the originating sale-line
    # is skipped, which DECREASES the SOLD qty by one (the item is back in
    # stock with no net change to the inward count).
    returned_lines = {(r.get('sale_id') or '', r.get('barcode') or '')
                      for r in sale_returns if r.get('barcode')}

    sales = await db.find_all("sales")
    for s in sales:
        for it in s.get('items') or []:
            # Skip pieces that were later returned by the customer OR pieces
            # that were swapped via the EXCHANGE flow — neither should count
            # as SOLD any more (the sale of that piece was effectively
            # reversed; the item is back in stock).
            if it.get('returned') or it.get('exchanged'):
                continue
            bc = it.get('barcode') or ''
            if bc and (s.get('id', ''), bc) in returned_lines:
                continue
            entries.append({
                "date": s.get('date', '') or s.get('created_at', '')[:10],
                "type": "Sale",
                "direction": "outward",
                "ref": s.get('bill_no', ''),
                "party": s.get('customer_name') or s.get('customer_phone', '') or '-',
                "item": it.get('item') or it.get('name', ''),
                "brand": it.get('brand', '') or '',
                "fit": it.get('fit', '') or '',
                "colour": it.get('colour', '') or it.get('color', '') or '',
                "mrp": float(it.get('mrp') or it.get('sell_price') or 0),
                "qty": 1.0,
                "id": s.get('id', ''),
            })

    # ---------------------------------------------------------------------
    # SUPPLIER-RETURN DEDUP (single source of truth)
    # ---------------------------------------------------------------------
    # A GR Entry created in the GR Entry App lives in two places once it is
    # pushed:
    #   • the SAVE step writes to `standalone_grs` / `standalone_co_grs` and
    #     marks each scanned barcode as 'returned' — this is what reduces
    #     stock.
    #   • the PUSH step copies the row into `grs` / `co_grs` (with the same
    #     `pushed_to_id`) so it shows up in the Purchase app's ledger.
    # If we counted both, the supplier return would deduct twice (once at
    # save, once at push).  To guarantee deduction happens exactly ONCE — at
    # save — we:
    #   • ALWAYS count the standalone row (whether pushed or not).
    #   • SKIP the canonical `grs` / `co_grs` mirror that was created via push
    #     (identified by id == standalone.pushed_to_id).
    # Direct legacy entries in `grs` / `co_grs` that have no standalone
    # parent (older flow / Purchase app's own GR feature) are still counted.
    standalone_grs_rows = await db.find_all("standalone_grs")
    standalone_co_grs_rows = await db.find_all("standalone_co_grs")
    pushed_grs_ids = {s.get('pushed_to_id') for s in standalone_grs_rows if s.get('pushed_to_id')}
    pushed_co_grs_ids = {s.get('pushed_to_id') for s in standalone_co_grs_rows if s.get('pushed_to_id')}

    for g in await db.find_all("grs"):
        if g.get('id') in pushed_grs_ids:
            continue  # mirror of a standalone GR — already counted via SAVE
        for ri in g.get('ref_items') or []:
            inh = _inherit_from_purchase(g.get('supplier', ''), g.get('ref_invoice') or g.get('invoice_no', ''), ri.get('item', ''), ri.get('brand', ''), ri)
            entries.append({
                "date": g.get('invoice_date', '') or g.get('created_at', '')[:10],
                "type": "Supplier Return (GR)",
                "direction": "outward",
                "ref": g.get('invoice_no', ''),
                "party": g.get('supplier', ''),
                "item": ri.get('item', ''),
                "brand": ri.get('brand', '') or '',
                "fit": inh["fit"],
                "colour": inh["colour"],
                "mrp": inh["mrp"],
                "qty": _sum_sizes_qty(ri),
                "id": g.get('id', ''),
            })

    for g in await db.find_all("co_grs"):
        if g.get('id') in pushed_co_grs_ids:
            continue  # mirror of a standalone CO GR — already counted via SAVE
        for it in g.get('items') or []:
            # CO GRs store the source CO purchase challan under `ref_challan`
            # (or legacy `note`). `g.get('challan')` is the GR's own number,
            # which would never match a CO purchase — using it would skip
            # inheritance and create a phantom outward-only stock row.
            _ref = g.get('ref_challan') or g.get('note') or g.get('ref_invoice') or g.get('challan', '')
            inh = _inherit_from_purchase(g.get('supplier', ''), _ref, it.get('name', ''), it.get('brand', ''), it)
            entries.append({
                "date": g.get('date', '') or g.get('created_at', '')[:10],
                "type": "Supplier Return (CO-GR)",
                "direction": "outward",
                "ref": g.get('challan', ''),
                "party": g.get('supplier', ''),
                "item": it.get('name', ''),
                "brand": it.get('brand', '') or '',
                "fit": inh["fit"],
                "colour": inh["colour"],
                "mrp": inh["mrp"],
                "qty": _sum_sizes_qty(it),
                "id": g.get('id', ''),
            })

    for g in standalone_grs_rows:
        # Count standalone GRs regardless of pushed status — the SAVE is the
        # single source of truth for stock impact. Their `grs` mirror (if
        # any) is skipped above.
        for ri in g.get('ref_items') or []:
            inh = _inherit_from_purchase(g.get('supplier', ''), g.get('ref_invoice') or g.get('invoice_no', ''), ri.get('item', ''), ri.get('brand', ''), ri)
            entries.append({
                "date": g.get('invoice_date', '') or g.get('created_at', '')[:10],
                "type": "Supplier Return",
                "direction": "outward",
                "ref": g.get('invoice_no', ''),
                "party": g.get('supplier', ''),
                "item": ri.get('item', ''),
                "brand": ri.get('brand', '') or '',
                "fit": inh["fit"],
                "colour": inh["colour"],
                "mrp": inh["mrp"],
                "qty": _sum_sizes_qty(ri),
                "id": g.get('id', ''),
            })

    for g in standalone_co_grs_rows:
        for it in g.get('items') or []:
            _ref = g.get('ref_challan') or g.get('note') or g.get('ref_invoice') or g.get('challan', '')
            inh = _inherit_from_purchase(g.get('supplier', ''), _ref, it.get('name', ''), it.get('brand', ''), it)
            entries.append({
                "date": g.get('date', '') or g.get('created_at', '')[:10],
                "type": "Supplier Return",
                "direction": "outward",
                "ref": g.get('challan', ''),
                "party": g.get('supplier', ''),
                "item": it.get('name', ''),
                "brand": it.get('brand', '') or '',
                "fit": inh["fit"],
                "colour": inh["colour"],
                "mrp": inh["mrp"],
                "qty": _sum_sizes_qty(it),
                "id": g.get('id', ''),
            })

    entries.sort(key=lambda e: e.get('date', ''), reverse=True)
    return entries


@api_router.get("/stock-summary")
async def stock_summary(date_from: str = "", date_to: str = ""):
    """Returns one row per purchase/co-purchase BATCH.

    A "batch" is a single ref_item line entered during a Purchase or
    Co-Purchase. The bucket key includes every input field — party + item +
    brand + fit + colour + MRP + purchase_price + purchase_discount — so
    changing ANY of those creates a new summary row. Identical lines (every
    field exactly equal) are merged.

    Per-piece movement (sold / supplier-returned / customer-returned /
    in-stock) is computed directly from the barcode `status` flags that the
    rest of the app already maintains on each ref_item — no dependence on
    the legacy stock-ledger for sale attribution.
    """
    def _norm(s: Any) -> str:
        return (str(s or '')).strip().lower()

    def _bkey(party: str, item: str, brand: str, fit: str, colour: str,
              mrp: float, pp: float, pd: float) -> str:
        return (
            f"{_norm(party)}|{_norm(item)}|{_norm(brand)}|{_norm(fit)}|"
            f"{_norm(colour)}|{float(mrp or 0)}|{float(pp or 0)}|{float(pd or 0)}"
        )

    buckets: Dict[str, Dict[str, Any]] = {}

    def _ensure(key: str, **fields) -> Dict[str, Any]:
        b = buckets.get(key)
        if b is None:
            b = {
                "party": fields.get('party') or '',
                "item": fields.get('item') or '',
                "brand": fields.get('brand') or '',
                "fit": fields.get('fit') or '',
                "colour": fields.get('colour') or '',
                "mrp": float(fields.get('mrp') or 0),
                "purchase_price": float(fields.get('purchase_price') or 0),
                "purchase_discount": float(fields.get('purchase_discount') or 0),
                "net_purchase_price": round(float(fields.get('purchase_price') or 0)
                                            * (1.0 - float(fields.get('purchase_discount') or 0) / 100.0), 2),
                "inward": 0.0,
                "sold": 0.0,
                "returned": 0.0,
                "customer_returned": 0.0,
                "on_hand": 0.0,
                "barcodes": [],
                # sizes_breakdown: { size_label: { qty, in_stock, sold, returned, customer_returned } }
                "sizes_breakdown": {},
            }
            buckets[key] = b
        return b

    def _bump_size(b: Dict[str, Any], size: str, field: str, by: float = 1):
        size = str(size or '').strip()
        if not size:
            return
        sb = b['sizes_breakdown'].setdefault(size, {
            "qty": 0.0, "in_stock": 0.0, "sold": 0.0, "returned": 0.0, "customer_returned": 0.0,
        })
        sb[field] = sb.get(field, 0.0) + by

    def _ingest_ref_item(party: str, ri: Dict[str, Any], item_field: str):
        item = ri.get(item_field) or ri.get('item') or ri.get('name') or ''
        if ri.get('dp') and item:
            item = f"DP/{item}"
        brand = ri.get('brand') or ''
        fit = ri.get('fit') or ''
        colour = ri.get('colour') or ri.get('color') or ''
        mrp = float(ri.get('selling_price') or 0)
        pp = float(ri.get('purchase_price') or 0)
        pd = float(ri.get('purchase_discount') or 0)
        key = _bkey(party, item, brand, fit, colour, mrp, pp, pd)
        b = _ensure(key, party=party, item=item, brand=brand, fit=fit,
                    colour=colour, mrp=mrp,
                    purchase_price=pp, purchase_discount=pd)

        # Track every size (even zero-qty) so the size filter can match
        # whatever was originally entered.
        for sz_label, q in (ri.get('sizes') or {}).items():
            sz_label = str(sz_label or '').strip()
            if sz_label:
                b['sizes_breakdown'].setdefault(sz_label, {
                    "qty": 0.0, "in_stock": 0.0, "sold": 0.0, "returned": 0.0, "customer_returned": 0.0,
                })
                b['sizes_breakdown'][sz_label]['qty'] += float(q or 0)
                b['sizes_breakdown'][sz_label]['in_stock'] += float(q or 0)

        ri_inward = float(_sum_sizes_qty(ri))
        b['inward'] += ri_inward

        # Walk barcodes to derive per-piece movement.
        for bc in (ri.get('barcodes') or []):
            code = (bc.get('code') or '').strip()
            if code and code not in b['barcodes']:
                b['barcodes'].append(code)
            raw = (bc.get('status') or 'in_stock').strip().lower()
            sz = str(bc.get('size') or '').strip()
            if raw in ('sold', 'sale'):
                b['sold'] += 1
                _bump_size(b, sz, 'sold', 1)
                _bump_size(b, sz, 'in_stock', -1)
            elif raw in ('returned', 'supplier_returned', 'returned_to_supplier'):
                b['returned'] += 1
                _bump_size(b, sz, 'returned', 1)
                _bump_size(b, sz, 'in_stock', -1)
            elif raw in ('customer_returned', 'cust_returned'):
                b['customer_returned'] += 1
                _bump_size(b, sz, 'customer_returned', 1)
                # customer returns add back to in_stock - already counted in qty.

    # Optional period: only stock entered between these dates.
    def _in_period(p: Dict[str, Any], date_key: str) -> bool:
        day = str(p.get(date_key) or p.get('created_at') or '')[:10]
        return (not date_from or day >= date_from) and (not date_to or day <= date_to)

    for p in await db.find_all("purchases"):
        if not _in_period(p, 'invoice_date'):
            continue
        supplier = p.get('supplier') or ''
        for ri in (p.get('ref_items') or []):
            _ingest_ref_item(supplier, ri, 'item')

    for p in await db.find_all("co_purchases"):
        if not _in_period(p, 'date'):
            continue
        supplier = p.get('supplier') or ''
        for ri in (p.get('items') or []):
            _ingest_ref_item(supplier, ri, 'name')

    rows: List[Dict[str, Any]] = []
    for b in buckets.values():
        b['on_hand'] = b['inward'] - b['sold'] - b['returned']
        # round size totals
        for sz, sb in b['sizes_breakdown'].items():
            for k_ in list(sb.keys()):
                sb[k_] = round(sb[k_], 2)
        rows.append(b)
    rows.sort(key=lambda r: (
        (r.get('item') or '').lower(),
        (r.get('brand') or '').lower(),
        (r.get('party') or '').lower(),
        float(r.get('purchase_price') or 0),
    ))
    totals = {
        "inward": sum(r['inward'] for r in rows),
        "outward": sum(r['sold'] + r['returned'] for r in rows),
        "sold": sum(r['sold'] for r in rows),
        "returned": sum(r['returned'] for r in rows),
        "on_hand": sum(r['on_hand'] for r in rows),
        "mrp_value": sum(r['on_hand'] * float(r.get('mrp') or 0) for r in rows),
        "purchase_value": sum(r['on_hand'] * float(r.get('net_purchase_price') or 0) for r in rows),
    }
    return {"rows": rows, "totals": totals}


@api_router.get("/stock-summary/sku-detail")
async def stock_sku_detail(item: str = "", brand: str = "", fit: str = "",
                           colour: str = "", mrp: float = 0):
    """Per-piece detail view for a single SKU bucket. Each barcode entry on a
    purchase ref_item represents one physical piece (multiple pieces of the
    same SKU share the same `code`) with its own per-piece `status`
    ('in_stock' | 'sold' | 'returned'). We also cross-reference sales and
    sale_returns by barcode to enrich the rows with the bill / customer / date
    of the most recent movement.
    """
    def _norm(s: Any) -> str:
        return (str(s or '')).strip().lower()

    want_dp = item.startswith("DP/")
    item = item[3:] if want_dp else item
    want = (_norm(item), _norm(brand), _norm(fit), _norm(colour), float(mrp or 0))

    pieces: List[Dict[str, Any]] = []

    # Cross-reference indexes for enriching sold/returned pieces
    sale_index: Dict[str, Dict[str, Any]] = {}
    for s in await db.find_all("sales"):
        for it in (s.get('items') or []):
            code = (it.get('barcode') or '').strip()
            if code:
                # latest wins
                sale_index[code] = {
                    "sale_bill": s.get('bill_no', ''),
                    "sale_date": s.get('date', '') or (s.get('created_at') or '')[:10],
                    "customer": s.get('customer_name') or s.get('customer_phone') or '',
                }

    return_index: Dict[str, Dict[str, Any]] = {}
    for r in await db.find_all("sale_returns"):
        code = (r.get('barcode') or '').strip()
        if code:
            return_index[code] = {
                "return_bill": r.get('bill_no', ''),
                "return_date": r.get('date', '') or (r.get('created_at') or '')[:10],
                "customer": r.get('customer_name') or r.get('customer_phone') or '',
            }

    def _push_piece(bc: dict, source: str, ref: str, party: str, date: str):
        code = (bc.get('code') or '').strip()
        if not code:
            return
        raw_status = (bc.get('status') or 'in_stock').strip().lower()
        # Normalise common variants
        if raw_status in ('sold', 'sale'):
            status = 'sold'
        elif raw_status in ('returned', 'supplier_returned', 'returned_to_supplier'):
            status = 'returned'
        elif raw_status in ('customer_returned', 'cust_returned'):
            status = 'customer_returned'
        else:
            status = 'in_stock'

        row = {
            "code": code,
            "size": bc.get('size') or '',
            "status": status,
            "source": source,
            "ref": ref,
            "party": party,
            "date": date,
            "sale_bill": "",
            "sale_date": "",
            "customer": "",
        }
        if status == 'sold':
            row.update(sale_index.get(code, {}))
        elif status == 'customer_returned':
            row.update({k: v for k, v in (sale_index.get(code) or {}).items()})
        pieces.append(row)

    for p in await db.find_all("purchases"):
        for ri in (p.get('ref_items') or []):
            key = (_norm(ri.get('item')), _norm(ri.get('brand')),
                   _norm(ri.get('fit')), _norm(ri.get('colour') or ri.get('color')),
                   float(ri.get('selling_price') or 0))
            if key != want or bool(ri.get('dp')) != want_dp:
                continue
            ref = p.get('invoice_no', '')
            party = p.get('supplier', '')
            date = p.get('invoice_date', '') or (p.get('created_at') or '')[:10]
            for bc in (ri.get('barcodes') or []):
                _push_piece(bc, "Purchase (PO)", ref, party, date)

    for p in await db.find_all("co_purchases"):
        for it in (p.get('items') or []):
            key = (_norm(it.get('name')), _norm(it.get('brand')),
                   _norm(it.get('fit')), _norm(it.get('colour') or it.get('color')),
                   float(it.get('selling_price') or 0))
            if key != want or bool(it.get('dp')) != want_dp:
                continue
            ref = p.get('challan', '')
            party = p.get('supplier', '')
            date = p.get('date', '') or (p.get('created_at') or '')[:10]
            for bc in (it.get('barcodes') or []):
                _push_piece(bc, "Purchase (CO)", ref, party, date)

    counts = {
        "total": len(pieces),
        "in_stock": sum(1 for r in pieces if r['status'] == 'in_stock'),
        "sold": sum(1 for r in pieces if r['status'] == 'sold'),
        "returned": sum(1 for r in pieces if r['status'] == 'returned'),
        "customer_returned": sum(1 for r in pieces if r['status'] == 'customer_returned'),
    }

    # Supplier-return aggregate. Mirrors the dedup used by stock-ledger /
    # stock-summary: the standalone GR row is the single source of truth for
    # stock impact, so we always count it and skip its push-mirror in
    # `grs` / `co_grs`.
    supplier_returned_qty = 0.0
    _std_grs_rows = await db.find_all("standalone_grs")
    _std_co_grs_rows = await db.find_all("standalone_co_grs")
    _pushed_grs_ids = {s.get('pushed_to_id') for s in _std_grs_rows if s.get('pushed_to_id')}
    _pushed_co_grs_ids = {s.get('pushed_to_id') for s in _std_co_grs_rows if s.get('pushed_to_id')}
    for g_coll in ("grs", "co_grs", "standalone_grs", "standalone_co_grs"):
        rows = (_std_grs_rows if g_coll == "standalone_grs"
                else _std_co_grs_rows if g_coll == "standalone_co_grs"
                else await db.find_all(g_coll))
        for g in rows:
            if g_coll == "grs" and g.get('id') in _pushed_grs_ids:
                continue
            if g_coll == "co_grs" and g.get('id') in _pushed_co_grs_ids:
                continue
            ri_list = g.get('ref_items') or g.get('items') or []
            for ri in ri_list:
                name = ri.get('item') or ri.get('name') or ''
                key = (_norm(name), _norm(ri.get('brand')),
                       _norm(ri.get('fit')), _norm(ri.get('colour') or ri.get('color')),
                       float(ri.get('selling_price') or 0))
                if key == want:
                    supplier_returned_qty += float(_sum_sizes_qty(ri))

    status_order = {'in_stock': 0, 'customer_returned': 1, 'sold': 2, 'returned': 3}
    pieces.sort(key=lambda r: (status_order.get(r['status'], 4), r['code'], r['size']))
    return {
        "item": item, "brand": brand, "fit": fit, "colour": colour, "mrp": mrp,
        "barcodes": pieces,
        "counts": counts,
        "supplier_returned": supplier_returned_qty,
    }


# ==================== DATA EXPORT / IMPORT / CLEAR ====================

ALL_COLLECTIONS = [
    'suppliers', 'co_suppliers', 'carry_stock', 'items', 'purchases', 'grs', 'payments', 'roundoffs',
    'co_purchases', 'co_grs', 'daily_entries', 'expense_categories',
    'creditors', 'stock_info', 'employees', 'attendance', 'advances', 'salaries',
    'standalone_grs', 'standalone_co_grs',
    'sales', 'customers', 'sale_returns',
    # Include the `settings` collection so the JSON backup carries passwords,
    # bill / barcode / branding / whatsapp layouts and the Fit/Brand/Colour
    # masters — otherwise a fresh install on another computer would boot with
    # factory defaults even after importing the backup.
    'settings',
]

@api_router.get("/export-all")
async def export_all_data():
    data: Dict[str, Any] = {}
    for c in ALL_COLLECTIONS:
        data[c] = await db.find_all(c)
    data['exported_at'] = datetime.now(timezone.utc).isoformat()
    return data

@api_router.post("/import-all")
async def import_all_data(data: Dict[str, Any]):
    try:
        for c in ALL_COLLECTIONS:
            await db.delete_many(c)
        for c in ALL_COLLECTIONS:
            items = data.get(c) or []
            for item in items:
                if not item or not any(v is not None and v != "" for v in (item.values() if isinstance(item, dict) else [])):
                    continue
                try:
                    await db.insert_one(c, item)
                except Exception as ie:
                    logger.warning(f"Skipped row in {c}: {ie}")
        await _split_co_suppliers()  # older backups have one shared list
        return {"success": True, "message": "Data imported successfully"}
    except Exception as e:
        logger.error(f"Import error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@api_router.post("/clear-all")
async def clear_all_data():
    for c in ALL_COLLECTIONS:
        await db.delete_many(c)
    return {"success": True, "message": "All data cleared"}


# ==================== HEALTH ====================

@api_router.get("/")
async def root():
    return {"message": "Retail Solutions API is running", "database": "MongoDB"}

@api_router.get("/health")
async def health_check():
    return {"status": "healthy", "timestamp": datetime.now(timezone.utc).isoformat(), "database": "MongoDB"}


# ==================== WHATSAPP SETTINGS ====================
# Stored as a single document in the `settings` collection keyed by key='whatsapp'.
# Uploaded images live under /app/backend/uploads/whatsapp/ and are served via /api/uploads/...

# Uploads location can be overridden via RSOLN_UPLOADS_DIR so the desktop
# build can point it at %APPDATA%/Retail Solutions/uploads — that way the
# shopkeeper's logos/images survive across auto-updates (the installed
# app folder is wiped on each update, %APPDATA% is not).
_uploads_env = os.environ.get("RSOLN_UPLOADS_DIR")
UPLOADS_DIR = Path(_uploads_env) if _uploads_env else (ROOT_DIR / "uploads")
WA_UPLOAD_DIR = UPLOADS_DIR / "whatsapp"
WA_UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

WA_DEFAULTS = {
    "template": (
        "Hi {name},\n"
        "Thank you for shopping at *M.J. Collection*! \U0001f6cd\ufe0f\n"
        "Your bill: \u20b9{total}{bill_line}{loyalty_block}\n"
        "If you loved your visit, do tell others \u2014 and follow us on Instagram for the latest drops \U0001f49c\n\n"
        "\u2014 M.J. Collection"
    ),
    "thank_you_image": "/whatsapp/thank-you.png",
    "scan_image": "/whatsapp/scan-to-connect.png",
}

WA_ALLOWED_MIME = {"image/png", "image/jpeg", "image/jpg", "image/webp"}
WA_SLOTS = {"thank_you", "scan"}


class WASettings(BaseModel):
    template: str = WA_DEFAULTS["template"]
    thank_you_image: str = WA_DEFAULTS["thank_you_image"]
    scan_image: str = WA_DEFAULTS["scan_image"]


async def _load_wa_settings() -> Dict[str, Any]:
    doc = await db.find_one("settings", {"key": "whatsapp"})
    if not doc:
        return {**WA_DEFAULTS}
    return {
        "template": doc.get("template") or WA_DEFAULTS["template"],
        "thank_you_image": doc.get("thank_you_image") or WA_DEFAULTS["thank_you_image"],
        "scan_image": doc.get("scan_image") or WA_DEFAULTS["scan_image"],
    }


@api_router.get("/wa-settings")
async def get_wa_settings():
    return await _load_wa_settings()


@api_router.put("/wa-settings")
async def update_wa_settings(payload: WASettings):
    data = payload.model_dump()
    data["key"] = "whatsapp"
    data["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.upsert_one("settings", {"key": "whatsapp"}, data)
    return await _load_wa_settings()


@api_router.post("/wa-settings/reset")
async def reset_wa_settings():
    await db.delete_one("settings", {"key": "whatsapp"})
    return await _load_wa_settings()


@api_router.post("/wa-settings/upload")
async def upload_wa_image(slot: str = Form(...), file: UploadFile = File(...)):
    if slot not in WA_SLOTS:
        raise HTTPException(status_code=400, detail=f"slot must be one of {sorted(WA_SLOTS)}")
    content_type = (file.content_type or mimetypes.guess_type(file.filename or "")[0] or "").lower()
    if content_type not in WA_ALLOWED_MIME:
        raise HTTPException(status_code=400, detail="Only PNG, JPEG or WEBP images are allowed")
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty file")
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image too large (max 5MB)")
    ext = ".png" if content_type == "image/png" else (".webp" if content_type == "image/webp" else ".jpg")
    fname = f"{slot}-{uuid.uuid4().hex}{ext}"
    fpath = WA_UPLOAD_DIR / fname
    fpath.write_bytes(data)
    url = f"/api/uploads/whatsapp/{fname}"
    # Persist into settings
    current = await _load_wa_settings()
    field = "thank_you_image" if slot == "thank_you" else "scan_image"
    current[field] = url
    current["key"] = "whatsapp"
    current["updated_at"] = datetime.now(timezone.utc).isoformat()
    await db.upsert_one("settings", {"key": "whatsapp"}, current)
    return {"url": url, "settings": await _load_wa_settings()}


# ==================== REMINDERS ====================
# Lightweight reminder log — used by the Reminders app for GST filing,
# income-tax filing, insurance renewals, and any other date-driven task
# the shopkeeper wants to keep track of.

class Reminder(_Base):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str
    category: str = "Other"   # GST | Income Tax | Insurance | Licence | Other
    due_date: str             # ISO YYYY-MM-DD
    lead_time_days: int = 7   # surface as "Upcoming" N days before due
    recurrence: str = "none"  # none | monthly | quarterly | yearly
    notes: str = ""
    is_done: bool = False
    completed_at: Optional[str] = None
    created_at: str = Field(default_factory=lambda: datetime.now(timezone.utc).isoformat())


@api_router.get("/reminders", response_model=List[Reminder])
async def list_reminders():
    """Return every reminder, ordered by due_date ASC (caller can re-sort).
    Done reminders are still returned — the UI can choose to hide them."""
    rows = await db.find_all("reminders")
    return [Reminder(**r) for r in sorted(rows, key=lambda r: (r.get('is_done', False), r.get('due_date', '')))]


@api_router.post("/reminders", response_model=Reminder)
async def create_reminder(payload: Reminder):
    """Idempotent create — duplicates allowed (a user may genuinely want
    two separate reminders for the same date)."""
    data = payload.model_dump()
    await db.insert_one("reminders", data)
    return Reminder(**data)


@api_router.put("/reminders/{rid}", response_model=Reminder)
async def update_reminder(rid: str, payload: Reminder):
    existing = await db.find_one("reminders", {"id": rid})
    if not existing:
        raise HTTPException(status_code=404, detail="Reminder not found")
    data = payload.model_dump()
    data["id"] = rid
    # Stamp completed_at the first time `is_done` flips on.
    if data.get("is_done") and not existing.get("is_done"):
        data["completed_at"] = datetime.now(timezone.utc).isoformat()
    elif not data.get("is_done"):
        data["completed_at"] = None
    await db.update_one("reminders", {"id": rid}, {"$set": data})
    return Reminder(**data)


@api_router.post("/reminders/{rid}/complete", response_model=Reminder)
async def complete_reminder(rid: str):
    """Mark a reminder done. For recurring reminders, also roll the due
    date forward by one cycle and clear `is_done` so the next occurrence
    surfaces automatically — that way the shopkeeper never has to
    re-create the same GST quarter / annual insurance row."""
    existing = await db.find_one("reminders", {"id": rid})
    if not existing:
        raise HTTPException(status_code=404, detail="Reminder not found")

    rec = (existing.get("recurrence") or "none").lower()
    if rec in ("monthly", "quarterly", "yearly"):
        try:
            d = datetime.strptime(existing["due_date"], "%Y-%m-%d")
        except (ValueError, TypeError):
            d = datetime.now()
        months = {"monthly": 1, "quarterly": 3, "yearly": 12}[rec]
        # naive month-add that handles 31st → 28th/30th rollover
        new_month = d.month + months
        new_year = d.year + (new_month - 1) // 12
        new_month = ((new_month - 1) % 12) + 1
        # clamp day to days-in-target-month
        import calendar
        last_day = calendar.monthrange(new_year, new_month)[1]
        new_day = min(d.day, last_day)
        existing["due_date"] = f"{new_year:04d}-{new_month:02d}-{new_day:02d}"
        existing["is_done"] = False
        existing["completed_at"] = None
    else:
        existing["is_done"] = True
        existing["completed_at"] = datetime.now(timezone.utc).isoformat()
    await db.update_one("reminders", {"id": rid}, {"$set": existing})
    return Reminder(**existing)


@api_router.delete("/reminders/{rid}")
async def delete_reminder(rid: str):
    existing = await db.find_one("reminders", {"id": rid})
    if not existing:
        raise HTTPException(status_code=404, detail="Reminder not found")
    await db.delete_one("reminders", {"id": rid})
    return {"success": True}




app.include_router(api_router)

# Serve uploaded files (kept outside the /api router because StaticFiles is not a typical endpoint)
app.mount("/api/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


# Desktop app only: every request must carry the secret created at launch, so
# websites and other programs cannot use this server. Unset (web/dev) = open.
@app.middleware("http")
async def _require_app_token(request: Request, call_next):
    token = os.environ.get("RSOLN_API_TOKEN")
    if token and request.method != "OPTIONS" and not hmac.compare_digest(
            request.headers.get("x-rs-token", "").encode(), token.encode()):
        return JSONResponse({"detail": "Not allowed"}, status_code=401)
    return await call_next(request)


# ==================== DESKTOP ENTRYPOINT ====================
# When packaged with PyInstaller as `rsoln-backend.exe`, this module is
# executed as __main__. In the web/dev environment, uvicorn imports
# `server:app` directly via supervisor, so this block is skipped.
if __name__ == "__main__":
    import uvicorn
    host = os.environ.get("RSOLN_HOST", "127.0.0.1")
    port = int(os.environ.get("RSOLN_PORT", "8001"))
    logger.info(f"Starting bundled Retail Solutions backend on {host}:{port}")
    uvicorn.run(app, host=host, port=port, log_level="info", access_log=False)
