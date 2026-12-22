// Live bill preview used inside Settings → Bill Design. Renders a scaled
// HTML representation of the actual receipt with the firm + paper + font
// values from the in-progress settings draft, so changes the shopkeeper
// makes in the inline editors are visible instantly without having to
// print a real bill.
import React, { useMemo } from 'react';
import { getPaperDims } from '../utils/settings';

const SAMPLE_SALE = {
  bill_no: '2026-27/CA-766',
  date: '16-06-2026',
  created_at: new Date().toISOString(),
  items: [
    {
      item: 'JEANS', size: '34', barcode: '14572007',
      qty: 1, salesperson_number: '3',
      mrp: 1399, sub_total: 1399, dis_pct: 10, dis_rs: 140, preset_dis: 140, total: 1259,
    },
  ],
  subtotal: 1399,
  total: 1200,
  mrp_total: 1399,
  discount: 199,
};

const fmt = (n) => Number(n || 0).toFixed(2);

// Returns the printable sheet dims (mm) AFTER applying the 6mm shrink that
// the actual receipt template uses. This way the preview pixel-matches what
// will physically print on the roll. Roll printers (height=null) get a
// sensible on-screen default of 200mm so the preview is still readable.
const paperDims = (settings) => {
  const d = getPaperDims(settings || {});
  return {
    w: d.slipW,
    h: d.slipH ?? Math.max(d.slipW + 30, 140), // sensible fallback for roll/auto
    rawW: d.rawW,
    rawH: d.rawH ?? null,
    isFixed: d.isFixedSheet,
  };
};

