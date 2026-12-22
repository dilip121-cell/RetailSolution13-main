// Sale Return tab — UI mirrors the Billing (Sale) tab so the cashier flow
// feels identical:
//   • Top strip   : Return-of bill no (auto), Date, Barcode scanner, Reason
//                   selector, big running REFUND TOTAL pill (right).
//   • Cart table  : "SALE / RETURN" placeholder when empty; each scan adds a
//                   row (sourced from the matching past sale line).
//   • Footer      : Customer info (auto-resolved from the original sale),
//                   action buttons SAVE (refund) and ADJUST → New Bill.
//
// "Save"   posts each pending row to `/api/sale-returns` and prints a
//          SALE RETURN BILL.
// "Adjust" does the same POST and forwards the total refund to the SaleTab
//          via the `onAdjust({ creditAmount })` prop owned by BillingApp;
//          there it appears as a negative line that can push the new bill
//          into "REFUND DUE" if the credit exceeds the new merchandise.
import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Trash2, Save, ArrowRightCircle } from 'lucide-react';
import { API } from '../../App';
import { fmt, printReturnReceipt } from './shared';
import RecordNav from './RecordNav';
import NotEnoughBalanceDialog from '../../components/NotEnoughBalanceDialog';

const REASONS = [
  { value: 'defective', label: 'Defective' },
  { value: 'wrong_size', label: 'Wrong Size' },
  { value: 'customer_choice', label: 'Customer Choice' },
  { value: 'other', label: 'Other' },
];

