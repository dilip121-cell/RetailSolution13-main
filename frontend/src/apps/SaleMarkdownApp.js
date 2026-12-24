// Sale: scan pieces, raise their discount or lower their MRP.
import React, { useRef, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { API } from '../App';
import BarcodeViewer from '../components/BarcodeViewer';

const SaleMarkdownApp = ({ isDarkMode }) => {
  const [code, setCode] = useState('');
  const [rows, setRows] = useState([]);
  const [all, setAll] = useState({ mrp: '', discount: '' });
  const [stickers, setStickers] = useState(null);
  const [busy, setBusy] = useState(false);
  const scan = useRef(null);

  const add = async (e) => {
    e.preventDefault();
    const value = code.trim();
    setCode('');
    if (!value) return;
    if (rows.some((r) => r.code === value)) { // scanned again: one more piece
      setRows((list) => list.map((r) => (r.code === value ? { ...r, qty: Math.min(r.in_stock, r.qty + 1) } : r)));
      return;
    }
    try {
      const { data } = await axios.get(`${API}/sale-markdown/${encodeURIComponent(value)}`);
      setRows((list) => (list.some((r) => r.code === value) ? list : [...list, { ...data, qty: 1, newMrp: data.mrp, newDiscount: data.discount }]));
    } catch (err) { toast.error(err.response?.data?.detail || 'Barcode not found'); }
  };

  const set = (i, key, value) => setRows((list) => list.map((r, n) => (n === i ? { ...r, [key]: value } : r)));
  const applyAll = () => setRows((list) => list.map((r) => ({
    ...r, newMrp: all.mrp === '' ? r.newMrp : all.mrp, newDiscount: all.discount === '' ? r.newDiscount : all.discount,
  })));
  const mrpChanged = (r) => Number(r.newMrp) < r.mrp;

  const save = async () => {
    const relabel = rows.filter(mrpChanged).reduce((n, r) => n + Number(r.qty), 0);
    if (!window.confirm(`Put ${rows.length} barcode(s) on sale?${relabel ? ` ${relabel} new sticker(s) will be needed.` : ''} This cannot be undone here.`)) return;
    setBusy(true);
    try {
      const { data } = await axios.post(`${API}/sale-markdown`, {
        changes: rows.map((r) => ({ code: r.code, qty: Number(r.qty) || 1, mrp: Number(r.newMrp), discount: Number(r.newDiscount) || 0 })),
      });
      toast.success('Sale prices saved');
      setRows([]);
      if (data.stickers.length) setStickers({ invoice_no: 'SALE', supplier: 'Sale stickers', ref_items: data.stickers });
    } catch (err) {
      const detail = err.response?.data?.detail;
      toast.error(typeof detail === 'string' ? detail : 'Could not save');
    } finally { setBusy(false); }
  };

  const card = `rounded-2xl border p-4 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`;
  const input = `px-3 py-2 rounded-lg border text-lg font-bold ${isDarkMode ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-300'}`;

  return (
    <div className="flex flex-col gap-3" data-testid="sale-app">
      <form onSubmit={add} className={card}>
        <input ref={scan} autoFocus value={code} onChange={(e) => setCode(e.target.value)} className={`${input} w-full`}
          placeholder="Scan or type a barcode, then Enter" data-testid="sale-scan" />
      </form>
      <div className={`${card} flex items-end gap-3 flex-wrap`}>
        <label className="text-sm font-semibold">New MRP ₹<input type="number" min="0" className={`${input} block w-40`} value={all.mrp} onChange={(e) => setAll({ ...all, mrp: e.target.value })} data-testid="sale-all-mrp" /></label>
        <label className="text-sm font-semibold">Discount ₹ per piece<input type="number" min="0" className={`${input} block w-40`} value={all.discount} onChange={(e) => setAll({ ...all, discount: e.target.value })} data-testid="sale-all-discount" /></label>
        <button type="button" onClick={applyAll} disabled={!rows.length} className="px-5 py-2.5 rounded-lg bg-slate-700 text-white font-bold disabled:opacity-40" data-testid="sale-apply-all">Apply to all items</button>
        <span className="text-sm opacity-75">Leave a box empty to keep each item’s own figure.</span>
      </div>
      <div className={`${card} overflow-x-auto`}>
        <table className="w-full text-base">
          <thead><tr className="text-left border-b-2 border-slate-300 text-sm">
            <th className="py-2">Barcode</th><th>Item</th><th>Size</th><th>In stock</th><th>MRP</th><th>Discount</th>
            <th>New MRP</th><th>New discount</th><th>Pieces</th><th>Sale price</th><th />
          </tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.code} className="border-b border-slate-200">
                <td className="py-2 font-mono">{r.code}</td><td className="font-bold">{r.dp ? 'DP/' : ''}{r.item}<span className="font-normal text-sm"> {r.brand}</span></td>
                <td>{r.size || '–'}</td><td>{r.in_stock}</td><td>₹{r.mrp}</td><td>₹{r.discount}</td>
                <td><input type="number" min="0" max={r.mrp} className={`${input} w-28`} value={r.newMrp} onChange={(e) => set(i, 'newMrp', e.target.value)} data-testid={`sale-mrp-${i}`} /></td>
                <td><input type="number" min="0" className={`${input} w-28`} value={r.newDiscount} onChange={(e) => set(i, 'newDiscount', e.target.value)} data-testid={`sale-discount-${i}`} /></td>
                <td>{mrpChanged(r)
                  ? <input type="number" min="1" max={r.in_stock} className={`${input} w-20`} value={r.qty} onChange={(e) => set(i, 'qty', e.target.value)} data-testid={`sale-qty-${i}`} />
                  : <span className="text-sm">All {r.in_stock}</span>}</td>
                <td className="font-extrabold">₹{(Number(r.newMrp) - Number(r.newDiscount || 0)).toFixed(0)}<div className="text-xs font-normal">{mrpChanged(r) ? 'New sticker' : 'Same sticker'}</div></td>
                <td><button type="button" onClick={() => setRows((l) => l.filter((_, n) => n !== i))} title="Remove"><Trash2 className="w-5 h-5 text-rose-600" /></button></td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={11} className="text-center py-8">Scan the items you want to put on sale.</td></tr>}
          </tbody>
        </table>
        <div className="text-right mt-3">
          <button type="button" onClick={save} disabled={!rows.length || busy} data-testid="sale-save" className="px-8 py-3 rounded-xl bg-rose-600 text-white text-lg font-bold disabled:opacity-40">Save sale prices</button>
        </div>
      </div>
      {stickers && <BarcodeViewer open onClose={() => setStickers(null)} purchase={stickers} source="purchase" isDarkMode={isDarkMode} autoPrint />}
    </div>
  );
};

export default SaleMarkdownApp;
