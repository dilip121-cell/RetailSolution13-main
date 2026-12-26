// Performance → Supplier Compare: what was bought from each supplier and what
// of theirs was sold, in one period, across Purchase and CO Purchase.
import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { API } from '../App';

const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const clean = (v) => String(v || '').trim();
const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

const SupplierCompare = ({ isDarkMode }) => {
  const now = new Date();
  const [from, setFrom] = useState(`${now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1}-04-01`);
  const [to, setTo] = useState(day(now));
  const [supplier, setSupplier] = useState('');
  const [item, setItem] = useState('');
  const [data, setData] = useState(null);

  useEffect(() => {
    const paths = ['suppliers', 'co-suppliers', 'items', 'purchases', 'co-purchases', 'sales'];
    Promise.all(paths.map((p) => axios.get(`${API}/${p}`)))
      .then(([s, cs, i, p, cp, sl]) => setData({ suppliers: [...s.data, ...cs.data], items: i.data, purchases: p.data, co: cp.data, sales: sl.data }))
      .catch(() => toast.error('Could not load comparison data'));
  }, []);

  // One record per bought line, plus every live sold line traced to its lot by barcode.
  const { bought, sold } = useMemo(() => {
    if (!data) return { bought: [], sold: [] };
    const boughtLines = [];
    const lots = {};
    const add = (list, itemsKey, dateKey, source) => list.forEach((p) => (p[itemsKey] || []).forEach((it) => {
      const line = {
        supplier: clean(p.supplier), item: clean(it.item || it.name), brand: clean(it.brand), source,
        date: clean(p[dateKey] || p.created_at).slice(0, 10), qty: Number(it.qty || 0),
        cost: Number(it.qty || 0) * Number(it.purchase_price || 0),
      };
      boughtLines.push(line);
      (it.barcodes || []).forEach((b) => { (lots[b.code] = lots[b.code] || []).push({ ...line, left: 1 }); });
    }));
    add(data.purchases, 'ref_items', 'invoice_date', 'GST');
    add(data.co, 'items', 'date', 'CO');
    Object.values(lots).forEach((l) => l.sort((a, b) => a.date.localeCompare(b.date)));

    // Older stickers can share a code between suppliers: use the oldest lot first.
    const soldLines = [];
    [...data.sales].sort((a, b) => clean(a.created_at).localeCompare(clean(b.created_at))).forEach((s) => {
      const date = s.created_at ? day(new Date(s.created_at)) : clean(s.date).slice(0, 10);
      (s.items || []).forEach((it) => {
        if (it.returned || it.exchanged || it.source === 'carry') return;
        const qty = Number(it.qty || 1);
        const gross = Number(it.total ?? it.sell_price ?? 0);
        const queue = lots[it.barcode] || [];
        for (let n = 0; n < qty; n += 1) {
          const lot = queue.find((l) => l.left > 0) || queue[queue.length - 1];
          if (lot) lot.left -= 1;
          soldLines.push({
            supplier: lot?.supplier || 'Not linked', item: lot?.item || clean(it.item), brand: lot?.brand ?? clean(it.brand),
            date, qty: 1, value: gross / qty,
          });
        }
      });
    });
    return { bought: boughtLines, sold: soldLines };
  }, [data]);

  const { rows, total } = useMemo(() => {
    const keep = (l) => l.date >= from && l.date <= to && (!supplier || l.supplier === supplier)
      && (!item || l.item.toLowerCase() === item.toLowerCase());
    const map = new Map();
    const at = (l) => {
      const key = [l.supplier, l.item, l.brand].join('|').toLowerCase();
      if (!map.has(key)) map.set(key, { supplier: l.supplier, item: l.item, brand: l.brand, bought: 0, cost: 0, sold: 0, value: 0 });
      return map.get(key);
    };
    bought.filter(keep).forEach((l) => { const r = at(l); r.bought += l.qty; r.cost += l.cost; });
    sold.filter(keep).forEach((l) => { const r = at(l); r.sold += l.qty; r.value += l.value; });
    const list = [...map.values()].sort((a, b) => a.supplier.localeCompare(b.supplier) || a.item.localeCompare(b.item));
    const sum = list.reduce((t, r) => ({ bought: t.bought + r.bought, cost: t.cost + r.cost, sold: t.sold + r.sold, value: t.value + r.value }),
      { bought: 0, cost: 0, sold: 0, value: 0 });
    return { rows: list, total: sum };
  }, [bought, sold, from, to, supplier, item]);

  const uniq = (list) => [...new Set(list.map(clean).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const supplierNames = uniq((data?.suppliers || []).map((s) => s.name));
  const itemNames = uniq((data?.items || []).map((i) => i.name));
  const card = `rounded-2xl border p-4 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`;
  const input = `w-full px-3 py-2 rounded-lg border text-base ${isDarkMode ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-300'}`;
  const pick = (label, value, set, options, testid) => (
    <label className="text-sm font-semibold">{label}
      <select className={input} value={value} onChange={(e) => set(e.target.value)} data-testid={testid}>
        <option value="">All</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
  const rate = (r) => (r.bought ? `${Math.round((r.sold / r.bought) * 100)}%` : '–');
  const cells = (r) => (
    <>
      <td className="text-right">{r.bought}</td><td className="text-right">{money(r.cost)}</td>
      <td className="text-right">{r.sold}</td><td className="text-right">{money(r.value)}</td>
      <td className="text-right font-bold">{rate(r)}</td>
    </>
  );

  return (
    <div className="space-y-4" data-testid="supplier-compare">
      <div className={`${card} grid grid-cols-2 md:grid-cols-4 gap-3`}>
        <label className="text-sm font-semibold">From<input type="date" className={input} value={from} onChange={(e) => setFrom(e.target.value)} data-testid="cmp-from" /></label>
        <label className="text-sm font-semibold">To<input type="date" className={input} value={to} onChange={(e) => setTo(e.target.value)} data-testid="cmp-to" /></label>
        {pick('Supplier', supplier, setSupplier, supplierNames, 'cmp-supplier')}
        {pick('Item', item, setItem, itemNames, 'cmp-item')}
      </div>
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left border-b-2 border-slate-300">
              <th className="py-2">Supplier</th><th>Item</th><th>Brand</th>
              <th className="text-right">Bought qty</th><th className="text-right">Purchase cost</th>
              <th className="text-right">Sold qty</th><th className="text-right">Sales value</th><th className="text-right">Sold / bought</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.supplier}|${r.item}|${r.brand}`} className="border-b border-slate-200">
                <td className="py-2">{r.supplier}</td><td>{r.item}</td><td>{r.brand || '–'}</td>{cells(r)}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={8} className="text-center py-6">{data ? 'Nothing bought or sold for this choice.' : 'Loading…'}</td></tr>}
          </tbody>
          {rows.length > 0 && <tfoot><tr className="font-bold border-t-2 border-slate-400"><td className="py-2" colSpan={3}>Total</td>{cells(total)}</tr></tfoot>}
        </table>
        <p className="text-xs mt-3 opacity-70">
          Sold includes pieces bought before this period. Purchase cost is quantity × purchase price, before discount and tax. Sales value is before bill-level discounts.
        </p>
      </div>
    </div>
  );
};

export default SupplierCompare;
