// Shared helpers + tiny components for the Billing App tabs
import JsBarcode from 'jsbarcode';
import { previewAndPrint } from '../../utils/printPreview';
import React from 'react';
import { toast } from 'sonner';
import { X } from 'lucide-react';
import { getSettings, getPaperDims, getSlipPositionCSS } from '../../utils/settings';

// ==================== HELPERS ====================
// Contrast-tuned palette: darker bg + stronger borders on light, brighter
// text + denser bg on dark — gives every billing tab cleaner read on
// retail-shop monitors (often glossy / glare-prone).
const cardBg = (dark) => dark ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-300';
const inputBg = (dark) =>
  dark
    ? 'bg-slate-900 border-slate-500 text-white placeholder-slate-400'
    : 'bg-white border-slate-400 text-slate-900 placeholder-slate-500';
const textMain = (dark) => dark ? 'text-white' : 'text-slate-900';
const textSub = (dark) => dark ? 'text-slate-300' : 'text-slate-700';
const fmt = (n) => `₹${Number(n || 0).toFixed(2)}`;


const FooterRow = ({ label, value, palette, bold, testid }) => (
  <div className="grid grid-cols-3 items-center py-1 border-t border-current/10 first:border-t-0">
    <div className={`text-[11px] col-span-1 ${palette.label}`}>{label}</div>
    <div className={`col-span-2 px-2 py-1 rounded ${palette.input} text-right ${bold ? 'font-bold text-base' : 'text-sm'}`} data-testid={testid}>{value}</div>
  </div>
);

const Stat = ({ label, value, isDarkMode, tone, big }) => {
  const toneCls = tone === 'emerald'
    ? 'text-emerald-500'
    : tone === 'rose'
    ? 'text-rose-500'
    : isDarkMode ? 'text-white' : 'text-gray-900';
  return (
    <div className={`p-3 rounded-lg border ${cardBg(isDarkMode)}`}>
      <div className={`text-xs ${textSub(isDarkMode)}`}>{label}</div>
      <div className={`${big ? 'text-2xl' : 'text-lg'} font-semibold ${toneCls}`}>{value}</div>
    </div>
  );
};

// ==================== RECEIPT PRINT ====================
// Design modeled on the M. J. Collection bill the cashier uses today —
// header (salutation + firm + address), boxed BILL OF SUPPLY + Bill No/Date,
// itemized table (SR | PARTICULARS | QTY | SP | RATE | AMOUNT) with the
// per-line discount printed just below the amount, a totals block on the
// right side of the footer (SUB TOT / TOTAL / MRP TOT / TOT DIS / G.TOTAL),
// "Cash Paid:" on the left, and a thin footer strip with the composit-tax
// note + bill-no barcode + cashier code + GSTIN. All firm details + flags
// come from `getSettings()`; "Sale Return" bills set `returnMode=true` so
// the title swaps to "SALE RETURN BILL" and amounts print as negatives.
const escapeHtml = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const _settings = () => getSettings();

// Every printed word the shopkeeper can change: key: [name in Settings, default].
const BILL_TEXT = {
  salute_extra: ['Line under address', ''],
  sr: ['Column: serial', 'SR'],
  particulars: ['Column: item', 'PARTICULARS'],
  qty: ['Column: quantity', 'QTY'],
  sp: ['Column: salesperson', 'SP'],
  rate: ['Column: rate', 'RATE'],
  amount: ['Column: amount', 'AMOUNT'],
  billNo: ['Bill number', 'BILL NO'],
  date: ['Date', 'DATE'],
  mrpTotal: ['MRP total', 'MRP TOTAL'],
  discount: ['Discount', 'DISCOUNT'],
  extDis: ['Extra discount', 'EXT. DIS'],
  totDis: ['Total discount', 'TOT. DIS'],
  gTotal: ['Grand total', 'G.TOTAL'],
  cashPaid: ['Cash paid', 'Cash Paid'],
  composit: ['Terms line 1', 'COMPOSIT TAX PAYER'],
  goods: ['Terms line 2', 'GOODS ONCE SOLD WILL NOT BE TAKEN BACK.'],
  exchange: ['Terms line 3', 'NO EXCHANGE WITHOUT BARCODE LABELS & BILL.'],
  exchangeTime: ['Exchange time label', 'EXCHANGE TIME'],
  cashier: ['Cashier label', 'CASHIER'],
  gstin: ['GSTIN label', 'GSTIN'],
};

