// A supplier's account from the first purchase: purchases, payments, returns
// and the running balance. kind: 'gst' (Purchase App) or 'co' (CO Purchase).
import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { API } from '../App';

const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dayOf = (r, key) => String(r[key] || r.invoice_date || r.date || r.created_at || '').slice(0, 10);
const shown = (d) => (d ? d.split('-').reverse().join('-') : '–');

const SupplierLedger = ({ kind, isDarkMode }) => {
  const co = kind === 'co';
  const [supplier, setSupplier] = useState('');
  const [data, setData] = useState(null);

  useEffect(() => {
    const paths = co
      ? ['co-suppliers', 'co-purchases', 'payments', 'co-grs', 'standalone-co-grs']
      : ['suppliers', 'purchases', 'payments', 'grs', 'standalone-grs'];
    Promise.all(paths.map((p) => axios.get(`${API}/${p}`)))
      .then(([s, p, pay, gr, own]) => setData({ suppliers: s.data, purchases: p.data, payments: pay.data, grs: gr.data, own: own.data }))
      .catch(() => toast.error('Could not load the ledger'));
  }, [co]);

  const rows = useMemo(() => {
    if (!data || !supplier) return [];
    const mine = (r) => String(r.supplier || '').trim() === supplier;
    const amount = (r) => (co ? Number(r.final_amount || 0) - Number(r.discount || 0) : Number(r.net || 0));
    const list = [];
    data.purchases.filter(mine).forEach((p) => list.push({
      date: dayOf(p, co ? 'date' : 'invoice_date'), order: 1, type: 'Purchase', ref: co ? p.challan : p.invoice_no, bought: amount(p), paid: 0,
    }));
    // A return pushed to the purchase app exists twice: count it once.
    const mirrored = new Set(data.own.map((g) => g.pushed_to_id).filter(Boolean));
    [...data.own, ...data.grs.filter((g) => !mirrored.has(g.id))].filter(mine).forEach((g) => list.push({
      date: dayOf(g, co ? 'date' : 'invoice_date'), order: 2, type: 'Goods return', ref: co ? g.challan : g.invoice_no, bought: 0, paid: amount(g),
    }));
    data.payments.filter((p) => mine(p) && (p.type === 'co_payment') === co).forEach((p) => list.push({
      date: dayOf(p, 'payment_date'), order: 3, type: `Payment${p.payment_mode ? ` · ${p.payment_mode}` : ''}`,
      ref: [p.invoice_no || p.challan, p.reference].filter(Boolean).join(' · '), bought: 0, paid: Number(p.amount || 0),
    }));
    let balance = 0;
    return list.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order)
      .map((r) => { balance += r.bought - r.paid; return { ...r, balance }; });
  }, [data, supplier, co]);

  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  const card = `rounded-2xl border p-4 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`;

  return (
    <div className={card} data-testid="supplier-ledger">
      <label className="text-sm font-semibold block max-w-md">Supplier
        <select value={supplier} onChange={(e) => setSupplier(e.target.value)} data-testid="ledger-supplier"
          className={`w-full px-3 py-2 rounded-lg border text-base ${isDarkMode ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-300'}`}>
          <option value="">Select supplier</option>
          {(data?.suppliers || []).map((s) => s.name).sort((a, b) => a.localeCompare(b)).map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      {supplier && (
        <table className="w-full text-sm mt-4">
          <thead><tr className="text-left border-b-2 border-slate-300">
            <th className="py-2">Date</th><th>Entry</th><th>Reference</th>
            <th className="text-right">Purchase</th><th className="text-right">Paid / returned</th><th className="text-right">Balance</th>
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-b border-slate-200">
                <td className="py-2">{shown(r.date)}</td><td>{r.type}</td><td>{r.ref || '–'}</td>
                <td className="text-right">{r.bought ? money(r.bought) : ''}</td>
                <td className="text-right">{r.paid ? money(r.paid) : ''}</td>
                <td className="text-right font-bold">{money(r.balance)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="text-center py-6">No entries for this supplier.</td></tr>}
          </tbody>
          {rows.length > 0 && (
            <tfoot><tr className="border-t-2 border-slate-400 font-bold text-base">
              <td className="py-2" colSpan={3}>Total · balance to pay</td>
              <td className="text-right">{money(sum('bought'))}</td><td className="text-right">{money(sum('paid'))}</td>
              <td className="text-right" data-testid="ledger-balance">{money(sum('bought') - sum('paid'))}</td>
            </tr></tfoot>
          )}
        </table>
      )}
    </div>
  );
};

export default SupplierLedger;