const BillPreview = ({ settings, returnMode = false, scale = 2.6 }) => {
  const { branding = {}, bill = {} } = settings || {};
  const fonts = bill.fonts || {};
  const dims = paperDims(settings);
  const title = returnMode ? 'SALE RETURN BILL' : (bill.title || 'BILL OF SUPPLY');

  const f = useMemo(() => ({
    salutation: fonts.salutation ?? 10,
    firm:       fonts.firm       ?? 22,
    address:    fonts.address    ?? 9,
    title:      fonts.title      ?? 13,
    meta:       fonts.meta       ?? 11,
    itemHeader: fonts.itemHeader ?? 10,
    itemRow:    fonts.itemRow    ?? 11,
    partBc:     fonts.partBc     ?? 9,
    pay:        fonts.pay        ?? 11,
    totals:     fonts.totals     ?? 11,
    grandTotal: fonts.grandTotal ?? 12,
    terms:      fonts.terms      ?? 8.5,
    cashier:    fonts.cashier    ?? 9.5,
    gstin:      fonts.gstin      ?? 10,
  }), [fonts]);

  const item = SAMPLE_SALE.items[0];
  const totalQty = SAMPLE_SALE.items.reduce((s, it) => s + Number(it.qty || 0), 0);

  // mm → px @ 96dpi = 3.7795; we scale up so the page is readable on screen.
  const mmToPx = 3.7795275591 * scale;

  const sheetStyle = {
    width: `${dims.w * mmToPx}px`,
    minHeight: `${dims.h * mmToPx}px`,
    background: '#fff',
    color: '#000',
    fontFamily: 'Arial Narrow, Arial, Helvetica, sans-serif',
    border: '1.5px solid #000',
    boxShadow: '0 18px 38px -8px rgba(0,0,0,0.18)',
    display: 'flex',
    flexDirection: 'column',
    padding: 0,
    overflow: 'hidden',
  };

  // All inner font sizes scale together so the preview matches the printed
  // proportions on the chosen paper.
  const ptScale = scale * 1.05;
  const pt = (n) => `${n * ptScale}pt`;

  // Ruler-style annotation that shows the EXACT printable mm the receipt
  // will occupy after the 6mm safety inset — so the shopkeeper can tune
  // fonts without burning a paper roll on test prints.
  const dimLabelStyle = {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    fontSize: 11,
    fontWeight: 700,
    color: '#0f172a',
    background: '#facc15',
    padding: '2px 8px',
    borderRadius: 4,
    letterSpacing: 0.3,
    whiteSpace: 'nowrap',
    boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
  };
  const rulerLine = {
    background: '#facc15',
    flex: 1,
  };

  return (
    <div className="overflow-auto">
      <div style={{ display: 'inline-block' }}>
        {/* Top ruler — width */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 6 }}>
          <div style={{ ...rulerLine, height: 2 }} />
          <div style={dimLabelStyle} data-testid="bill-preview-dim-width">
            {dims.w} mm wide
            <span style={{ opacity: 0.7, marginLeft: 4 }}>
              (paper {dims.rawW}mm − 6mm inset)
            </span>
          </div>          <div style={{ ...rulerLine, height: 2 }} />
        </div>
        <div style={{ display: 'flex', alignItems: 'stretch', gap: 6 }}>
          <div style={sheetStyle}>
        {/* Header */}
        <div style={{ textAlign: 'center', borderBottom: '1.5px solid #000', padding: '4px 4px 3px' }}>
          <div style={{ fontSize: pt(f.salutation), letterSpacing: '1px' }}>{branding.salutation || '|| SHREE ||'}</div>
          <div style={{ fontSize: pt(f.firm), fontWeight: 900, letterSpacing: '1px', margin: '1px 0', lineHeight: 1.05 }}>{branding.firmName || 'M. J. COLLECTION'}</div>
          <div style={{ fontSize: pt(f.address) }}>
            {branding.addressLine || ''}{branding.phone ? ` TEL : ${branding.phone}` : ''}
          </div>
        </div>
        {/* Bill meta */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', borderBottom: '1.5px solid #000' }}>
          <div style={{ padding: '6px 6px', borderRight: '1.5px solid #000', display: 'flex', alignItems: 'center', fontWeight: 900, fontSize: pt(f.title) }}>
            {title}
          </div>
          <div style={{ padding: '5px 6px', fontSize: pt(f.meta), display: 'flex', flexDirection: 'column', gap: '1px' }}>
            <div><b>BILL NO :</b> {SAMPLE_SALE.bill_no}</div>
            <div><b>DATE :</b> {SAMPLE_SALE.date}</div>
          </div>
        </div>
        {/* Items */}
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {['SR', 'PARTICULARS', 'QTY', ...(bill.showSPColumn ? ['SP'] : []), 'RATE', 'AMOUNT'].map((h, i, arr) => (
                <th
                  key={h}
                  style={{
                    borderBottom: '1px solid #000',
                    borderRight: i === arr.length - 1 ? 'none' : '1px solid #000',
                    padding: '5px 3px',
                    fontSize: pt(f.itemHeader),
                    fontWeight: 800,
                    textAlign: 'center',
                  }}
                >{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={{ borderRight: '1px solid #000', padding: '5px 4px', fontSize: pt(f.itemRow), textAlign: 'center', width: '7%' }}>1</td>
              <td style={{ borderRight: '1px solid #000', padding: '5px 4px', fontSize: pt(f.itemRow), width: '38%' }}>
                <div style={{ whiteSpace: 'nowrap' }}><b>{item.item}</b> {item.size}</div>
                <div style={{ fontSize: pt(f.partBc), letterSpacing: '1px' }}>{item.barcode}</div>
              </td>
              <td style={{ borderRight: '1px solid #000', padding: '5px 4px', fontSize: pt(f.itemRow), textAlign: 'center', width: '9%' }}>{item.qty}</td>
              {bill.showSPColumn && (
                <td style={{ borderRight: '1px solid #000', padding: '5px 4px', fontSize: pt(f.itemRow), textAlign: 'center', width: '9%' }}>{item.salesperson_number}</td>
              )}
              <td style={{ borderRight: '1px solid #000', padding: '5px 4px', fontSize: pt(f.itemRow), textAlign: 'right', width: '17%' }}>{fmt(item.mrp)}</td>
              <td style={{ padding: '5px 4px', fontSize: pt(f.itemRow), textAlign: 'right', width: '20%', fontWeight: 700 }}>
                <div>{fmt(item.total)}</div>
                <div style={{ fontSize: pt(Math.max(f.partBc - 0.5, 8)), fontWeight: 600 }}>{item.dis_pct}%-{fmt(item.dis_rs)}</div>
              </td>
            </tr>
          </tbody>
        </table>
        {/* Spacer */}
        <div style={{ flex: '1 1 auto', minHeight: 24, borderTop: '1.5px solid #000', borderBottom: '1.5px solid #000' }} />
        {/* Totals */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 0.35fr 1fr', borderBottom: '1.5px solid #000' }}>
          <div style={{ padding: '5px', borderRight: '1.5px solid #000', fontSize: pt(f.pay) }}>
            {returnMode ? 'Cash Refund:' : 'Cash Paid:'} <b>{fmt(SAMPLE_SALE.total)}</b>
          </div>
          <div style={{ borderRight: '1.5px solid #000', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'center', padding: '5px 0', fontSize: pt(f.totals), fontWeight: 700 }}>
            <div>{totalQty}</div>
            <div>{totalQty}</div>
          </div>
          <div style={{ padding: '3px 5px', fontSize: pt(f.totals) }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>MRP TOTAL:</span><b>{fmt(SAMPLE_SALE.mrp_total)}</b></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>DISCOUNT:</span><b>{fmt(item.preset_dis)}</b></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>EXT. DIS:</span><b>{fmt(SAMPLE_SALE.discount - item.preset_dis)}</b></div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span>TOT. DIS:</span><b>{fmt(SAMPLE_SALE.discount)}</b></div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: pt(f.grandTotal) }}><span>G.TOTAL:</span><b>{fmt(SAMPLE_SALE.total)}</b></div>
          </div>
        </div>
        {/* Footer */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', fontSize: pt(f.terms) }}>
          <div style={{ padding: 5, borderRight: '1.5px solid #000' }}>
            {bill.showCompositTaxPayer && <div>COMPOSIT TAX PAYER</div>}
            {bill.showGoodsNotTaken && <div>GOODS ONCE SOLD WILL NOT BE TAKEN BACK.</div>}
            {bill.showExchangeNote && <div>NO EXCHANGE WITHOUT BARCODE LABELS &amp; BILL.</div>}
            {bill.exchangeWindow && <div>EXCHANGE TIME {bill.exchangeWindow}</div>}
            {bill.footerNote && <div>{bill.footerNote}</div>}
          </div>
          <div style={{ padding: 5, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'space-between', gap: 3 }}>
            <div style={{ width: '100%', textAlign: 'right' }}>
              <div style={{
                display: 'inline-block',
                background: 'repeating-linear-gradient(90deg, #000 0, #000 2px, transparent 2px, transparent 4px)',
                height: 14 * scale,
                width: '100%',
              }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', fontSize: pt(f.cashier), fontWeight: 700, letterSpacing: '0.5px' }}>
              <span>{branding.cashierCode || ''}</span><span>CASHIER</span>
            </div>
            {branding.gstin && (
              <div style={{ width: '100%', textAlign: 'right', fontWeight: 800, fontSize: pt(f.gstin), letterSpacing: '0.5px' }}>
                GSTIN: {branding.gstin}
              </div>
            )}
          </div>
        </div>
      </div>
      {/* Right ruler — height (only shown for fixed-height presets) */}
      {dims.isFixed && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, paddingLeft: 4 }}>
          <div style={{ ...rulerLine, width: 2, flex: 1 }} />
          <div style={{ ...dimLabelStyle, writingMode: 'vertical-rl', textOrientation: 'mixed', padding: '8px 2px' }} data-testid="bill-preview-dim-height">
            {dims.h} mm tall <span style={{ opacity: 0.7 }}>(paper {dims.rawH}mm − 6mm)</span>
          </div>
          <div style={{ ...rulerLine, width: 2, flex: 1 }} />
        </div>
      )}
        </div>
        {/* Bottom paper-info chip */}
        <div style={{ marginTop: 8, textAlign: 'center', fontSize: 11, color: '#475569' }}>
          Printable area shown above (after the 6 mm safety inset) — use it to dial in
          font sizes from the inline editors on the left.
        </div>
      </div>
    </div>
  );
};

export default BillPreview;