const buildReceiptHtml = (sale, { returnMode = false, perPage = 5, settings } = {}) => {
  const s = settings || _settings();
  const tx = (k) => escapeHtml(s.bill?.text?.[k] ?? BILL_TEXT[k][1]);
  const fontName = String(s.bill?.fontFamily || 'Arial Narrow').replace(/[^\w ]/g, '');
  const sign = returnMode ? -1 : 1;
  const title = returnMode ? 'SALE RETURN BILL' : (s.bill?.title || 'BILL OF SUPPLY');
  const fmtN = (n) => Number(n || 0).toFixed(2);

  // Build item rows. Each line shows item-size + barcode underneath in
  // PARTICULARS, and the discount on a second AMOUNT line. Implemented as
  // a helper so we can paginate (5 items per printed page → multi-page
  // bills carry forward sub-totals onto the final sheet).
  const lines = (sale.items || []);
  const buildRowHtml = (it, idxOnPage) => {
    const item = it.item || it.item_name || '';
    const brand = it.brand || '';
    const fit = it.fit || '';
    const colour = it.colour || it.color || '';
    const size = it.size ? `${it.size}` : '';
    const bc = it.barcode || '';
    const qty = Number(it.qty || 1) * sign;
    const spRaw = (it.salesperson_number || it.salesperson || '').trim();
    const spInitials = spRaw ? spRaw[0].toUpperCase() : '';
    const rate = Number(it.mrp || it.rate || 0);
    const lineSubtotal = Number(it.sub_total || rate * Math.abs(qty)) * sign;
    const discRs = Number(it.dis_rs || it.selling_discount_rs || 0);
    const amount = Number(it.total || (lineSubtotal - discRs)) * sign;
    const discLabel = discRs > 0 ? fmtN(discRs) : '';
    const descBits = [brand, fit, colour, size].filter(Boolean);
    const desc = descBits.join(' ');
    return `
      <tr class="item">
        <td class="sr">${idxOnPage}</td>
        <td class="part">
          <div class="part-line"><span class="part-main">${escapeHtml(item)}</span>${desc ? ` <span class="part-desc">${escapeHtml(desc)}</span>` : ''}</div>
          ${bc ? `<div class="part-bc">${escapeHtml(bc)}</div>` : ''}
        </td>
        <td class="qty">${qty}</td>
        ${s.bill?.showSPColumn ? `<td class="sp">${escapeHtml(spInitials || '')}</td>` : ''}
        <td class="rate">${fmtN(rate * sign)}</td>
        <td class="amount">
          <div>${fmtN(amount)}</div>
          ${discLabel ? `<div class="disc">${escapeHtml(discLabel)}</div>` : ''}
        </td>
      </tr>`;
  };

  // Five items per page is the user-fixed limit (matches the 106×146 mm
  // slip's printable area). Long bills paginate and the final sheet
  // accumulates SUB TOT / TOT DIS / G.TOTAL across every page.
  const ITEMS_PER_PAGE = perPage;
  const pageChunks = [];
  for (let i = 0; i < lines.length; i += ITEMS_PER_PAGE) {
    pageChunks.push(lines.slice(i, i + ITEMS_PER_PAGE));
  }
  if (pageChunks.length === 0) pageChunks.push([]); // empty bill safety

  const totalQty = lines.reduce((t, it) => t + Number(it.qty || 1), 0) * sign;
  const subTot = Number(sale.subtotal || lines.reduce((t, it) => t + Number(it.sub_total || it.mrp || 0), 0)) * sign;
  const total = Number(sale.total || 0) * sign;
  const mrpTot = Number(sale.mrp_total || lines.reduce((t, it) => t + Number(it.mrp || it.rate || 0), 0)) * sign;
  const totDis = Number(sale.discount || lines.reduce((t, it) => t + Number(it.dis_rs || it.selling_discount_rs || 0), 0)) * sign;
  const grand = Number(sale.total || subTot - totDis);
  // Cash-refund (printed on regular sale bills only) — comes from the
  // return-adjustment carried over from the Sale Return tab when its value
  // exceeded the newly scanned merchandise. We surface it as a dedicated
  // "CASH REFUND" line so the customer's receipt clearly says how much
  // cash was handed back, even though the grand total itself is negative.
  const cashRefund = Math.abs(Number(sale.cash_refund || 0));
  // Loyalty redemption — when the customer redeemed points on this bill we
  // print an extra "RED PTS" row (rupee value of the redemption, shown as a
  // negative deduction) and an "F.TOTAL" row beneath it (net cash the
  // customer actually pays). Both are derived from the sale payload so the
  // print stays consistent with what the cashier saw on screen.
  const pointsRedeemed = Number(sale.points_redeemed || 0);
  const redeemValuePerPt = Number(sale.redeem_value || 1) || 1;
  const redeemRupees = pointsRedeemed > 0
    ? (Number(sale.redeem_rupees || 0) || (pointsRedeemed * redeemValuePerPt))
    : 0;

  // Bill number block (for return bills, fall back to the parent bill).
  const billNo = sale.bill_no || sale.id || '—';
  let billDate = sale.date || '';
  try {
    const d = new Date(sale.created_at || sale.date || Date.now());
    if (!Number.isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yyyy = d.getFullYear();
      const hh = String(d.getHours() % 12 || 12).padStart(2, '0');
      const mi = String(d.getMinutes()).padStart(2, '0');
      const ss = String(d.getSeconds()).padStart(2, '0');
      const ampm = d.getHours() >= 12 ? 'PM' : 'AM';
      billDate = `${dd}-${mm}-${yyyy}<br/>${hh}:${mi}:${ss} ${ampm}`;
    }
  } catch { /* keep raw date */ }

  // Shrink the printable sheet by 6mm in both length and breadth (3mm
  // inset all round) so the outer borders never sit on the physical paper
  // edge — the cashier can now see the box cleanly framed inside the
  // slip. Applied to bill, salary slip and GR slip.
  const dimsResolved = getPaperDims(s);
  const paperWidth = `${dimsResolved.slipW}mm`;
  const paperHeight = dimsResolved.slipH ? `${dimsResolved.slipH}mm` : 'auto';
  // Keep the original "anchored top-centre of A4" position the cashier
  // is used to. Each slip is just a centred block on the A4 page (margin
  // 0 auto), with the physical paper height enforced via min-height so
  // the totals always sit at the bottom of the slip.
  // Per-section font sizes — driven by Settings.bill.fonts so the shopkeeper
  // can tune each element from the live preview without code changes.
  // The defaults below are tuned for the 106×146 mm slip: everything
  // needs to fit comfortably without horizontal clipping.
  const isCompact = s.bill?.paperWidth === '106x146';
  const f = s.bill?.fonts || {};
  const fs = {
    salutation: f.salutation ?? (isCompact ? 6.5 : 10),
    firm: f.firm ?? (isCompact ? 13 : 22),
    address: f.address ?? (isCompact ? 6.5 : 9),
    title: f.title ?? (isCompact ? 9 : 13),
    meta: f.meta ?? (isCompact ? 7.5 : 11),
    itemHeader: f.itemHeader ?? (isCompact ? 7 : 10),
    itemRow: f.itemRow ?? (isCompact ? 7.5 : 11),
    partBc: f.partBc ?? (isCompact ? 6 : 9),
    partDesc: f.partDesc ?? (isCompact ? 6 : 8.5),
    pay: f.pay ?? (isCompact ? 7.5 : 11),
    totals: f.totals ?? (isCompact ? 7.5 : 11),
    grandTotal: f.grandTotal ?? (isCompact ? 9 : 12),
    terms: f.terms ?? (isCompact ? 5.5 : 8.5),
    cashier: f.cashier ?? (isCompact ? 6.5 : 9.5),
    gstin: f.gstin ?? (isCompact ? 7 : 10),
    customer: f.customer ?? (isCompact ? 7.5 : 10.5),
  };
  // Customer-name line printed below "BILL OF SUPPLY". Hidden when no name.
  const custName = (sale.customer_name || '').trim();
  const custPhone = (sale.customer_phone || '').trim();
  // Layout knobs (border thickness, padding etc.) — fully editable from
  // Settings → Bill → "Layout & Borders".
  const lay = s.bill?.layout || {};
  const bw = Number(lay.borderThickness ?? 1.5);   // outer / section borders
  const ibw = Number(lay.borderInnerThickness ?? 1); // table cell borders
  const padHead = Number(lay.headPadding ?? 3);
  const padMeta = Number(lay.metaPadding ?? 5);
  const padCellY = Number(lay.cellPaddingY ?? 3);
  const padCellX = Number(lay.cellPaddingX ?? 4);
  const sectionGapMm = Number(lay.sectionGap ?? 0);
  // Visibility flags — let shopkeeper hide entire sections from the slip.
  const showSalutation = s.bill?.showSalutation !== false;
  const showAddressLine = s.bill?.showAddressLine !== false;
  const showCustomerOnBill = s.bill?.showCustomerOnBill !== false;
  const showGSTIN = s.bill?.showGSTIN !== false;

  return `
<html><head><title>&nbsp;</title>
<style>
  *{box-sizing:border-box}
  html,body{font-family:'${fontName}',Arial,sans-serif;color:#000;margin:0;padding:0;}
  body{${getSlipPositionCSS(s, dimsResolved).bodyCss}}
  .sheet{width:${paperWidth};${paperHeight !== 'auto' ? `min-height:${paperHeight};` : ''}${getSlipPositionCSS(s, dimsResolved).sheetMarginCss}display:inline-flex;flex-direction:column;vertical-align:top;text-align:left;}
  .head{text-align:center;border:${bw}px solid #000;border-bottom:none;padding:${padHead}px ${padHead+1}px ${padHead}px;}
  .salute{font-size:${fs.salutation}pt;letter-spacing:1px;}
  .firm{font-size:${fs.firm}pt;font-weight:900;letter-spacing:1px;margin:1px 0;}
  .addr{font-size:${fs.address}pt;font-weight:600;letter-spacing:0.3px;margin-top:1px;}
  .meta{display:grid;grid-template-columns:1fr 1.2fr;border:${bw}px solid #000;${sectionGapMm > 0 ? `margin-top:${sectionGapMm}mm;` : ''}}
  .meta .left{padding:${padMeta}px ${padMeta+1}px;border-right:${bw}px solid #000;display:flex;flex-direction:column;justify-content:center;font-weight:900;font-size:${fs.title}pt;}
  .meta .left .title{font-weight:900;letter-spacing:0.5px;}
  .meta .left .cust{font-weight:700;font-size:${fs.customer}pt;letter-spacing:0.3px;margin-top:3px;text-transform:uppercase;}
  .meta .left .cust-ph{font-weight:600;font-size:${Math.max(fs.customer - 1.5, 7)}pt;opacity:0.85;}
  .meta .right{padding:${padMeta-1}px ${padMeta+1}px;font-size:${fs.meta}pt;display:flex;flex-direction:column;gap:1px;}
  .meta .right b{font-weight:800;}
  table.items{table-layout:fixed;width:100%;border-collapse:collapse;border:${bw}px solid #000;${sectionGapMm > 0 ? `margin-top:${sectionGapMm}mm;` : 'border-top:none;'}}
  table.items thead{display:table-header-group;}
  table.items thead th{border-bottom:${ibw}px solid #000;border-right:${ibw}px solid #000;padding:${padCellY+1}px ${padCellX-1}px;font-size:${fs.itemHeader}pt;font-weight:800;text-align:center;}
  table.items thead th:last-child{border-right:none;}
  table.items tbody tr{page-break-inside:avoid;break-inside:avoid;}
  table.items td{border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;font-size:${fs.itemRow}pt;vertical-align:top;}
  table.items td:last-child{border-right:none;}
  table.items td.sr{text-align:center;}
  table.items td.part{padding-left:2px;padding-right:1px;}
  table.items col.c-sr{width:6%;}
  table.items col.c-qty{width:8%;}
  table.items col.c-sp{width:6%;}
  table.items col.c-rate{width:16%;}
  table.items col.c-amt{width:17%;}
  .part-line{white-space:nowrap;overflow:hidden;line-height:1.2;}
  .part-main{font-weight:700;}
  .part-desc{font-size:${(fs.partDesc / fs.itemRow).toFixed(2)}em;}
  .part-bc{font-size:${fs.partBc}pt;letter-spacing:1px;line-height:1.15;}
  table.items td.qty{text-align:center;}
  table.items td.sp{text-align:center;}
  table.items td.rate{text-align:right;}
  table.items td.amount{text-align:right;font-weight:700;}
  .amount .disc{font-size:${Math.max(fs.partBc - 0.5, 8)}pt;font-weight:600;}
  /* Spacer makes the body fill so totals always sit at the bottom of the page */
  .spacer{flex:1 1 auto;min-height:6mm;border:${bw}px solid #000;border-top:none;border-bottom:none;}
  .totals{display:grid;grid-template-columns:1fr 0.35fr 1fr;border:${bw}px solid #000;page-break-inside:avoid;break-inside:avoid;${sectionGapMm > 0 ? `margin-top:${sectionGapMm}mm;` : ''}}
  .totals .pay{padding:${padMeta}px ${padMeta}px;border-right:${bw}px solid #000;font-size:${fs.pay}pt;}
  .totals .pay b{font-weight:800;}
  .totals .qtycol{border-right:${bw}px solid #000;display:flex;flex-direction:column;justify-content:space-between;align-items:center;padding:${padMeta}px 0;font-size:${fs.totals}pt;font-weight:700;}
  .totals .nums{padding:${Math.max(padMeta - 2, 1)}px ${padMeta}px;font-size:${fs.totals}pt;}
  .totals .nums .row{display:flex;justify-content:space-between;padding:1px 0;}
  .totals .nums .row b{font-weight:800;}
  .totals .nums .row.grand{font-weight:900;font-size:${fs.grandTotal}pt;}
  .foot{display:grid;grid-template-columns:1.5fr 1fr;border:${bw}px solid #000;border-top:none;font-size:${fs.terms}pt;page-break-inside:avoid;break-inside:avoid;}
  .foot .terms{padding:${padMeta}px;border-right:${bw}px solid #000;}
  .foot .terms div{margin:1px 0;}
  .foot .bcwrap{padding:${padMeta}px;display:flex;flex-direction:column;align-items:flex-end;justify-content:space-between;gap:3px;}
  .foot .bcwrap svg{max-width:100%;height:auto;}
  .foot .cashier{display:flex;justify-content:space-between;width:100%;font-size:${fs.cashier}pt;font-weight:700;letter-spacing:0.5px;}
  .foot .gstin{width:100%;text-align:right;font-weight:800;font-size:${fs.gstin}pt;letter-spacing:0.5px;}
  ${s.bill?.boldAll ? 'body *{font-weight:800 !important;}' : ''}
  @media print {
    @page {size:A4;margin:0;}
    html,body{padding:0;margin:0;}
    body{${getSlipPositionCSS(s, dimsResolved).bodyCss}}
    /* For fixed-height slips, keep the flex chrome + visible spacer so the
       totals stay anchored to the bottom of the slip even when there's
       only one item. For roll printers, fall back to natural document
       flow so long bills paginate cleanly. */
    ${dimsResolved.isFixedSheet
      ? `.sheet{display:flex;flex-direction:column;min-height:${paperHeight};${getSlipPositionCSS(s, dimsResolved).sheetMarginCss}}
         .spacer{display:block;flex:1 1 auto;}`
      : `.sheet{display:block;min-height:0;${getSlipPositionCSS(s, dimsResolved).sheetMarginCss}}
         .spacer{display:none;}`}
  }
</style>
</head><body>
${(() => {
  // Per-page totals carry forward — runs from page 1 to the final page.
  // Intermediate pages show only SUB TOT, TOT DIS and AMOUNT (= SubTot − Disc).
  // The final page shows the full breakdown using CUMULATIVE totals across
  // every page (SUB TOT / TOTAL / MRP TOT / TOT DIS) so the shopkeeper /
  // customer can read the WHOLE bill's figures off the last sheet.
  // G.TOTAL still equals sum of every page's AMOUNT (= cumSubTot − cumDisc).
  let cumAmount = 0;  // sum of (chunkSubTot − chunkDisc) across all printed pages
  let cumMrp = 0;
  let cumSubTot = 0;
  let cumDisc = 0;
  return pageChunks.map((chunk, pageIdx) => {
    const isFinal = pageIdx === pageChunks.length - 1;
    const chunkMrp = chunk.reduce((t, it) => t + Number(it.mrp || it.rate || 0) * Number(it.qty || 1), 0) * sign;
    const chunkSubTot = chunk.reduce((t, it) => t + Number(it.sub_total || Number(it.mrp || it.rate || 0) * Number(it.qty || 1)), 0) * sign;
    const chunkDisc = chunk.reduce((t, it) => t + Number(it.dis_rs || it.selling_discount_rs || 0), 0) * sign;
    const chunkAmount = chunkSubTot - chunkDisc;
    const chunkQty = chunk.reduce((t, it) => t + Number(it.qty || 1), 0) * sign;
    cumAmount += chunkAmount;
    cumMrp += chunkMrp;
    cumSubTot += chunkSubTot;
    cumDisc += chunkDisc;
    // Final-sheet figures. sale.discount includes the bill-level discount;
    // "DISCOUNT" is the barcode's preset part and EXT. DIS is the rest.
    // Bills saved before preset_dis existed count line discounts as preset.
    const allDis = Math.max(Math.abs(cumDisc), Math.abs(Number(sale.discount || 0)));
    const linePreset = lines.reduce((t, it) => t + Number(it.preset_dis ?? it.dis_rs ?? it.selling_discount_rs ?? 0), 0);
    const presetDis = Math.min(Math.abs(linePreset), allDis);
    const gTotal = Math.max(0, Math.abs(cumSubTot) - allDis);
    // For an EMPTY-chunk safety, render a "No items" cell on the lone page.
    const rowsHtml = chunk.length
      ? chunk.map((it, j) => buildRowHtml(it, pageIdx * ITEMS_PER_PAGE + j + 1)).join('')
      : `<tr><td colspan="${s.bill?.showSPColumn ? 6 : 5}" style="text-align:center;padding:14px;">No items</td></tr>`;

    // Totals area — slimmed down on intermediate pages, full breakdown on final.
    // FINAL page totals are CUMULATIVE so the customer sees the bill's true
    // SUB TOT / MRP TOT / TOT DIS across every page (not just the last chunk).
    const totalsHtml = isFinal
      ? `<div class="nums">
           <div class="row"><span>${tx('mrpTotal')}:</span><b>${fmtN(Math.abs(cumSubTot))}</b></div>
           <div class="row"><span>${tx('discount')}:</span><b>${fmtN(presetDis)}</b></div>
           <div class="row"><span>${tx('extDis')}:</span><b>${fmtN(allDis - presetDis)}</b></div>
           <div class="row"><span>${tx('totDis')}:</span><b>${fmtN(allDis)}</b></div>
           <div class="row grand"><span>${tx('gTotal')}:</span><b>${fmtN(gTotal)}</b></div>
         </div>`
      : `<div class="nums">
           <div class="row"><span>${tx('mrpTotal')}:</span><b>${fmtN(Math.abs(chunkSubTot))}</b></div>
           <div class="row"><span>${tx('totDis')}:</span><b>${fmtN(Math.abs(chunkDisc))}</b></div>
           <div class="row"><span>AMOUNT:</span><b>${fmtN(Math.abs(chunkAmount))}</b></div>
           <div class="row" style="opacity:0.7;font-style:italic;"><span>CARRIED →</span><b>${fmtN(Math.abs(cumAmount))}</b></div>
         </div>`;

    // Footer + cash-paid row is the same on intermediate and final pages —
    // but on intermediate pages "Cash Paid" reads "PG ${n}/${N}" instead
    // so the cashier knows the slip is incomplete.
    const cashLeft = isFinal
      ? `${returnMode ? 'Cash Refund:' : `${tx('cashPaid')}:`} &nbsp; <b>${fmtN(gTotal)}</b>${(!returnMode && redeemRupees > 0) ? `<div style="margin-top:2px;font-weight:800;">RED PTS: <b>-${fmtN(redeemRupees)}</b></div><div style="margin-top:2px;font-weight:900;border-top:1px solid #000;padding-top:2px;">F.TOTAL: <b>${fmtN(Math.max(0, gTotal - redeemRupees))}</b></div>` : ''}${(!returnMode && cashRefund > 0) ? `<div style="margin-top:4px;font-weight:800;">CASH REFUND: <b>${fmtN(cashRefund)}</b></div>` : ''}`
      : `<div style="font-weight:800;letter-spacing:0.5px;">CONTINUED →</div><div style="font-size:${Math.max(fs.pay - 1.5, 6)}pt;margin-top:2px;">PAGE ${pageIdx + 1} OF ${pageChunks.length}</div>`;

    return `
<div class="sheet"${pageIdx < pageChunks.length - 1 ? ' style="page-break-after:always;"' : ''}>
  <div class="head">
    ${showSalutation ? `<div class="salute">${escapeHtml(s.branding?.salutation || '|| SHREE ||')}</div>` : ''}
    <div class="firm">${escapeHtml(s.branding?.firmName || 'M. J. COLLECTION')}</div>
    ${showAddressLine && s.branding?.addressLine ? `<div class="addr">${escapeHtml(s.branding.addressLine)}${s.branding?.phone ? ` · TEL : ${escapeHtml(s.branding.phone)}` : ''}</div>` : ''}
    ${tx('salute_extra') ? `<div class="addr">${tx('salute_extra')}</div>` : ''}
  </div>
  <div class="meta">
    <div class="left">
      <div class="title">${escapeHtml(title)}${pageChunks.length > 1 ? `<span style="font-weight:700;font-size:${Math.max(fs.title - 2, 6)}pt;letter-spacing:0.5px;margin-left:6px;">(${pageIdx + 1}/${pageChunks.length})</span>` : ''}</div>
      ${showCustomerOnBill && custName ? `<div class="cust">${escapeHtml(custName)}</div>` : ''}
      ${showCustomerOnBill && custPhone ? `<div class="cust-ph">${escapeHtml(custPhone)}</div>` : ''}
    </div>
    <div class="right">
      <div><b>${tx('billNo')} :</b> ${escapeHtml(billNo)}</div>
      <div><b>${tx('date')} :</b> ${billDate}</div>
    </div>
  </div>
  <table class="items">
    <colgroup><col class="c-sr"><col><col class="c-qty">${s.bill?.showSPColumn ? '<col class="c-sp">' : ''}<col class="c-rate"><col class="c-amt"></colgroup>
    <thead>
      <tr>
        <th>${tx('sr')}</th>
        <th>${tx('particulars')}</th>
        <th>${tx('qty')}</th>
        ${s.bill?.showSPColumn ? `<th>${tx('sp')}</th>` : ''}
        <th>${tx('rate')}</th>
        <th>${tx('amount')}</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="spacer"></div>
  <div class="totals">
    <div class="pay">${cashLeft}</div>
    <div class="qtycol">
      <div>${Math.abs(chunkQty)}</div>
      <div>${Math.abs(chunkQty)}</div>
    </div>
    ${totalsHtml}
  </div>
  ${isFinal ? `
  <div class="foot">
    <div class="terms">
      ${s.bill?.showCompositTaxPayer ? `<div>${tx('composit')}</div>` : ''}
      ${s.bill?.showGoodsNotTaken ? `<div>${tx('goods')}</div>` : ''}
      ${s.bill?.showExchangeNote ? `<div>${tx('exchange')}</div>` : ''}
      ${s.bill?.exchangeWindow ? `<div>${tx('exchangeTime')} ${escapeHtml(s.bill.exchangeWindow)}</div>` : ''}
      ${String(s.bill?.footerNote || '').split('\n').filter(Boolean).map((l) => `<div>${escapeHtml(l)}</div>`).join('')}
    </div>
    <div class="bcwrap">
      <svg id="bn-barcode"></svg>
      <div class="cashier"><span>${escapeHtml(s.branding?.cashierCode || '')}</span><span>${tx('cashier')}</span></div>
      ${showGSTIN && s.branding?.gstin ? `<div class="gstin">${tx('gstin')}: ${escapeHtml(s.branding.gstin)}</div>` : ''}
    </div>
  </div>` : ''}
</div>`;
  }).join('');
})()}
<script>
  window.addEventListener('load', function () {
    setTimeout(function () { window.print(); }, 200);
  });
</script>
</body></html>`;
};

