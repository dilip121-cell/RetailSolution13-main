// Carryforward Stock: old stock from the previous software, loaded from JSON.
// Billing scans and deducts it; it never appears in Stock Report.
import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { API } from '../App';

// [our field, label, names it may have in the old file]
const FIELDS = [
  ['code', 'Barcode *', ['barcode', 'code', 'bar_code', 'barcodeno', 'sku']],
  ['qty', 'Quantity *', ['qty', 'quantity', 'stock', 'balance', 'closingqty', 'instock']],
  ['item', 'Item name', ['item', 'itemname', 'name', 'product', 'particulars']],
  ['brand', 'Brand', ['brand', 'brandname', 'company']],
  ['fit', 'Fit', ['fit', 'style', 'type']],
  ['colour', 'Colour', ['colour', 'color', 'shade']],
  ['size', 'Size', ['size']],
  ['mrp', 'MRP', ['mrp', 'sellingprice', 'saleprice', 'rate', 'price']],
  ['discount', 'Discount ₹', ['discount', 'sellingdiscount', 'salediscount', 'disc']],
];
const simple = (s) => String(s).toLowerCase().replace(/[^a-z0-9_]/g, '');

// the list of rows may be the whole file or sit under a key
const findRows = (json) => {
  if (Array.isArray(json)) return json;
  const lists = Object.values(json || {}).map(findRows).filter((l) => l.length);
  return lists.sort((a, b) => b.length - a.length)[0] || [];
};

// Files grouped by purchase bill (bill → ref_items → barcodes) become one row
// per barcode, counting only the pieces still in stock.
const flatten = (bills) => {
  if (!bills.some((b) => Array.isArray(b.ref_items))) return bills;
  const byCode = new Map();
  bills.forEach((bill) => (bill.ref_items || []).forEach((it) => (it.barcodes || []).forEach((b) => {
    if (b.status && b.status !== 'in_stock') return;
    if (!byCode.has(b.code)) {
      byCode.set(b.code, {
        barcode: b.code, qty: 0, item: it.item, brand: it.brand, fit: it.fit, colour: it.colour,
        size: b.size, mrp: it.selling_price, discount: it.selling_discount,
      });
    }
    byCode.get(b.code).qty += 1;
  })));
  return [...byCode.values()];
};

