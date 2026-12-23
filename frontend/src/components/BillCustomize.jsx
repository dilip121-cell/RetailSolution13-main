// Settings → Bill Design: every word and font on the printed bill, with a
// preview made by the same code that prints it.
import React, { useEffect, useRef } from 'react';
import { buildReceiptHtml, BILL_TEXT } from '../apps/billing/shared';

const FONTS = ['Arial Narrow', 'Arial', 'Calibri', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Times New Roman', 'Georgia', 'Courier New'];
const SIZES = [['salutation', 'Top line'], ['firm', 'Shop name'], ['address', 'Address'], ['title', 'Bill title'], ['meta', 'Bill no / date'],
  ['customer', 'Customer'], ['itemHeader', 'Column headings'], ['itemRow', 'Item rows'], ['partDesc', 'Item details'], ['partBc', 'Item barcode'],
  ['pay', 'Cash paid'], ['totals', 'Totals'], ['grandTotal', 'Grand total'], ['terms', 'Terms'], ['cashier', 'Cashier'], ['gstin', 'GSTIN']];
const BRAND = [['salutation', 'Top line'], ['firmName', 'Shop name'], ['addressLine', 'Address'], ['phone', 'Phone'], ['gstin', 'GSTIN'], ['cashierCode', 'Cashier code']];
const SAMPLE = {
  bill_no: 'MJ/26-27/00042', customer_name: 'Ravi', customer_phone: '9000000000', subtotal: 2498, discount: 248, total: 2250,
  items: [
    { item: 'JEANS', brand: 'LEVIS', colour: 'BLUE', size: '32', barcode: '1340501', qty: 1, mrp: 1399, sub_total: 1399, dis_rs: 140, preset_dis: 140, total: 1259, salesperson_number: 'ABC' },
    { item: 'SHIRT', colour: 'WHITE', size: '40', barcode: '1220703', qty: 1, mrp: 1099, sub_total: 1099, dis_rs: 108, preset_dis: 108, total: 991, salesperson_number: 'ABC' },
  ],
};

const BillCustomize = ({ draft, onChange }) => {
  const frame = useRef(null);
  const bill = draft.bill || {};
  const set = (section, key, value) => onChange(section, { ...draft[section], [key]: value });
  const nested = (group, key, value) => set('bill', group, { ...(bill[group] || {}), [key]: value });

  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!doc) return;
    doc.open();
    doc.write(buildReceiptHtml(SAMPLE, { settings: draft }).replace(/<script[\s\S]*?<\/script>/g, ''));
    doc.close();
  }, [draft]);

  const box = 'rounded-lg border border-slate-300 p-3 bg-white text-slate-900';
  const input = 'w-full px-2 py-1.5 rounded border border-slate-300 bg-white text-slate-900 text-sm';
  const label = 'block text-xs font-semibold text-slate-600 mb-0.5';
  const textField = (name, value, onValue, testid, placeholder = '') => (
    <label key={testid} className="block">
      <span className={label}>{name}</span>
      <input className={input} value={value} placeholder={placeholder} onChange={(e) => onValue(e.target.value)} data-testid={testid} />
    </label>
  );

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_470px] gap-4 items-start">
      <div className="space-y-3">
        <div className={box}>
          <h3 className="font-bold mb-2">Font</h3>
          <div className="grid grid-cols-2 gap-2">
            <label><span className={label}>Typeface</span>
              <select className={input} value={bill.fontFamily || 'Arial Narrow'} onChange={(e) => set('bill', 'fontFamily', e.target.value)} data-testid="bill-font-family">
                {FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </label>
            <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={!!bill.boldAll} onChange={(e) => set('bill', 'boldAll', e.target.checked)} /> Bold everything</label>
          </div>
          <h4 className="font-semibold text-sm mt-3 mb-1">Font sizes (points)</h4>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            {SIZES.map(([k, name]) => (
              <label key={k}><span className={label}>{name}</span>
                <input type="number" min="4" max="40" step="0.5" className={input} value={bill.fonts?.[k] ?? ''}
                  onChange={(e) => nested('fonts', k, e.target.value === '' ? undefined : Number(e.target.value))} data-testid={`bill-size-${k}`} />
              </label>
            ))}
          </div>
        </div>
        <div className={box}>
          <h3 className="font-bold mb-2">Shop details</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {BRAND.map(([k, name]) => textField(name, draft.branding?.[k] ?? '', (v) => set('branding', k, v), `bill-brand-${k}`))}
          </div>
        </div>
        <div className={box}>
          <h3 className="font-bold mb-2">Words on the bill</h3>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            {textField('Bill title', bill.title ?? '', (v) => set('bill', 'title', v), 'bill-title')}
            {textField('Exchange time', bill.exchangeWindow ?? '', (v) => set('bill', 'exchangeWindow', v), 'bill-exchange-window')}
            {Object.entries(BILL_TEXT).map(([k, [name, standard]]) => textField(name, bill.text?.[k] ?? standard, (v) => nested('text', k, v), `bill-text-${k}`))}
          </div>
          <label className="block mt-2"><span className={label}>Extra lines at the bottom (one per line)</span>
            <textarea rows={3} className={input} value={bill.footerNote || ''} onChange={(e) => set('bill', 'footerNote', e.target.value)} data-testid="bill-footer-note" />
          </label>
        </div>
      </div>
      <div className={`${box} xl:sticky xl:top-2`}>
        <h3 className="font-bold mb-2">Preview</h3>
        <iframe ref={frame} title="Bill preview" data-testid="bill-exact-preview" className="w-full h-[640px] border border-slate-200 bg-white" />
      </div>
    </div>
  );
};

export default BillCustomize;