// Shrink each "name + details" line until it fits its column; wrap only if
// it still cannot fit at the smallest readable size.
const fitItemLines = (doc) => {
  doc.querySelectorAll('.part-line').forEach((el) => {
    let px = parseFloat(doc.defaultView.getComputedStyle(el).fontSize);
    while (el.scrollWidth > el.clientWidth && px > 6.5) {
      px -= 0.25;
      el.style.fontSize = `${px}px`;
    }
    if (el.scrollWidth > el.clientWidth) el.style.whiteSpace = 'normal';
  });
};

// Drawn from the bundled library, so it prints without internet.
const drawBillBarcode = (doc, sale) => {
  const svg = doc.getElementById('bn-barcode');
  if (!svg) return;
  try {
    JsBarcode(svg, String(sale.bill_no || sale.id || '—'), {
      format: 'CODE128', height: 32, width: 1.4, margin: 0, displayValue: false,
    });
  } catch { svg.setAttribute('height', '32'); }
};

// A slip must never grow past the paper: lay it out off-screen and lower the
// items per page until every sheet fits, so extra items move to a new page.
const itemsPerPageFor = (sale, opts) => {
  const { slipH } = getPaperDims(opts.settings || _settings());
  if (!slipH) return 5; // roll paper has no fixed height
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:900px;height:1200px;visibility:hidden';
  document.body.appendChild(frame);
  let perPage = 5;
  try {
    const doc = frame.contentDocument;
    const limit = (slipH * 96) / 25.4 + 2;
    for (; perPage > 1; perPage -= 1) {
      const html = buildReceiptHtml(sale, { ...opts, perPage })
        .replace(/<script[\s\S]*?<\/script>/g, '');
      doc.open(); doc.write(html); doc.close();
      drawBillBarcode(doc, sale);
      fitItemLines(doc);
      if ([...doc.querySelectorAll('.sheet')].every((el) => el.offsetHeight <= limit)) break;
    }
  } finally { frame.remove(); }
  return perPage;
};

