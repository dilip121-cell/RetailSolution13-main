"""Seeds two bills for the SalesHistoryTab UI smoke test:

1. A SALE with loyalty redemption (so the View modal renders
   `history-view-red-pts` + `history-view-f-total`).
2. An EXCHANGE bill (so the View modal renders
   `history-view-exchange-badge` + `history-view-returned-section`).

Prints both bill numbers so the Playwright test can target them.
"""
import os, uuid, json, requests, sys

API = os.environ.get("API") or "http://localhost:8001/api"

def post(p, j):
    return requests.post(f"{API}{p}", json=j, timeout=15)

def put(p, j):
    return requests.put(f"{API}{p}", json=j, timeout=15)

# ---------- 1) Loyalty redemption sale -------------------------------------
put("/loyalty-config", {"redeem_value": 2.0, "earn_threshold": 100.0,
                        "min_redemption": 0})
phone = f"99{uuid.uuid4().hex[:8]}"
post("/customers", {"phone": phone, "name": "TEST_UI_RED",
                    "loyalty_points": 50})
sale1 = {
    "customer_phone": phone, "customer_name": "TEST_UI_RED",
    "total": 480, "subtotal": 500, "discount": 0,
    "points_redeemed": 5, "redeem_rupees": 10.0, "redeem_value": 2.0,
    "items": [{"barcode": "TEST-RED-1", "item": "TEST_LOYAL_ITEM",
               "brand": "TST", "size": "M",
               "mrp": 500, "sell_price": 480, "sub_total": 500,
               "dis_rs": 20, "total": 480, "salesperson_number": "ABC"}],
}
r1 = post("/sales", sale1)
assert r1.status_code == 200, r1.text
sale1_resp = r1.json()

# ---------- 2) Exchange bill -----------------------------------------------
inv = f"INV-UI-{uuid.uuid4().hex[:6].upper()}"
bc1 = f"BCUI{uuid.uuid4().hex[:6].upper()}"
bc2 = f"BCUI{uuid.uuid4().hex[:6].upper()}"
pur = {
    "vendor_name": "TEST_VENDOR_UI", "invoice_no": inv,
    "invoice_date": "2026-06-26",
    "items": [{"item": "TEST_EXCH_SHIRT", "brand": "TST", "fit": "REG",
               "colour": "RED", "size": "L",
               "qty": 1, "mrp": 1000, "purchase_price": 500,
               "selling_price": 900, "selling_discount": 0,
               "category": "CASUAL", "gst_pct": 5, "barcodes": [bc1]}],
}
post("/purchases", pur).raise_for_status() if False else post("/purchases", pur)

# sell first piece
post("/sales", {
    "customer_phone": "", "customer_name": "TEST_UI_BUYER",
    "total": 900, "subtotal": 900, "discount": 0,
    "items": [{"barcode": bc1, "item": "TEST_EXCH_SHIRT", "brand": "TST",
               "size": "L", "qty": 1, "mrp": 1000, "sub_total": 1000,
               "dis_rs": 100, "total": 900, "sell_price": 900,
               "salesperson_number": "ABC"}],
})

# receive 2nd piece
inv2 = f"INV-UI-{uuid.uuid4().hex[:6].upper()}"
pur2 = dict(pur); pur2["invoice_no"] = inv2
pur2["items"] = [dict(pur["items"][0])]; pur2["items"][0]["barcodes"] = [bc2]
post("/purchases", pur2)

# exchange
r2 = post("/sales", {
    "customer_phone": "", "customer_name": "TEST_UI_BUYER",
    "total": 0, "subtotal": 900, "discount": 0,
    "items": [{"barcode": bc2, "item": "TEST_EXCH_SHIRT", "brand": "TST",
               "size": "L", "qty": 1, "mrp": 1000, "sub_total": 1000,
               "dis_rs": 100, "total": 900, "sell_price": 900,
               "salesperson_number": "ABC"}],
    "is_exchange": True,
    "exchange_returned_barcodes": [{"barcode": bc1, "reason": "wrong_size"}],
})
assert r2.status_code == 200, r2.text
sale2_resp = r2.json()

print(json.dumps({
    "redeem_sale_id": sale1_resp.get("id"),
    "redeem_bill_no": sale1_resp.get("bill_no"),
    "redeem_date": sale1_resp.get("date"),
    "exchange_sale_id": sale2_resp.get("id"),
    "exchange_bill_no": sale2_resp.get("bill_no"),
    "exchange_date": sale2_resp.get("date"),
    "exchange_returned_lines": sale2_resp.get("exchange_returned_lines"),
}, indent=2))