const SaleReturnTab = ({ isDarkMode, onExchange }) => {
  const [barcode, setBarcode] = useState('');
  const [reason, setReason] = useState('customer_choice');
  const [pending, setPending] = useState([]); // [{ code, item, brand, size, bill_no, amount, customer_name, customer_phone, ts }]
  const [busy, setBusy] = useState(false);
  const [stockAlert, setStockAlert] = useState(null);
  // Cash-refund confirmation — set on SAVE / F1-F4. Holds the refund mode
  // label (Cash / Card / Credit / UPI) and the amount so the dialog can
  // surface both to the cashier.
  const [refundConfirm, setRefundConfirm] = useState(null); // { mode, amount } | null
  // Customer auto-resolved from the FIRST scan so it appears in the footer.
  const [returnCustomer, setReturnCustomer] = useState({ name: '', phone: '' });
  const today = new Date();
  const scanRef = useRef(null);
  const [viewRec, setViewRec] = useState(null); // saved return being looked at
  const showRecord = (rec) => {
    setViewRec(rec);
    if (!rec) setTimeout(() => scanRef.current?.focus(), 0);
  };

  useEffect(() => { scanRef.current?.focus(); }, []);

  // Mirror Billing tab palette so the two screens look identical.
  const palette = isDarkMode
    ? {
        shell: 'bg-slate-900/70 text-slate-100',
        strip: 'bg-slate-800/80 border-b border-slate-700',
        emptyArea: 'bg-slate-800/60',
        emptyText: 'text-slate-300',
        label: 'text-slate-300',
        input: 'bg-slate-800 text-slate-100 placeholder-slate-500 border border-slate-600 focus:border-blue-400 focus:ring-2 focus:ring-blue-500/40 outline-none',
        total: 'bg-gradient-to-r from-rose-600 to-rose-700 text-white shadow',
        th: 'bg-slate-700 text-slate-200 uppercase text-[10px] tracking-wider',
        tableBody: 'text-slate-100',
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
        total: 'bg-gradient-to-r from-rose-600 to-rose-700 text-white shadow',
        th: 'bg-slate-300 text-slate-800 uppercase text-[10px] tracking-wider',
        tableBody: 'text-slate-900',
        frame: 'border-slate-300',
        rowBorder: 'border-slate-300',
      };

  // Resolve a scanned barcode against the most recent SOLD sale-line so we
  // can show a refund amount + customer before the cashier commits.
  const resolveBarcode = async (code) => {
    try {
      const sales = (await axios.get(`${API}/sales`)).data || [];
      sales.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
      for (const s of sales) {
        const line = (s.items || []).find((it) => (it.barcode || '') === code);
        if (line) {
          return {
            code,
            item: line.item || line.item_name || '',
            brand: line.brand || '',
            fit: line.fit || '',
            colour: line.colour || line.color || '',
            size: line.size || '',
            bill_no: s.bill_no || '',
            amount: Number(line.sell_price || line.total || 0),
            // Carry the original MRP + per-line discount so the exchange
            // slip can render MRP / DISC / AMT columns just like a normal
            // sale bill (instead of the previous single Amt column).
            mrp: Number(line.mrp || line.rate || line.sell_price || 0),
            dis_rs: Number(line.dis_rs || line.selling_discount || 0),
            customer_name: s.customer_name || '',
            customer_phone: s.customer_phone || '',
          };
        }
      }
    } catch { /* fallthrough */ }
    return null;
  };

  const addScan = async () => {
    const code = barcode.trim();
    if (!code) return;
    if (pending.find(p => p.code === code)) { toast.error('Already pending'); setBarcode(''); return; }
    const info = await resolveBarcode(code);
    if (!info) {
      setStockAlert({ barcode: code, reason: 'No matching sold unit found on past bills.' });
      setBarcode('');
      return;
    }
    setPending(prev => [{ ...info, ts: Date.now() }, ...prev]);
    if (!returnCustomer.name && !returnCustomer.phone && (info.customer_name || info.customer_phone)) {
      setReturnCustomer({ name: info.customer_name, phone: info.customer_phone });
    }
    setBarcode('');
    scanRef.current?.focus();
  };

  const handleScanKey = (e) => { if (e.key === 'Enter') { e.preventDefault(); addScan(); } };
  const removePending = (code) => setPending(prev => prev.filter(p => p.code !== code));
  const totalRefund = pending.reduce((s, p) => s + Number(p.amount || 0), 0);
  const totalQty = pending.length;

  const submitAll = async () => {
    if (pending.length === 0) return [];
    const results = [];
    for (const p of pending) {
      try {
        const res = await axios.post(`${API}/sale-returns`, { barcode: p.code, reason });
        results.push({ ...p, ...(res.data || {}) });
      } catch (e) {
        const msg = e?.response?.data?.detail || `Return failed for ${p.code}`;
        toast.error(msg);
      }
    }
    return results;
  };

  // SAVE flow — never persists immediately. The cashier must first confirm
  // the refund mode + amount in the modal. F1-F4 jump straight into the
  // confirmation pre-selected to the matching payment mode.
  const requestSave = (mode = 'Cash') => {
    if (pending.length === 0) { toast.error('Scan a barcode first'); return; }
    if (busy) return;
    setRefundConfirm({ mode, amount: totalRefund });
  };

  const handleSave = async (modeOverride) => {
    const mode = modeOverride || 'Cash';
    setBusy(true);
    const done = await submitAll();
    setBusy(false);
    if (done.length) {
      const refundTotal = done.reduce((s, x) => s + Number(x.amount || 0), 0);
      toast.success(`Saved ${done.length} return${done.length > 1 ? 's' : ''} · ${fmt(refundTotal)}`);
      // Print the return bill so the customer has a record.
      try {
        printReturnReceipt({
          bill_no: `RET-${Date.now()}`,
          date: today.toLocaleDateString('en-GB'),
          created_at: new Date().toISOString(),
          customer_name: returnCustomer.name,
          customer_phone: returnCustomer.phone,
          payment_mode: mode,
          items: done.map((d) => ({
            item: d.item, size: d.size, barcode: d.code,
            qty: 1, salesperson_number: '',
            mrp: d.amount, sub_total: d.amount,
            dis_pct: 0, dis_rs: 0, total: d.amount,
          })),
          subtotal: refundTotal, total: refundTotal,
          mrp_total: refundTotal, discount: 0,
          cash_refund: refundTotal,
        });
      } catch { /* ignore print failures */ }
      setPending([]);
      setReturnCustomer({ name: '', phone: '' });
      scanRef.current?.focus();
    }
  };

  // F-key shortcuts inside Sale Return — F1 fires EXCHANGE (most common
  // action — refund-less swap). F2/F3/F4/F5 trigger the cash-refund
  // confirmation for Cash/Card/Credit/UPI. Parent BillingApp owns F6-F10
  // tab navigation, so we only react when this tab is mounted.
  useEffect(() => {
    const onKey = (e) => {
      const k = e.key;
      if      (k === 'F1') { e.preventDefault(); handleAdjust(); }
      else if (k === 'F2') { e.preventDefault(); requestSave('Cash'); }
      else if (k === 'F3') { e.preventDefault(); requestSave('Card'); }
      else if (k === 'F4') { e.preventDefault(); requestSave('Credit'); }
      else if (k === 'F5') { e.preventDefault(); requestSave('UPI'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, busy, totalRefund]);

  const handleAdjust = async () => {
    if (pending.length === 0) { toast.error('Scan a barcode first'); return; }
    // EXCHANGE — DO NOT post to /api/sale-returns. A true exchange must NOT
    // affect the Sale Return value (no cash was refunded). We just forward
    // the pending returned items into the New Bill flow; the new sale's
    // POST will carry `exchange_returned_barcodes` and the backend will
    // atomically mark each piece `exchanged` + restock the barcode.
    const credit = pending.reduce((s, x) => s + Number(x.amount || 0), 0);
    toast.success(`Exchange started — ${fmt(credit)} carried into new bill`);
    onExchange && onExchange({
      creditAmount: credit,
      returnId: `EXC-${Date.now()}`,
      pendingReturns: pending.map(p => ({
        barcode: p.code,
        item: p.item,
        brand: p.brand,
        fit: p.fit || '',
        colour: p.colour || '',
        size: p.size,
        bill_no: p.bill_no,
        amount: Number(p.amount || 0),
        mrp: Number(p.mrp || 0),
        dis_rs: Number(p.dis_rs || 0),
        reason,
      })),
    });
    setPending([]);
    setReturnCustomer({ name: '', phone: '' });
  };

  // What the page displays: the saved return being viewed, else the one being typed.
  const rows = viewRec ? [{ ...viewRec, code: viewRec.barcode, amount: viewRec.sell_price }] : pending;
  const shownTotal = viewRec ? Number(viewRec.sell_price || 0) : totalRefund;

  return (
    <div className={`rounded-lg border ${palette.frame} ${palette.shell} overflow-hidden flex flex-col`} style={{ height: 'calc(100vh - 108px)' }} data-testid="sale-return-screen">
      <RecordNav type="return" isDarkMode={isDarkMode} onView={showRecord} />
      <fieldset disabled={!!viewRec} className="contents">
      {/* ===== Top strip — matches SaleTab structure ===== */}
      <div className={`grid grid-cols-12 gap-2 p-2 ${palette.strip}`}>
        <div className="col-span-12 md:col-span-2">
          <div className={`text-[11px] uppercase tracking-wider ${palette.label}`}>Return Date</div>
          <input value={(viewRec ? new Date(viewRec.created_at || viewRec.date) : today).toLocaleDateString('en-GB')} readOnly className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} text-base`} data-testid="sret-date" />
        </div>
        <div className="col-span-12 md:col-span-4">
          <div className={`text-[11px] uppercase tracking-wider ${palette.label}`}>Barcode</div>
          <input
            ref={scanRef}
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            onKeyDown={handleScanKey}
            disabled={busy}
            placeholder="Scan or type, then Enter"
            data-testid="sale-return-barcode-input"
            className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} font-mono text-base`}
          />
        </div>
        <div className="col-span-12 md:col-span-3">
          <div className={`text-[11px] uppercase tracking-wider ${palette.label}`}>Reason</div>
          <select
            value={viewRec ? viewRec.reason : reason}
            onChange={(e) => setReason(e.target.value)}
            data-testid="sale-return-reason"
            className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} text-base`}
          >
            {REASONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </div>
        <div className="col-span-12 md:col-span-3 flex items-end">
          <div className={`w-full px-3 py-2 rounded-md ${palette.total} font-bold text-2xl text-right tracking-wider`} data-testid="sale-return-total">
            -₹{shownTotal.toFixed(2)}
          </div>
        </div>
      </div>

      {/* ===== Big cart table ===== */}
      <div className="flex-1 min-h-0 overflow-auto rounded-md">
        <table className={`w-full text-xs ${rows.length === 0 ? palette.emptyArea : ''}`}>
          <thead className="sticky top-0 z-10">
            <tr className={`${palette.th}`}>
              <th className="px-1.5 py-1.5 text-left">SR.NO</th>
              <th className="px-1.5 py-1.5 text-left">ITEM NAME</th>
              <th className="px-1.5 py-1.5 text-left">BRAND</th>
              <th className="px-1.5 py-1.5 text-left">SIZE</th>
              <th className="px-1.5 py-1.5 text-left">FROM BILL</th>
              <th className="px-1.5 py-1.5 text-right">REFUND</th>
              <th className="px-1.5 py-1.5 text-left">BARCODE</th>
              <th className="px-1.5 py-1.5"></th>
            </tr>
          </thead>
          <tbody className={palette.tableBody}>
            {rows.length === 0 ? (
              <tr><td colSpan={8} className={`text-center py-16 text-base font-semibold tracking-widest ${palette.emptyText}`} data-testid="sale-return-empty-state">SALE / RETURN</td></tr>
            ) : rows.map((p, i) => (
              <tr key={p.code} className={`border-t ${palette.rowBorder}`} data-testid={`sale-return-pending-${p.code}`}>
                <td className="px-1.5 py-1">{i + 1}</td>
                <td className="px-1.5 py-1 font-semibold">{p.item}</td>
                <td className="px-1.5 py-1">{p.brand || '-'}</td>
                <td className="px-1.5 py-1">{p.size || '-'}</td>
                <td className="px-1.5 py-1 font-mono text-[10px]">{p.bill_no}</td>
                <td className="px-1.5 py-1 text-right font-semibold text-emerald-500">{fmt(p.amount)}</td>
                <td className="px-1.5 py-1 font-mono text-[10px]">{p.code}</td>
                <td className="px-1.5 py-1 text-right">
                  <button
                    onClick={() => removePending(p.code)}
                    data-testid={`sale-return-remove-${p.code}`}
                    className="text-rose-500 hover:text-rose-400"
                    title="Remove"
                  ><Trash2 className="w-3.5 h-3.5" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ===== Footer — customer + totals + actions ===== */}
      <div className={`grid grid-cols-12 gap-2 p-2 ${palette.strip}`}>
        <div className="col-span-12 md:col-span-5 grid grid-cols-2 gap-2">
          <div>
            <div className={`text-[11px] uppercase tracking-wider ${palette.label}`}>Customer Name</div>
            <input
              value={viewRec ? viewRec.customer_name || '' : returnCustomer.name}
              onChange={(e) => setReturnCustomer({ ...returnCustomer, name: e.target.value })}
              className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} text-base`}
              placeholder="Auto-filled from bill"
              data-testid="sret-customer-name"
            />
          </div>
          <div>
            <div className={`text-[11px] uppercase tracking-wider ${palette.label}`}>Phone</div>
            <input
              value={viewRec ? viewRec.customer_phone || '' : returnCustomer.phone}
              onChange={(e) => setReturnCustomer({ ...returnCustomer, phone: e.target.value })}
              className={`mt-0.5 w-full px-3 py-2 rounded-md ${palette.input} text-base`}
              placeholder="Mobile #"
              data-testid="sret-customer-phone"
            />
          </div>
        </div>

        <div className="col-span-12 md:col-span-3 flex flex-col items-center justify-center">
          <div className={`text-[10px] uppercase tracking-wider ${palette.label}`}>QTY</div>
          <div className={`text-xl font-bold ${isDarkMode ? 'text-white' : 'text-slate-900'}`}>{rows.length}</div>
          <div className={`mt-1 text-[10px] uppercase tracking-wider ${palette.label}`}>Refund Amount</div>
          <div className="text-2xl font-extrabold text-rose-500" data-testid="sret-summary-refund">-₹{shownTotal.toFixed(2)}</div>
        </div>

        <div className="col-span-12 md:col-span-2 grid grid-cols-1 gap-1.5">
          <button
            onClick={() => requestSave('Cash')}
            disabled={busy || rows.length === 0}
            data-testid="sale-return-save-btn"
            className="h-full px-3 py-2 rounded-md bg-gradient-to-br from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 text-white font-semibold disabled:opacity-50 flex items-center justify-center gap-1 text-sm shadow"
          >
            <Save className="w-4 h-4" /> {busy ? '...' : 'SAVE'}
            <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-white/25 font-bold">F2</span>
          </button>
        </div>
        <div className="col-span-12 md:col-span-2 grid grid-cols-1 gap-1.5">
          <button
            onClick={handleAdjust}
            disabled={busy || rows.length === 0}
            data-testid="sale-return-adjust-btn"
            className="h-full px-3 py-2 rounded-md bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white font-semibold disabled:opacity-50 flex items-center justify-center gap-1 text-sm shadow"
            title="Carry refund as credit into the New Bill tab"
          >
            <ArrowRightCircle className="w-4 h-4" /> {busy ? '...' : 'EXCHANGE'}
            <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-white/25 font-bold">F1</span>
          </button>
        </div>
      </div>
      </fieldset>

      <NotEnoughBalanceDialog
        open={!!stockAlert}
        barcode={stockAlert?.barcode}
        reason={stockAlert?.reason}
        isDarkMode={isDarkMode}
        onClose={() => { setStockAlert(null); scanRef.current?.focus(); }}
      />

      {refundConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm" data-testid="sret-refund-confirm">
          <div className={`w-full max-w-sm rounded-2xl border shadow-2xl ${isDarkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`}>
            <div className="p-5 text-center">
              <div className="text-xs uppercase tracking-wider text-rose-500 font-bold mb-1">{refundConfirm.mode || 'Cash'} Refund</div>
              <div className="text-sm mb-1">Return this amount to the customer in <b>{refundConfirm.mode || 'Cash'}</b>?</div>
              <div className="text-3xl font-extrabold text-rose-500 my-3" data-testid="sret-refund-confirm-amount">
                ₹{Number(refundConfirm.amount || 0).toFixed(2)}
              </div>
              <div className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`}>{pending.length} item{pending.length === 1 ? '' : 's'} · reason: {reason}</div>
            </div>
            <div className={`flex border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
              <button
                onClick={() => setRefundConfirm(null)}
                data-testid="sret-refund-confirm-no"
                className={`flex-1 py-3 font-semibold text-sm rounded-bl-2xl transition-colors ${isDarkMode ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-700 hover:bg-slate-100'}`}
              >NO</button>
              <button
                onClick={async () => {
                  const m = refundConfirm.mode || 'Cash';
                  setRefundConfirm(null);
                  await handleSave(m);
                }}
                data-testid="sret-refund-confirm-yes"
                className="flex-1 py-3 font-bold text-sm rounded-br-2xl bg-gradient-to-br from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white"
              >YES, REFUND</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Currently unused stub kept for backward compatibility.
export default SaleReturnTab;