const printReceipt = (sale, opts = {}) => {
  const html = buildReceiptHtml(sale, { ...opts, perPage: itemsPerPageFor(sale, opts) });
  previewAndPrint(html, (doc) => { drawBillBarcode(doc, sale); fitItemLines(doc); });
};

// Convenience helper used by the Sale Return tab — prints a return-formatted bill.
const printReturnReceipt = (sale) => printReceipt(sale, { returnMode: true });

// ==================== EXCHANGE SLIP ====================
// Compact 106×146 mm slip used by the EXCHANGE flow. Shows what came back,
// what went out, and the cash balance (positive = collected from customer,
// negative = refunded to customer, zero = even exchange — no money changes).
const buildExchangeHtml = (data) => {
  const s = _settings();
  const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
    { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;' }[c]
  ));
  const fmtN = (n) => Number(n || 0).toFixed(2);
  const returned = data.returned_items || [];
  const given = data.given_items || [];
  const rTot = Number(data.returned_total || 0);
  const gTot = Number(data.given_total || 0);
  const bal = Number(data.balance || 0); // positive: customer paid extra; negative: cashier refunded
  const billNo = data.bill_no || `EXC-${Date.now()}`;
  const dateStr = (() => {
    try {
      const d = data.created_at ? new Date(data.created_at) : new Date();
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${dd}-${mm}-${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    } catch { return new Date().toLocaleString(); }
  })();
  // Build descriptor "BRAND · FIT · COLOUR · SIZE" line for each row.
  const buildDesc = (r) => [r.brand, r.fit, r.colour || r.color, r.size]
    .filter(Boolean).join(' · ');
  // ---- Resolve MRP, Discount and Amount the same way the normal sale bill
  // does (RATE = MRP, DISC printed under amount). For RETURNED items the
  // amount the customer actually paid is `sell_price` (so disc = mrp − sell);
  // for GIVEN items we read `dis_rs` / `selling_discount` directly when
  // present, else derive from mrp − total.
  const resolveReturnedRow = (r) => {
    const mrp = Number(r.mrp || r.sell_price || r.amount || 0);
    const sell = Number(r.sell_price || r.amount || r.total || 0) || mrp;
    const explicitDisc = Number(r.dis_rs ?? r.selling_discount ?? NaN);
    const disc = Number.isFinite(explicitDisc) && explicitDisc > 0
      ? explicitDisc
      : Math.max(0, mrp - sell);
    return { mrp, sell, disc };
  };
  const resolveGivenRow = (g) => {
    const qty = Number(g.qty || 1);
    const mrpEach = Number(g.mrp || 0);
    const mrp = mrpEach * qty;
    const sell = Number(g.total || g.sell_price || (mrp - (Number(g.dis_rs || g.selling_discount || 0))));
    const explicitDisc = Number(g.dis_rs ?? g.selling_discount ?? NaN);
    const disc = Number.isFinite(explicitDisc) ? explicitDisc : Math.max(0, mrp - sell);
    return { mrp, sell, disc };
  };
  const rRows = returned.length
    ? returned.map((r, i) => {
        const { mrp, sell, disc } = resolveReturnedRow(r);
        return `<tr>
          <td class="sr">${i+1}</td>
          <td><div class="it">${escHtml(r.item || '')}</div>${buildDesc(r) ? `<div class="desc">${escHtml(buildDesc(r))}</div>` : ''}<div class="bc">${escHtml(r.barcode || r.code || '')}</div></td>
          <td class="mrp">${fmtN(mrp)}</td>
          <td class="disc">${disc > 0 ? fmtN(disc) : '-'}</td>
          <td class="amt">${fmtN(sell)}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="5" style="text-align:center;padding:6px;">—</td></tr>';
  const gRows = given.length
    ? given.map((g, i) => {
        const { mrp, sell, disc } = resolveGivenRow(g);
        return `<tr>
          <td class="sr">${i+1}</td>
          <td><div class="it">${escHtml(g.item || g.name || '')}</div>${buildDesc(g) ? `<div class="desc">${escHtml(buildDesc(g))}</div>` : ''}<div class="bc">${escHtml(g.barcode || '')}</div></td>
          <td class="mrp">${fmtN(mrp)}</td>
          <td class="disc">${disc > 0 ? fmtN(disc) : '-'}</td>
          <td class="amt">${fmtN(sell)}</td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="5" style="text-align:center;padding:6px;">—</td></tr>';
  const balLabel = bal > 0 ? 'CASH COLLECTED' : (bal < 0 ? 'CASH REFUND' : 'EVEN EXCHANGE');
  const custName = (data.customer_name || '').trim();
  return `
<html><head><title>&nbsp;</title>
<style>
  *{box-sizing:border-box}
  html,body{font-family:'${fontName}',Arial,sans-serif;color:#000;margin:0;padding:0;}
  body{text-align:center;}
  .sheet{width:106mm;min-height:146mm;margin:0 auto;display:inline-flex;flex-direction:column;vertical-align:top;text-align:left;}
  .head{text-align:center;border:1.5px solid #000;padding:4px 4px;}
  .loc-top{font-size:8pt;font-weight:700;letter-spacing:0.5px;border-bottom:1px dashed #000;padding-bottom:2px;margin-bottom:2px;}
  .firm{font-size:14pt;font-weight:900;letter-spacing:1px;}
  .title{font-size:10.5pt;font-weight:800;margin-top:1px;letter-spacing:1px;}
  .meta{display:flex;justify-content:space-between;font-size:9pt;border:1.5px solid #000;border-top:none;padding:3px 6px;}
  .cust{font-size:9pt;font-weight:700;border:1.5px solid #000;border-top:none;padding:3px 6px;text-transform:uppercase;}
  .sec-title{background:#000;color:#fff;font-size:9pt;font-weight:800;text-align:center;padding:3px;letter-spacing:1px;border-left:1.5px solid #000;border-right:1.5px solid #000;}
  table{width:100%;border-collapse:collapse;border:1.5px solid #000;border-top:none;}
  th,td{border-right:1px solid #000;border-bottom:1px solid #000;padding:2.5px 4px;font-size:8.5pt;vertical-align:top;line-height:1.15;}
  th{font-weight:800;text-align:center;background:#eee;}
  th:last-child,td:last-child{border-right:none;}
  td.sr{text-align:center;width:7%;}
  td.mrp{text-align:right;font-weight:600;width:16%;}
  td.disc{text-align:right;width:14%;color:#a00;}
  td.amt{text-align:right;font-weight:700;width:18%;}
  td .it{font-weight:700;}
  td .desc{font-size:7.5pt;opacity:0.9;}
  td .bc{font-size:7.5pt;letter-spacing:0.5px;}
  .totrow{display:grid;grid-template-columns:1fr 1fr;border:1.5px solid #000;border-top:none;font-size:9pt;font-weight:700;}
  .totrow div{padding:3px 6px;border-right:1.5px solid #000;}
  .totrow div:last-child{border-right:none;}
  .balance{font-size:12pt;font-weight:900;text-align:center;padding:5px;border:2px solid #000;border-top:none;}
  .balance .lbl{font-size:9pt;letter-spacing:1px;}
  ${s.bill?.boldAll ? 'body *{font-weight:800 !important;}' : ''}
  @media print {@page {size:A4;margin:0;} html,body{margin:0;padding:0;} body{text-align:center;} .sheet{margin:0 auto;page-break-inside:avoid;}}
</style>
</head><body>
<div class="sheet">
  <div class="head">
    ${s.branding?.addressLine ? `<div class="loc-top">${escHtml(s.branding.addressLine)}${s.branding?.phone ? ` · TEL : ${escHtml(s.branding.phone)}` : ''}</div>` : ''}
    <div class="firm">${escHtml(s.branding?.firmName || 'M. J. COLLECTION')}</div>
    <div class="title">EXCHANGE SLIP</div>
  </div>
  <div class="meta">
    <div><b>NO:</b> ${escHtml(billNo)}</div>
    <div>${dateStr}</div>
  </div>
  ${custName ? `<div class="cust">${escHtml(custName)}</div>` : ''}
  <div class="sec-title">ITEMS RETURNED</div>
  <table>
    <thead><tr><th class="sr">#</th><th>Item / Description</th><th style="width:16%">MRP</th><th style="width:14%">Disc</th><th style="width:18%">Amt</th></tr></thead>
    <tbody>${rRows}</tbody>
  </table>
  <div class="sec-title">ITEMS GIVEN</div>
  <table>
    <thead><tr><th class="sr">#</th><th>Item / Description</th><th style="width:16%">MRP</th><th style="width:14%">Disc</th><th style="width:18%">Amt</th></tr></thead>
    <tbody>${gRows}</tbody>
  </table>
  <div class="totrow">
    <div>Returned Total: ${fmtN(rTot)}</div>
    <div style="text-align:right;">Given Total: ${fmtN(gTot)}</div>
  </div>
  <div class="balance">
    <div class="lbl">${balLabel}</div>
    <div>₹ ${fmtN(Math.abs(bal))}</div>
  </div>
</div>
<script>window.addEventListener('load', function(){ setTimeout(function(){ window.print(); }, 200); });</script>
</body></html>`;
};

const printExchangeSlip = (data) => previewAndPrint(buildExchangeHtml(data));


const Field = ({ label, children, isDarkMode }) => (
  <div>
    <label className={`text-xs ${textSub(isDarkMode)}`}>{label}</label>
    <div className="mt-1">{children}</div>
  </div>
);

const Modal = ({ children, onClose, title, isDarkMode }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
    <div className={`w-full max-w-6xl rounded-2xl border ${cardBg(isDarkMode)} max-h-[94vh] overflow-auto shadow-2xl text-base`}>
      <div className={`flex items-center justify-between px-6 py-4 border-b ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
        <h4 className={`font-semibold text-xl tracking-tight ${textMain(isDarkMode)}`}>{title}</h4>
        <button onClick={onClose} className={`${textSub(isDarkMode)} hover:opacity-80`}><X className="w-6 h-6" /></button>
      </div>
      <div className="p-6">{children}</div>
    </div>
  </div>
);


export { buildReceiptHtml, BILL_TEXT, cardBg, inputBg, textMain, textSub, fmt, FooterRow, Stat, printReceipt, printReturnReceipt, printExchangeSlip, Field, Modal };
// POS_GST_RATE is now read live from Settings → System (default 1%). The
// constant export is kept for any code that still imports it as a value,
// while `getPosGstRate()` is the live getter the SaleTab uses on every
// recompute so changes flow through immediately.
import { getSettings as _getSettings } from '../../utils/settings';
export const getPosGstRate = () => {
  try {
    const s = _getSettings();
    const r = Number(s?.tax?.outputGstRate);
    return Number.isFinite(r) ? r : 1;
  } catch {
    return 1;
  }
};
export const POS_GST_RATE = getPosGstRate();
