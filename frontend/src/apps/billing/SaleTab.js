import React, { useState, useEffect, useRef, useMemo } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import {
  Trash2, Save, UserPlus, Cake, MessageCircle, Settings,
  ShoppingBag, ScanLine,
} from 'lucide-react';
import { API } from '../../App';
import { cardBg, inputBg, textMain, textSub, fmt, FooterRow, printReceipt, printExchangeSlip, getPosGstRate } from './shared';
import WhatsAppShareModal from '../../components/WhatsAppShareModal';
import CustomerForm from './CustomerForm';
import RecordNav from './RecordNav';
import NotEnoughBalanceDialog from '../../components/NotEnoughBalanceDialog';
import StockCheckModal from '../../components/StockCheckModal';

const SaleTab = ({ isDarkMode, pendingRecall, clearPendingRecall, adjustCredit, adjustReturnId, exchangeReturns = [], clearAdjust, tabsVisible = false }) => {
  const [phone, setPhone] = useState('');
  const [customer, setCustomer] = useState({ name: '', size: '' });
  const [paymentMode, setPaymentMode] = useState('Cash');
  const [scanCode, setScanCode] = useState('');
  const [cart, setCart] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [defaultSalesperson, setDefaultSalesperson] = useState('ABC');
  const [billDiscountPct, setBillDiscountPct] = useState(0);
  const [billDiscountRs, setBillDiscountRs] = useState(0);
  const [lastBill, setLastBill] = useState({ amount: 0, count: 0 });
  const [customers, setCustomers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [waPrompt, setWaPrompt] = useState(null); // {customer, bill} payload for post-sale WhatsApp prompt
  const [loyalty, setLoyalty] = useState(null); // {points, redeem_value, min_redemption, can_redeem_value}
  const [redeemInput, setRedeemInput] = useState('');
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  // Stock-alert dialog state — opened whenever a scanned barcode can't be
  // sold (unknown / already sold / returned).
  const [stockAlert, setStockAlert] = useState(null); // { barcode, reason } | null
  // Stock-check modal — quick barcode lookup that mirrors the printable
  // "View Barcode" sticker from the Purchase / Co-Purchase apps.
  const [showStockCheck, setShowStockCheck] = useState(false);
  const scanRef = useRef(null);
  const [newCustomer, setNewCustomer] = useState(null); // unknown name/phone just typed
  const [viewRec, setViewRec] = useState(null); // saved bill being looked at
  const showRecord = (rec) => {
    setViewRec(rec);
    if (!rec) setTimeout(() => scanRef.current?.focus(), 0);
  };

  // ----- POS palette — matches Dashboard look. Light mode uses higher-contrast
  // slate accents so the cart area, totals strip and inputs read clearly on
  // a busy retail floor. Dark mode mirrors the slate-900 hub. Both share a
  // vivid blue→indigo gradient for the running total + action buttons, in line
  // with the brand colour on the login + tab-active state.
  const palette = isDarkMode
    ? {
        shell: 'bg-slate-900/70 text-slate-100',
        strip: 'bg-slate-800/80 border-b border-slate-700',
        emptyArea: 'bg-slate-800/60',
        emptyText: 'text-slate-300',
        label: 'text-slate-300',
        input: 'bg-slate-800 text-slate-100 placeholder-slate-500 border border-slate-600 focus:border-blue-400 focus:ring-2 focus:ring-blue-500/40 outline-none',
        total: 'bg-gradient-to-r from-blue-600 to-indigo-700 text-white shadow',
        total2: 'text-blue-300',
        th: 'bg-slate-700 text-slate-200 uppercase text-[10px] tracking-wider',
        tableBody: 'text-slate-100',
        actionBtn: 'bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white shadow-md',
        frame: 'border-slate-600',
        rowBorder: 'border-slate-700',
      }
    : {
        shell: 'bg-white text-slate-900',
        strip: 'bg-slate-200 border-b border-slate-300',
        emptyArea: 'bg-slate-200',
        emptyText: 'text-slate-500',
        label: 'text-slate-700',
        input: 'bg-white text-slate-900 placeholder-slate-400 border border-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/40 outline-none',
        total: 'bg-gradient-to-r from-blue-600 to-indigo-700 text-white shadow',
        total2: 'text-blue-700',
        th: 'bg-slate-300 text-slate-800 uppercase text-[10px] tracking-wider',
        tableBody: 'text-slate-900',
        actionBtn: 'bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white shadow-md',
        frame: 'border-slate-300',
        rowBorder: 'border-slate-300',
      };

  useEffect(() => {
    scanRef.current?.focus();
    (async () => {
      try {
        const [empRes, custRes, salesRes] = await Promise.all([
          axios.get(`${API}/employees`),
          axios.get(`${API}/customers`),
          axios.get(`${API}/sales`),
        ]);
        setEmployees(Array.isArray(empRes.data) ? empRes.data : []);
        setCustomers(Array.isArray(custRes.data) ? custRes.data : []);
        const sales = Array.isArray(salesRes.data) ? salesRes.data : [];
        if (sales.length > 0) {
          const sorted = [...sales].sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
          const latest = sorted[0];
          setLastBill({ amount: Number(latest.total || 0), count: (latest.items || []).length });
        }
      } catch { /* silent */ }
    })();
  }, []);

  // ----- F-key shortcuts: F1-F4 now SAVE the bill with the chosen payment
  // mode (matches clicking the CASH/CARD/CREDIT/UPI box). F12 holds. Tab
  // navigation (F6-F9) is owned by the parent BillingApp.
  useEffect(() => {
    const onKey = (e) => {
      const k = e.key;
      if (k === 'F1') { e.preventDefault(); setPaymentMode('Cash');   saveBill('Cash'); }
      else if (k === 'F2') { e.preventDefault(); setPaymentMode('Card');   saveBill('Card'); }
      else if (k === 'F3') { e.preventDefault(); setPaymentMode('Credit'); saveBill('Credit'); }
      else if (k === 'F4') { e.preventDefault(); setPaymentMode('UPI');    saveBill('UPI'); }
      else if (k === 'F5') { e.preventDefault(); setShowStockCheck(true); }
      // F10 navigation to "Held Bills" tab is owned by the parent BillingApp.
      // The BILL HOLD action box stays clickable to put the current cart on
      // hold; the F-key combo intentionally shows F10 so users know that
      // pressing F10 brings up their held bills (handled one level up).
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cart, paymentMode, billDiscountPct, billDiscountRs, redeemInput, loyalty, adjustCredit, customer, phone]);

  // Look up customer by phone + their loyalty balance. If no record exists
  // for the typed phone, ask the cashier whether to add a new customer so
  // future points can be tracked against this number.
  const lookupCustomer = async () => {
    if (!phone.trim()) return;
    let found = false;
    try {
      const res = await axios.get(`${API}/customers/lookup/${phone.trim()}`);
      if (res.data && res.data.phone) {
        found = true;
        setCustomer({ name: res.data.name || '', size: res.data.size || '' });
        toast.success(`Customer found: ${res.data.name}`);
      }
    } catch (e) { /* not found is OK */ }
    // Shown inside the page: a system pop-up here froze typing in the desktop app.
    setNewCustomer(found ? null : phone.trim());
  };

  // Points follow whoever is on the bill: the typed phone, or the phone of the
  // one saved customer with the typed name.
  const nameKey = (customer.name || '').trim().toLowerCase();
  const sameName = nameKey ? customers.filter(c => (c.name || '').trim().toLowerCase() === nameKey) : [];
  const pointsPhone = phone.trim() || (sameName.length === 1 ? String(sameName[0].phone || '') : '');

  useEffect(() => {
    setLoyalty(null);
    setRedeemInput('');
    if (pointsPhone.length < 10) return undefined;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const res = await axios.get(`${API}/loyalty/by-phone/${encodeURIComponent(pointsPhone)}`);
        if (!stale) setLoyalty(res.data || null);
      } catch { /* no points shown if the lookup fails */ }
    }, 300);
    return () => { stale = true; clearTimeout(timer); };
  }, [pointsPhone, showAddCustomer]);

  // Same prompt when the cashier types a NAME that isn't in the customer
  // list — fired on blur of the Customer Name field.
  const checkNameExists = () => {
    const n = (customer.name || '').trim().toLowerCase();
    if (!n) return;
    const exists = customers.some(c => (c.name || '').trim().toLowerCase() === n);
    if (!exists) setNewCustomer(customer.name.trim());
  };

  const handleScan = async (e) => {
    if (e.key !== 'Enter') return;
    const code = scanCode.trim();
    if (!code) return;
    setScanCode('');
    // Multiple pieces of the same SKU legitimately share one barcode. Instead
    // of spawning a new cart line per scan, we INCREMENT the qty on the
    // existing line. Only the in-stock count for that barcode caps how many
    // times the cashier can scan it (server-enforced + soft-capped here).
    const existingLine = cart.find(c => c.barcode === code);
    const alreadyInCart = existingLine ? Number(existingLine.qty || 0) : 0;
    try {
      const res = await axios.get(`${API}/barcodes/lookup/${code}`);
      const b = res.data;
      if (!b || !b.code) { setStockAlert({ barcode: code, reason: 'Unknown barcode — never received in stock.' }); setScanCode(''); return; }
      if (b.status === 'sold') { setStockAlert({ barcode: code, reason: 'Not enough balance — all pieces with this barcode are already sold.' }); setScanCode(''); return; }
      if (b.status === 'returned') { setStockAlert({ barcode: code, reason: 'Returned to supplier — not available for sale.' }); setScanCode(''); return; }

      // Client-side soft-cap: prevent over-scanning the same barcode within a
      // single uncommitted bill.
      try {
        const detail = await axios.get(`${API}/stock-summary/sku-detail`, {
          params: {
            item: b.item || '', brand: b.brand || '', fit: b.fit || '',
            colour: b.colour || '', mrp: Number(b.selling_price || 0),
          },
        });
        const pieces = (detail.data?.barcodes) || [];
        const inStockForCode = pieces.filter(
          p => p.code === code && p.status === 'in_stock',
        ).length;
        if (alreadyInCart >= inStockForCode) {
          setStockAlert({
            barcode: code,
            reason: `Not enough balance — only ${inStockForCode} piece(s) of this barcode remain in stock.`,
          });
          setScanCode('');
          return;
        }
      } catch { /* soft cap is best-effort */ }

      const mrp = Number(b.selling_price || 0);
      const perPieceDisRs = Number(b.selling_discount || 0);

      if (existingLine) {
        // Increment qty on the existing line; rates scale with qty while
        // keeping the per-piece discount intact.
        setCart(prev => prev.map(c => {
          if (c.barcode !== code) return c;
          const newQty = (Number(c.qty) || 0) + 1;
          const sub = c.mrp * newQty;
          const disRs = perPieceDisRs * newQty;
          const disPct = sub > 0 ? (disRs / sub) * 100 : 0;
          const total = Math.max(0, sub - disRs);
          return { ...c, qty: newQty, preset_dis: perPieceDisRs * newQty, sub_total: sub, dis_pct: disPct, dis_rs: disRs, selling_discount: disRs, total, sell_price: total };
        }));
      } else {
        const sub = mrp;
        const disPct = mrp > 0 ? (perPieceDisRs / mrp) * 100 : 0;
        const total = Math.max(0, sub - perPieceDisRs);
        setCart(prev => [...prev, {
          barcode: b.code, item: b.item_name || b.item || '',
          fit: b.fit || '', brand: b.brand || '', colour: b.colour || '', size: b.size || '',
          qty: 1, mrp, sub_total: sub, dis_pct: disPct, dis_rs: perPieceDisRs, total,
          selling_discount: perPieceDisRs, sell_price: total,
          preset_dis: perPieceDisRs, // barcode's own discount; anything above it is EXT. DIS.
          source: b.source, source_id: b.source_id, invoice_no: b.invoice_no,
          salesperson_number: defaultSalesperson || 'ABC',
        }]);
      }
    } catch (err) {
      setStockAlert({ barcode: code, reason: 'Lookup failed — barcode not on file.' });
      setScanCode('');
    }
  };

  const removeFromCart = (bc) => setCart(prev => prev.filter(c => c.barcode !== bc));
  const setItemSalesperson = (bc, value) =>
    setCart(prev => prev.map(c => c.barcode === bc ? { ...c, salesperson_number: value || 'ABC' } : c));

  const updateLineDisPct = (bc, v) =>
    setCart(prev => prev.map(c => {
      if (c.barcode !== bc) return c;
      const disPct = parseFloat(v) || 0;
      const disRs = (c.mrp * c.qty * disPct) / 100;
      const total = Math.max(0, (c.mrp * c.qty) - disRs);
      return { ...c, dis_pct: disPct, dis_rs: disRs, selling_discount: disRs, total, sell_price: total, sub_total: c.mrp * c.qty };
    }));
  const updateLineDisRs = (bc, v) =>
    setCart(prev => prev.map(c => {
      if (c.barcode !== bc) return c;
      const disRs = parseFloat(v) || 0;
      const sub = c.mrp * c.qty;
      const disPct = sub > 0 ? (disRs / sub) * 100 : 0;
      const total = Math.max(0, sub - disRs);
      return { ...c, dis_rs: disRs, dis_pct: disPct, selling_discount: disRs, total, sell_price: total, sub_total: sub };
    }));

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, c) => s + Number(c.sub_total || c.mrp || 0), 0);
    const lineDisc = cart.reduce((s, c) => s + Number(c.dis_rs || 0), 0);
    const afterLine = Math.max(0, subtotal - lineDisc);
    const billDiscRsCalc = billDiscountRs || (afterLine * (billDiscountPct || 0) / 100);
    // Loyalty redemption — clamped to available points × redeem_value, never larger than the bill.
    const maxRedeemPts = Math.min(
      parseInt(redeemInput || '0', 10) || 0,
      Math.floor((loyalty?.points) || 0),
    );
    const redeemRupees = Math.min(
      maxRedeemPts * (loyalty?.redeem_value || 1),
      Math.max(0, afterLine - billDiscRsCalc),
    );
    // Return-adjustment credit (full amount, even if larger than the bill).
    const credit = Number(adjustCredit || 0);
    const beforeCredit = Math.max(0, afterLine - billDiscRsCalc - redeemRupees);
    // Apply the full credit — if it overshoots, the bill final becomes
    // NEGATIVE which the cashier surfaces to the customer as a cash refund.
    const final = beforeCredit - credit;
    // GST is only computed on the positive portion (a refund has no GST).
    const positivePart = Math.max(0, final);
    const taxable = positivePart / (1 + getPosGstRate() / 100);
    const gst = positivePart - taxable;
    const qty = cart.reduce((s, c) => s + Number(c.qty || 1), 0);
    const appliedCredit = credit;
    const refundDue = final < 0 ? -final : 0;
    return {
      subtotal, lineDisc, billDiscRs: billDiscRsCalc,
      redeemPts: maxRedeemPts, redeemRupees,
      appliedCredit, credit,
      taxable, gst, final, refundDue, qty,
    };
  }, [cart, billDiscountPct, billDiscountRs, redeemInput, loyalty, adjustCredit]);

  const today = new Date();
  const [billNoPreview, setBillNoPreview] = useState('—');

  const loadNextBillNo = async () => {
    try {
      const res = await axios.get(`${API}/sales/next-bill-no`);
      setBillNoPreview(res.data?.bill_no || '—');
    } catch { /* keep previous */ }
  };

  useEffect(() => { loadNextBillNo(); }, []);

  // ----- Restore a held-bill snapshot when the cashier hits Recall on the
  // Held Bills tab. BillingApp owns the snapshot; we copy + clear once. -----
  useEffect(() => {
    if (!pendingRecall) return;
    if (Array.isArray(pendingRecall.cart) && pendingRecall.cart.length) {
      setCart(pendingRecall.cart);
    }
    if (pendingRecall.phone) setPhone(pendingRecall.phone);
    if (pendingRecall.customer) setCustomer(pendingRecall.customer);
    if (pendingRecall.paymentMode) setPaymentMode(pendingRecall.paymentMode);
    toast.success(`Recalled bill (${(pendingRecall.cart || []).length} items)`);
    clearPendingRecall && clearPendingRecall();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingRecall]);

  // Cash-refund confirmation dialog. Set when saveBill is invoked while
  // the final bill total is negative (return-adjustment credit exceeds the
  // freshly scanned merchandise). User must confirm before the bill is saved
  // and printed as a CASH REFUND.
  const [refundConfirm, setRefundConfirm] = useState(null); // { mode, amount } | null


  const holdBill = () => {
    if (cart.length === 0) { toast.message('Nothing in cart to hold'); return; }
    try {
      const held = JSON.parse(localStorage.getItem('billing_held') || '[]');
      held.push({ at: new Date().toISOString(), cart, phone, customer, paymentMode });
      localStorage.setItem('billing_held', JSON.stringify(held));
      toast.success(`Bill held (${held.length} on hold)`);
      setCart([]); setPhone(''); setCustomer({ name: '', size: '' });
    } catch { toast.error('Could not hold bill'); }
  };

  const saveBill = async (modeOverride) => {
    if (cart.length === 0) { toast.error('Cart is empty'); return; }
    const mode = modeOverride || paymentMode || 'Cash';
    // If the return-adjustment credit overflows the new merchandise, the
    // cashier must confirm the cash refund BEFORE we persist the bill.
    if (totals.refundDue > 0) {
      setRefundConfirm({ mode, amount: totals.refundDue });
      return;
    }
    await _commitBill(mode);
  };

  const _commitBill = async (mode) => {
    setBusy(true);
    try {
      const isExchange = (exchangeReturns || []).length > 0;
      // Loyalty crediting requires a customer_phone. If the cashier typed
      // only a name (phone field empty), auto-resolve the phone from the
      // local customer database before posting — so the points actually
      // accumulate on the right customer record instead of being lost.
      let phoneForSale = phone.trim();
      if (!phoneForSale && customer.name?.trim()) {
        const nameNorm = customer.name.trim().toLowerCase();
        const match = (customers || []).find((c) => (c.name || '').trim().toLowerCase() === nameNorm);
        if (match?.phone) phoneForSale = String(match.phone);
      }
      const payload = {
        customer_phone: phoneForSale, customer_name: customer.name,
        payment_mode: mode,
        items: cart, subtotal: totals.subtotal,
        discount: totals.lineDisc + totals.billDiscRs,
        total: totals.final,
        points_redeemed: totals.redeemPts || 0,
        redeem_rupees: Number(totals.redeemRupees || 0),
        redeem_value: Number(loyalty?.redeem_value || 1),
        cash_refund: totals.refundDue || 0,
        // EXCHANGE flow — when present the backend marks each barcode
        // `exchanged` and restocks it (without creating a sale_returns row).
        ...(isExchange ? {
          exchange_returned_barcodes: exchangeReturns.map(r => ({ barcode: r.barcode, reason: r.reason })),
          is_exchange: true,
        } : {}),
      };
      const res = await axios.post(`${API}/sales`, payload);
      if (phone.trim() && customer.name) {
        try { await axios.post(`${API}/customers`, { phone: phone.trim(), name: customer.name, size: customer.size }); } catch { /* silent */ }
      }
      toast.success(isExchange ? `Exchange ${res.data.bill_no} saved` : `Bill ${res.data.bill_no} saved`);
      setLastBill({ amount: totals.final, count: cart.length });
      loadNextBillNo();
      try {
        if (isExchange) {
          printExchangeSlip({
            ...res.data,
            returned_items: exchangeReturns,
            given_items: cart,
            returned_total: exchangeReturns.reduce((s, r) => s + Number(r.amount || 0), 0),
            given_total: cart.reduce((s, c) => s + Number(c.total || c.sell_price || 0), 0),
            balance: totals.final,
          });
        } else {
          printReceipt({ ...res.data, cash_refund: totals.refundDue || 0, redeem_rupees: Number(totals.redeemRupees || 0), redeem_value: Number(loyalty?.redeem_value || 1) });
        }
      } catch { /* popup blocked or print failed — keep going */ }
      // Snapshot the customer + bill BEFORE we clear state, then trigger the WA prompt.
      const waCustomer = { name: customer.name, phone: phone.trim() };
      const waBill = {
        bill_no: res.data.bill_no,
        total: totals.final,
        points_earned: res.data.points_earned || 0,
        points_total: res.data.points_balance_after || 0,
      };
      setCart([]); setPhone(''); setCustomer({ name: '', size: '' }); setPaymentMode('Cash');
      setBillDiscountPct(0); setBillDiscountRs(0); setLoyalty(null); setRedeemInput('');
      clearAdjust && clearAdjust();
      if (waCustomer.phone) {
        setWaPrompt({ customer: waCustomer, bill: waBill });
      } else {
        scanRef.current?.focus();
      }
    } catch (err) {
      toast.error('Failed to save bill');
    }
    setBusy(false);
  };

  // What the page displays: the saved bill being viewed, else the bill being typed.
  const rows = viewRec ? viewRec.items || [] : cart;
  let shown = totals;
  if (viewRec) {
    const final = Number(viewRec.total || 0);
    const taxable = Math.max(0, final) / (1 + getPosGstRate() / 100);
    shown = {
      final, taxable, gst: Math.max(0, final) - taxable,
      subtotal: Number(viewRec.subtotal || 0),
      qty: rows.reduce((n, c) => n + Number(c.qty || 1), 0),
      credit: 0, refundDue: final < 0 ? -final : 0,
    };
  }

  // ---- Action buttons matrix (right column) ----
  // Layout: 4 rows × 2 cols. STOCK CHECK spans the full width as its own
  // row so the cashier can spot it instantly. Sizes shrunk slightly so
  // all 7 actions fit within the same vertical area as the previous 6.
  const actionRows = [
    [
      { label: 'CASH', key: 'F1', onClick: () => saveBill('Cash'), testid: 'pos-cash-f1' },
      { label: 'CARD', key: 'F2', onClick: () => saveBill('Card'), testid: 'pos-card-f2' },
    ],
    [
      { label: 'CREDIT', key: 'F3', onClick: () => saveBill('Credit'), testid: 'pos-credit-f3' },
      { label: 'UPI', key: 'F4', onClick: () => saveBill('UPI'), testid: 'pos-upi-f4' },
    ],
    [
      { label: 'STOCK\nCHECK', key: 'F5', onClick: () => setShowStockCheck(true), testid: 'pos-stock-check-f5', wide: true, accent: true },
    ],
    [
      { label: 'BILL\nHOLD', key: 'F10', onClick: holdBill, testid: 'pos-hold-f10' },
      { label: 'GIFT\nVOUCHERS', onClick: () => toast.message('Gift Vouchers coming soon'), testid: 'pos-gift' },
    ],
  ];

  return (
    <div className={`rounded-lg border ${palette.frame} ${palette.shell} overflow-hidden flex flex-col`} style={{ flex: '1 1 0', minHeight: 0 }} data-testid="pos-screen">
      <RecordNav type="sale" isDarkMode={isDarkMode} onView={showRecord} />
      <fieldset disabled={!!viewRec} className="contents">
      {/* ===== Top strip ===== */}
      <div className={`grid grid-cols-12 gap-2 p-2 ${palette.strip}`}>
        <div className="col-span-12 md:col-span-2">
          <div className={`text-[11px] uppercase tracking-wider ${palette.label}`}>Sale Bill No</div>
          <input value={viewRec ? viewRec.bill_no || '' : billNoPreview} readOnly className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} font-mono font-bold text-base`} data-testid="pos-bill-no" />
        </div>
        <div className="col-span-6 md:col-span-2">
          <div className={`text-[11px] uppercase tracking-wider ${palette.label}`}>Bill Date</div>
          <input value={(viewRec ? new Date(viewRec.created_at || viewRec.date) : today).toLocaleDateString('en-GB')} readOnly className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} text-base`} data-testid="pos-bill-date" />
        </div>
        <div className="col-span-12 md:col-span-4">
          <div className={`text-[11px] uppercase tracking-wider ${palette.label}`}>Barcode</div>
          <input
            ref={scanRef}
            value={scanCode}
            onChange={(e) => setScanCode(e.target.value)}
            onKeyDown={handleScan}
            placeholder="Scan or type, then Enter"
            data-testid="pos-barcode"
            className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} font-mono text-base`}
          />
        </div>
        <div className="col-span-6 md:col-span-2">
          <div className={`text-[11px] uppercase tracking-wider ${palette.label} flex items-center gap-1.5`}>
            <input type="checkbox" defaultChecked className="accent-blue-600" /> Salesmen
          </div>
          <select
            value={defaultSalesperson}
            onChange={(e) => setDefaultSalesperson(e.target.value || 'ABC')}
            data-testid="pos-default-salesperson"
            className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} text-base`}
          >
            <option value="ABC">ABC</option>
            {employees.map((e) => (
              <option key={e.id || e.name} value={e.employee_id || e.code || e.name}>
                {(e.employee_id || e.code) ? `${e.employee_id || e.code} — ${e.name || ''}` : (e.name || '')}
              </option>
            ))}
          </select>
        </div>
        <div className="col-span-12 md:col-span-2 flex items-end">
          <div className={`w-full px-3 py-2 rounded-md ${palette.total} font-bold text-2xl text-right tracking-wider`} data-testid="pos-running-total">
            ₹{shown.final.toFixed(2)}
          </div>
        </div>
      </div>

      {/* ===== Body: cart + actions ===== */}
      <div className="flex-1 min-h-0 grid grid-cols-12 gap-2 p-2">
        {/* Cart table */}
        <div className="col-span-12 lg:col-span-9 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-auto rounded-md">
            <table className={`w-full text-xs ${rows.length === 0 ? palette.emptyArea : ''}`}>
              <thead className="sticky top-0 z-10">
                <tr className={`${palette.th}`}>
                  <th className="px-1.5 py-1.5 text-left">SR.NO</th>
                  <th className="px-1.5 py-1.5 text-left">ITEM</th>
                  <th className="px-1.5 py-1.5 text-right">QTY</th>
                  <th className="px-1.5 py-1.5 text-right">MRP</th>
                  <th className="px-1.5 py-1.5 text-right">SUB TOTAL</th>
                  <th className="px-1.5 py-1.5 text-right">DIS(Rs)</th>
                  <th className="px-1.5 py-1.5 text-right">TOTAL</th>
                  <th className="px-1.5 py-1.5 text-left">BARCODE</th>
                  <th className="px-1.5 py-1.5 text-left">SP</th>
                  <th className="px-1.5 py-1.5"></th>
                </tr>
              </thead>
              <tbody className={palette.tableBody}>
                {rows.length === 0 ? (
                  <tr><td colSpan={10} className={`text-center py-16 text-base font-semibold tracking-widest ${palette.emptyText}`} data-testid="pos-empty-state">SALE / BILLING</td></tr>
                ) : rows.map((c, i) => (
                  <tr key={c.barcode} className={`border-t ${palette.rowBorder}`} data-testid={`pos-cart-row-${c.barcode}`}>
                    <td className="px-1.5 py-1">{i + 1}</td>
                    <td className="px-1.5 py-1">
                      <div className="font-medium leading-tight">{c.item}</div>
                      <div className="text-[10px] opacity-75 leading-tight">
                        {[c.brand, c.fit, c.colour, c.size].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    <td className="px-1.5 py-1 text-right">{c.qty}</td>
                    <td className="px-1.5 py-1 text-right">{Number(c.mrp).toFixed(2)}</td>
                    <td className="px-1.5 py-1 text-right">{Number(c.sub_total).toFixed(2)}</td>
                    <td className="px-1.5 py-1 text-right">
                      <input type="number" value={Number(c.dis_rs).toFixed(2)} onChange={(e) => updateLineDisRs(c.barcode, e.target.value)} className={`w-16 px-1 py-0.5 rounded ${palette.input} text-right text-xs`} step="0.01" />
                    </td>
                    <td className="px-1.5 py-1 text-right font-semibold">{Number(c.total).toFixed(2)}</td>
                    <td className="px-1.5 py-1 font-mono text-[10px]">{c.barcode}</td>
                    <td className="px-1.5 py-1">
                      <select value={c.salesperson_number || 'ABC'} onChange={(e) => setItemSalesperson(c.barcode, e.target.value)} className={`px-1 py-0.5 rounded ${palette.input} text-[10px]`} data-testid={`pos-line-salesperson-${c.barcode}`}>
                        <option value="ABC">ABC</option>
                        {employees.map((e) => { const v = e.employee_id || e.code || e.name; return <option key={e.id || v} value={v}>{(e.employee_id || e.code) ? `${e.employee_id || e.code} — ${e.name || ''}` : (e.name || '')}</option>; })}
                      </select>
                    </td>
                    <td className="px-1.5 py-1">
                      <button onClick={() => removeFromCart(c.barcode)} className="text-rose-500 hover:text-rose-600" data-testid={`pos-cart-remove-${c.barcode}`}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Action buttons — fill the full right column height. */}
        <div className="col-span-12 lg:col-span-3 flex flex-col">
          <div className="grid grid-cols-2 gap-2 flex-1 auto-rows-fr">
            {actionRows.flat().map((b) => (
              <button
                key={b.label}
                onClick={b.onClick}
                disabled={busy && (b.label === 'CASH' || b.label === 'CARD' || b.label === 'CREDIT' || b.label === 'UPI')}
                data-testid={b.testid}
                className={`rounded-md ${b.accent ? 'bg-gradient-to-br from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white shadow-md' : palette.actionBtn} font-bold text-sm leading-tight whitespace-pre-line transition-transform active:scale-95 disabled:opacity-50 ${b.wide ? 'col-span-2' : ''}`}
              >
                {b.label}{b.key ? <div className="font-medium text-[10px] opacity-80 mt-1">{b.key}</div> : null}
              </button>
            ))}
          </div>
        </div>
      </div>

      {newCustomer && !viewRec && (phone.trim() || customer.name.trim()) && (
        <div className="flex items-center gap-2 px-3 py-1 bg-amber-100 text-amber-900 text-xs" data-testid="pos-new-customer">
          <span>"{newCustomer}" is not in your customer list.</span>
          <button type="button" className="px-2 py-0.5 rounded bg-blue-600 text-white font-semibold"
            onClick={() => { setNewCustomer(null); setShowAddCustomer(true); }}>Add customer</button>
          <button type="button" className="px-2 py-0.5 rounded border border-amber-700"
            onClick={() => setNewCustomer(null)}>Skip</button>
        </div>
      )}

      {/* ===== Footer: customer + totals ===== */}
      <div className={`grid grid-cols-12 gap-2 p-2 ${palette.strip}`}>
        <div className="col-span-12 md:col-span-5 grid grid-cols-[1fr_1fr_auto] gap-2 items-end">
          <div>
            <div className={`text-[11px] uppercase tracking-wider ${palette.label}`}>Customer Name</div>
            <input
              list="pos-customer-list"
              value={viewRec ? viewRec.customer_name || '' : customer.name}
              onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
              onBlur={checkNameExists}
              className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} text-base`}
              data-testid="pos-customer-name"
              placeholder="Name"
            />
            <datalist id="pos-customer-list">
              {customers.slice(0, 100).map((c) => (
                <option key={c.id || c.phone} value={c.name}>{c.phone}</option>
              ))}
            </datalist>
          </div>
          <div>
            <div className={`text-[11px] uppercase tracking-wider ${palette.label}`}>Phone</div>
            <input
              value={viewRec ? viewRec.customer_phone || '' : phone}
              onChange={(e) => setPhone(e.target.value)}
              onBlur={lookupCustomer}
              placeholder="Mobile #"
              className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} text-base`}
              data-testid="pos-customer-phone"
            />
          </div>
          <button
            onClick={() => setShowAddCustomer(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white text-sm font-semibold shadow whitespace-nowrap transition-transform active:scale-95"
            data-testid="pos-add-customer-btn"
            title="Add new customer"
          >
            <UserPlus className="w-4 h-4" /> Add Customer
          </button>
        </div>

        <div className="col-span-12 md:col-span-3 flex flex-col items-center justify-center">
          <div className={`text-[10px] uppercase tracking-wider ${palette.label}`}>QTY</div>
          <div className={`text-2xl font-extrabold ${palette.total2}`} data-testid="pos-qty">{shown.qty}</div>
          <div className={`mt-1 text-[10px] uppercase tracking-wider ${palette.label}`}>Last Bill Amount</div>
          <div className={`text-2xl font-extrabold ${palette.total2}`} data-testid="pos-last-bill">₹{lastBill.amount.toFixed(2)} <span className="text-sm align-middle">({lastBill.count})</span></div>
        </div>

        <div className="col-span-12 md:col-span-4">
          <div className={`p-2 rounded-md ${palette.tableBody}`}>
            <FooterRow label="SUB TOTAL" value={`₹${shown.subtotal.toFixed(2)}`} palette={palette} testid="pos-subtotal" />
            <div className={`grid grid-cols-3 gap-1 items-center py-0.5 border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
              <div className={`text-[11px] ${palette.label}`}>DISCOUNT (%)</div>
              <input type="number" value={viewRec ? '' : billDiscountPct || ''} onChange={(e) => { setBillDiscountPct(parseFloat(e.target.value) || 0); setBillDiscountRs(0); }} className={`px-2 py-1 rounded ${palette.input} text-right text-sm`} placeholder="0.00" data-testid="pos-disc-pct" />
              <input type="number" value={viewRec ? Number(viewRec.discount || 0) : billDiscountRs || ''} onChange={(e) => { setBillDiscountRs(parseFloat(e.target.value) || 0); setBillDiscountPct(0); }} className={`px-2 py-1 rounded ${palette.input} text-right text-sm`} placeholder="0.00" data-testid="pos-disc-rs" />
            </div>
            {loyalty && !viewRec && (
              <div className={`mt-1 mb-1 px-2 py-1.5 rounded-md border ${isDarkMode ? 'border-amber-500/40 bg-amber-500/10' : 'border-amber-400 bg-amber-50'}`} data-testid="pos-loyalty-row">
                <div className="flex items-center justify-between">
                  <div className={`text-[11px] font-bold uppercase tracking-wider ${isDarkMode ? 'text-amber-300' : 'text-amber-700'}`} title={`Available: ${loyalty.points} pts • Redeem value ₹${loyalty.redeem_value || 1}/pt`}>
                    Redeem Points
                  </div>
                  <div className={`text-[11px] font-mono ${isDarkMode ? 'text-amber-300' : 'text-amber-700'}`} data-testid="pos-loyalty-balance">
                    Available: <span className="font-bold">{Math.floor(loyalty.points || 0)} pts</span> (₹{Number((loyalty.points || 0) * (loyalty.redeem_value || 1)).toFixed(2)})
                  </div>
                </div>
                <div className="mt-1 grid grid-cols-[auto_1fr_auto] gap-1.5 items-center">
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setRedeemInput('0')}
                      disabled={(loyalty.points || 0) <= 0}
                      data-testid="pos-redeem-zero-btn"
                      className={`px-2 py-1 rounded text-[10px] font-bold ${redeemInput === '0' || redeemInput === '' ? 'bg-slate-600 text-white' : (isDarkMode ? 'bg-slate-700 text-slate-200 hover:bg-slate-600' : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-100')} disabled:opacity-40`}
                      title="Don't redeem any points on this bill"
                    >ZERO</button>
                    <button
                      type="button"
                      onClick={() => setRedeemInput(String(Math.floor(loyalty.points || 0)))}
                      disabled={(loyalty.points || 0) <= 0}
                      data-testid="pos-redeem-full-btn"
                      className={`px-2 py-1 rounded text-[10px] font-bold ${parseInt(redeemInput || '0', 10) === Math.floor(loyalty.points || 0) && (loyalty.points || 0) > 0 ? 'bg-emerald-600 text-white' : (isDarkMode ? 'bg-emerald-700/60 text-emerald-200 hover:bg-emerald-600' : 'bg-emerald-500 text-white hover:bg-emerald-600')} disabled:opacity-40`}
                      title={`Redeem the full balance of ${Math.floor(loyalty.points || 0)} pts`}
                    >FULL</button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    max={Math.floor(loyalty.points || 0)}
                    value={redeemInput}
                    onChange={(e) => setRedeemInput(e.target.value)}
                    disabled={(loyalty.points || 0) <= 0}
                    className={`px-2 py-1 rounded ${palette.input} text-right text-xs disabled:opacity-40`}
                    placeholder={`Partial — 0 to ${Math.floor(loyalty.points || 0)}`}
                    data-testid="pos-redeem-pts"
                  />
                  <div className={`px-1.5 py-1 text-right text-xs font-bold ${isDarkMode ? 'text-amber-300' : 'text-amber-700'} whitespace-nowrap`} data-testid="pos-redeem-rupees">
                    -₹{(shown.redeemRupees || 0).toFixed(2)}
                  </div>
                </div>
                {(loyalty.points || 0) <= 0 && (
                  <div className={`text-[10px] mt-1 ${isDarkMode ? 'text-amber-300/80' : 'text-amber-700/80'}`}>
                    No points to redeem — this customer&apos;s balance is 0.
                  </div>
                )}
              </div>
            )}
            <FooterRow label="TAXABLE AMT" value={`₹${shown.taxable.toFixed(2)}`} palette={palette} testid="pos-taxable" />
            <FooterRow label="GST AMT" value={`₹${shown.gst.toFixed(2)}`} palette={palette} testid="pos-gst" />
            {shown.credit > 0 && (
              <div className={`grid grid-cols-3 items-center py-1 border-t border-current/10`} data-testid="pos-adjust-row">
                <div className={`text-[11px] col-span-1 ${palette.label} flex items-center gap-1`}>
                  RETURN ADJ
                  <button
                    type="button"
                    onClick={() => clearAdjust && clearAdjust()}
                    className="text-[9px] px-1 rounded bg-rose-500/20 text-rose-500 hover:bg-rose-500/30"
                    data-testid="pos-adjust-clear"
                    title="Clear return adjustment"
                  >×</button>
                </div>
                <div className={`col-span-2 px-2 py-1 rounded ${palette.input} text-right text-sm font-semibold text-rose-500`} data-testid="pos-adjust-applied">
                  -₹{Number(shown.appliedCredit || 0).toFixed(2)}
                </div>
              </div>
            )}
            {shown.refundDue > 0 ? (
              <div className={`grid grid-cols-3 items-center py-1.5 border-t-2 ${isDarkMode ? 'border-rose-500/60' : 'border-rose-500/70'}`} data-testid="pos-refund-row">
                <div className={`text-[11px] col-span-1 font-bold text-rose-500 uppercase tracking-wider`}>Refund Due</div>
                <div className={`col-span-2 px-2 py-1 rounded text-right text-lg font-extrabold text-rose-500`} data-testid="pos-refund-amount">
                  ₹{shown.refundDue.toFixed(2)}
                </div>
              </div>
            ) : (
              <FooterRow label="FINAL BILL AMT" value={`₹${shown.final.toFixed(2)}`} palette={palette} bold testid="pos-final" />
            )}
          </div>
        </div>
      </div>
      </fieldset>

      <WhatsAppShareModal
        open={!!waPrompt}
        onClose={() => { setWaPrompt(null); scanRef.current?.focus(); }}
        customer={waPrompt?.customer || {}}
        bill={waPrompt?.bill || null}
        isDarkMode={isDarkMode}
        title="Send Thank-you on WhatsApp"
      />

      <NotEnoughBalanceDialog
        open={!!stockAlert}
        barcode={stockAlert?.barcode}
        reason={stockAlert?.reason}
        isDarkMode={isDarkMode}
        onClose={() => { setStockAlert(null); scanRef.current?.focus(); }}
      />

      <StockCheckModal
        open={showStockCheck}
        isDarkMode={isDarkMode}
        onClose={() => { setShowStockCheck(false); scanRef.current?.focus(); }}
      />

      {showAddCustomer && (
        <CustomerForm
          customer={{ phone: phone || '', name: customer.name || '' }}
          isDarkMode={isDarkMode}
          onClose={() => { setShowAddCustomer(false); scanRef.current?.focus(); }}
          onSaved={async () => {
            try {
              const r = await axios.get(`${API}/customers`);
              setCustomers(Array.isArray(r.data) ? r.data : []);
            } catch { /* silent */ }
            setShowAddCustomer(false);
            scanRef.current?.focus();
          }}
        />
      )}

      {refundConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" data-testid="pos-refund-confirm">
          <div className={`w-full max-w-sm rounded-2xl border shadow-2xl ${isDarkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`}>
            <div className="p-5 text-center">
              <div className="text-xs uppercase tracking-wider text-rose-500 font-bold mb-1">Cash Refund Required</div>
              <div className="text-sm mb-2">The new bill is less than the carried return credit.</div>
              <div className="text-3xl font-extrabold text-rose-500 my-3" data-testid="pos-refund-confirm-amount">
                ₹{Number(refundConfirm.amount || 0).toFixed(2)}
              </div>
              <div className={`text-sm font-semibold ${isDarkMode ? 'text-slate-200' : 'text-slate-700'}`}>
                Return this amount in cash?
              </div>
            </div>
            <div className={`flex border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
              <button
                onClick={() => setRefundConfirm(null)}
                data-testid="pos-refund-confirm-no"
                className={`flex-1 py-3 font-semibold text-sm rounded-bl-2xl transition-colors ${isDarkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'}`}
              >NO</button>
              <button
                onClick={async () => {
                  const m = refundConfirm.mode || 'Cash';
                  setRefundConfirm(null);
                  await _commitBill(m);
                }}
                data-testid="pos-refund-confirm-yes"
                className="flex-1 py-3 font-bold text-sm rounded-br-2xl bg-gradient-to-br from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white"
              >YES, REFUND CASH</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};


export default SaleTab;