const CarryStockApp = ({ isDarkMode }) => {
  const [stock, setStock] = useState([]);
  const [source, setSource] = useState([]);
  const [map, setMap] = useState({});
  const [replace, setReplace] = useState(false);
  const [search, setSearch] = useState('');

  const load = () => axios.get(`${API}/carry-stock`).then((r) => setStock(r.data)).catch(() => toast.error('Could not load old stock'));
  useEffect(() => { load(); }, []);

  const keys = useMemo(() => [...new Set(source.slice(0, 200).flatMap((r) => Object.keys(r || {})))], [source]);
  const rows = useMemo(() => source.map((r) => Object.fromEntries(FIELDS.map(([f]) => [f, map[f] ? r[map[f]] : f === 'qty' && !map.qty ? 1 : '']))), [source, map]);

  // barcodes in the chosen file that are not loaded yet
  const missing = useMemo(() => {
    const have = new Set(stock.map((r) => r.code));
    return new Set(rows.filter((r) => Number(r.qty) > 0).map((r) => String(r.code ?? '').trim()).filter((c) => c && !have.has(c)));
  }, [rows, stock]);
  const already = new Set(rows.map((r) => String(r.code ?? '').trim()).filter(Boolean)).size - missing.size;

  const choose = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const list = flatten(findRows(JSON.parse((await file.text()).replace(/^\uFEFF/, ''))).filter((r) => r && typeof r === 'object'));
      if (!list.length) { toast.error('No list of items found in this file'); return; }
      const names = Object.keys(list[0]);
      const guess = {};
      FIELDS.forEach(([field, , aliases]) => {
        const hit = aliases.map((a) => names.find((n) => simple(n) === a || simple(n).replace(/_/g, '') === a)).find(Boolean);
        if (hit) guess[field] = hit;
      });
      setSource(list); setMap(guess);
    } catch { toast.error('This is not a valid JSON file'); }
  };

  const bring = async () => {
    if (replace && !window.confirm('Replace ALL old stock? Quantities already sold from it will be forgotten.')) return;
    try {
      const { data } = await axios.post(`${API}/carry-stock`, { rows, replace });
      toast.success(`${data.added} barcodes loaded${data.skipped ? `, ${data.skipped} already present and left unchanged` : ''}`);
      setSource([]); load();
    } catch (err) { toast.error(typeof err.response?.data?.detail === 'string' ? err.response.data.detail : 'Could not load the file'); }
  };

  const card = `rounded-2xl border p-4 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`;
  const shown = stock.filter((r) => !search || `${r.code} ${r.item} ${r.brand} ${r.size}`.toLowerCase().includes(search.toLowerCase()));
  const sum = (k) => stock.reduce((n, r) => n + Number(r[k] || 0), 0);

  return (
    <div className="flex flex-col gap-3" data-testid="carry-app">
      <div className={`${card} flex items-center gap-4 flex-wrap`}>
        <label className="px-5 py-2.5 rounded-lg bg-teal-700 text-white font-bold cursor-pointer">Upload JSON file
          <input type="file" accept=".json,application/json" className="hidden" onChange={choose} data-testid="carry-file" />
        </label>
        <b data-testid="carry-totals">Loaded {sum('qty')} · Sold {sum('qty') - sum('qty_left')} · Left {sum('qty_left')}</b>
        <input className="ml-auto px-3 py-2 rounded-lg border border-slate-300 text-slate-900" placeholder="Search barcode or item" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {source.length > 0 && (
        <div className={card}>
          <div className="font-bold mb-2">Check the columns · {source.length} rows found</div>
          <div className="grid grid-cols-3 md:grid-cols-5 gap-3">
            {FIELDS.map(([field, label]) => (
              <label key={field} className="text-sm font-semibold">{label}
                <select className="block w-full px-2 py-2 rounded-lg border border-slate-300 text-slate-900" value={map[field] || ''} onChange={(e) => setMap({ ...map, [field]: e.target.value })} data-testid={`carry-map-${field}`}>
                  <option value="">{field === 'qty' ? '1 per row' : 'Not in file'}</option>
                  {keys.map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </label>
            ))}
          </div>
          <table className="w-full text-sm mt-3">
            <thead><tr className="text-left border-b">{FIELDS.map(([f, l]) => <th key={f}>{l}</th>)}</tr></thead>
            <tbody>{rows.slice(0, 5).map((r, i) => <tr key={i} className="border-b border-slate-200">{FIELDS.map(([f]) => <td key={f}>{String(r[f] ?? '')}</td>)}</tr>)}</tbody>
          </table>
          {map.code && (
            <p className="mt-3 text-base font-bold" data-testid="carry-compare">
              {missing.size} missing barcode(s) will be added. {already} already loaded {replace ? 'will be REPLACED.' : 'will stay as they are.'}
            </p>
          )}
          <div className="flex items-center gap-4 mt-3">
            <button type="button" onClick={bring} disabled={!map.code || (!replace && !missing.size)} className="px-5 py-2.5 rounded-lg bg-indigo-600 text-white font-bold disabled:opacity-40" data-testid="carry-import">{replace ? 'Replace all old stock' : 'Add missing barcodes'}</button>
            <button type="button" onClick={() => setSource([])} className="px-4 py-2 rounded-lg border border-slate-300 font-bold">Cancel</button>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> Replace everything already loaded (not normally needed)</label>
          </div>
        </div>
      )}
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-sm">
          <thead><tr className="text-left border-b-2 border-slate-300"><th className="py-2">Barcode</th><th>Item</th><th>Brand</th><th>Fit</th><th>Colour</th><th>Size</th><th>MRP</th><th>Discount</th><th className="text-right">Loaded</th><th className="text-right">Left</th></tr></thead>
          <tbody>
            {shown.slice(0, 500).map((r) => (
              <tr key={r.code} className="border-b border-slate-200">
                <td className="py-1.5 font-mono">{r.code}</td><td>{r.item}</td><td>{r.brand}</td><td>{r.fit}</td><td>{r.colour}</td><td>{r.size}</td>
                <td>₹{r.mrp}</td><td>₹{r.discount}</td><td className="text-right">{r.qty}</td><td className="text-right font-bold">{r.qty_left}</td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={10} className="text-center py-6">No old stock loaded.</td></tr>}
          </tbody>
        </table>
        {shown.length > 500 && <p className="text-sm mt-2">Showing the first 500. Search to find others.</p>}
      </div>
    </div>
  );
};

export default CarryStockApp;
