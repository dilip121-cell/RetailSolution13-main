// Printable GR (Goods Return) slip for the GR Entry App. Uses the SAME paper
// width + centred A4 position as the cashier's sale bill. Shrunk by 6mm in
// both length and breadth so the outer border never sits on the paper edge.
import { getSettings, getPaperDims, getSlipPositionCSS } from './settings';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const inr = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const TODAY_STR = () => {
  const d = new Date();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  const hh = String(d.getHours() % 12 || 12).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ampm = d.getHours() >= 12 ? 'PM' : 'AM';
  return `${dd}-${mm}-${yyyy} ${hh}:${mi} ${ampm}`;
};

// Build the printable HTML for a GR entry.
// entry: PO ref_items[] or CO items[] - normalised below.
// kind:  'po' | 'co'
export const buildGRSlipHTML = ({ entry, kind, supplier }) => {
  const s = getSettings();

  // Shrink 6mm so the box is clearly framed inside the slip (same rule as
  // bill + salary slip). Slip is anchored top-centre of an A4 page, just
  // like the cashier bill.
  const dimsResolved = getPaperDims(s);
  const paperWidth = `${dimsResolved.slipW}mm`;
  const paperHeight = dimsResolved.slipH ? `${dimsResolved.slipH}mm` : 'auto';
  const isCompact = dimsResolved.rawW <= 80 || dimsResolved.rawW === 106;

  const f = s.bill?.fonts || {};
  const fs = {
    title: f.title ?? (isCompact ? 9 : 13),
    meta: f.meta ?? (isCompact ? 7.5 : 11),
    head: f.itemHeader ?? (isCompact ? 7 : 10),
    row: f.itemRow ?? (isCompact ? 7.5 : 11),
    totals: f.totals ?? (isCompact ? 7.5 : 11),
    grand: f.grandTotal ?? (isCompact ? 9 : 12),
  };
  const lay = s.bill?.layout || {};
  const bw = Number(lay.borderThickness ?? 1.5);
  const ibw = Number(lay.borderInnerThickness ?? 1);
  const padMeta = Number(lay.metaPadding ?? 5);
  const padCellY = Number(lay.cellPaddingY ?? 3);
  const padCellX = Number(lay.cellPaddingX ?? 4);

  const docNo = kind === 'po' ? (entry.invoice_no || '-') : (entry.challan || '-');
  const docDate = (kind === 'po' ? entry.invoice_date : entry.date) || '';
  const refInvoice = kind === 'po' ? (entry.ref_invoice || '') : '';

  // ---- Item rows ----
  let itemsHTML = '';
  if (kind === 'po') {
    (entry.ref_items || []).forEach((ri, i) => {
      itemsHTML += `<tr>
        <td style="text-align:center;border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;">${i + 1}</td>
        <td style="border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;">${esc(ri.item || '')}${ri.brand ? `<div style="font-size:${Math.max(fs.row - 1.5, 6)}pt;opacity:0.8;">${esc(ri.brand)}${ri.fit ? ' · ' + esc(ri.fit) : ''}${ri.colour ? ' · ' + esc(ri.colour) : ''}</div>` : ''}</td>
        <td style="text-align:right;padding:${padCellY}px ${padCellX}px;font-weight:700;">${Number(ri.qty || 0)}</td>
      </tr>`;
    });
    if (!itemsHTML) itemsHTML = `<tr><td colspan="3" style="text-align:center;padding:${padCellY}px;font-style:italic;opacity:0.7;">No items</td></tr>`;
  } else {
    (entry.items || []).forEach((it, i) => {
      itemsHTML += `<tr>
        <td style="text-align:center;border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;">${i + 1}</td>
        <td style="border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;">${esc(it.name || '')}${it.description ? ` <span style="opacity:0.75;">- ${esc(it.description)}</span>` : ''}</td>
        <td style="text-align:right;border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;">${Number(it.qty || 0)}</td>
        <td style="text-align:right;border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;">${inr(it.rate)}</td>
        <td style="text-align:right;padding:${padCellY}px ${padCellX}px;font-weight:700;">${inr(it.total)}</td>
      </tr>`;
    });
    if (!itemsHTML) itemsHTML = `<tr><td colspan="5" style="text-align:center;padding:${padCellY}px;font-style:italic;opacity:0.7;">No items</td></tr>`;
  }

  // ---- Header row for items table ----
  const itemsHeaderHTML = kind === 'po'
    ? `<tr>
        <th style="border-bottom:${ibw}px solid #000;border-right:${ibw}px solid #000;padding:${padCellY+1}px ${padCellX-1}px;width:10%">#</th>
        <th style="border-bottom:${ibw}px solid #000;border-right:${ibw}px solid #000;padding:${padCellY+1}px ${padCellX-1}px;text-align:left">Item</th>
        <th style="border-bottom:${ibw}px solid #000;padding:${padCellY+1}px ${padCellX-1}px;text-align:right;width:20%">Qty</th>
      </tr>`
    : `<tr>
        <th style="border-bottom:${ibw}px solid #000;border-right:${ibw}px solid #000;padding:${padCellY+1}px ${padCellX-1}px;width:8%">#</th>
        <th style="border-bottom:${ibw}px solid #000;border-right:${ibw}px solid #000;padding:${padCellY+1}px ${padCellX-1}px;text-align:left">Item</th>
        <th style="border-bottom:${ibw}px solid #000;border-right:${ibw}px solid #000;padding:${padCellY+1}px ${padCellX-1}px;text-align:right;width:12%">Qty</th>
        <th style="border-bottom:${ibw}px solid #000;border-right:${ibw}px solid #000;padding:${padCellY+1}px ${padCellX-1}px;text-align:right;width:22%">Rate</th>
        <th style="border-bottom:${ibw}px solid #000;padding:${padCellY+1}px ${padCellX-1}px;text-align:right;width:22%">Total</th>
      </tr>`;

  // ---- Summary rows ----
  let summaryHTML = '';
  if (kind === 'po') {
    const taxable = (entry.gross || 0) - ((entry.gross || 0) * (entry.discount || 0) / 100);
    summaryHTML = `
      <div class="grow l">Gross</div>            <div class="grow r">${inr(entry.gross)}</div>
      <div class="grow l">Disc (${entry.discount || 0}%)</div><div class="grow r">${inr((entry.gross || 0) * (entry.discount || 0) / 100)}</div>
      <div class="grow l">Taxable</div>          <div class="grow r">${inr(taxable)}</div>
      <div class="grow l">CGST (${entry.cgst || 0}%)</div><div class="grow r">${inr((entry.gst_amount || 0) / 2)}</div>
      <div class="grow l">SGST (${entry.sgst || 0}%)</div><div class="grow r">${inr((entry.gst_amount || 0) / 2)}</div>
      <div class="grow l">Round Off</div>        <div class="grow r">${inr(entry.round_off)}</div>
      <div class="grow l payable">NET CREDIT</div><div class="grow r payable">${inr(entry.net)}</div>
    `;
  } else {
    const netAmt = (entry.final_amount || 0) - (entry.discount || 0);
    summaryHTML = `
      <div class="grow l">Total Qty</div>  <div class="grow r">${Number(entry.total_qty || 0)}</div>
      <div class="grow l">Subtotal</div>   <div class="grow r">${inr(entry.final_amount)}</div>
      <div class="grow l">Discount</div>   <div class="grow r">${inr(entry.discount)}</div>
      <div class="grow l payable">NET CREDIT</div><div class="grow r payable">${inr(netAmt)}</div>
    `;
  }

  const statusLabel = entry.settled ? 'SETTLED' : 'PENDING';
  const statusColor = entry.settled ? '#16a34a' : '#f59e0b';

  return `
<html><head><title>&nbsp;</title>
<style>
  *{box-sizing:border-box}
  html,body{font-family:'Arial Narrow',Arial,Helvetica,sans-serif;color:#000;margin:0;padding:0;}
  body{${(() => {
    // GR slip — push everything down by `grOffsetPct` of the slip height
    // (default 5%). Stacks on top of the user's safetyTopMm and the
    // chosen vertical alignment.
    const pos = getSlipPositionCSS(s, dimsResolved);
    const offsetPct = Number(s?.bill?.grOffsetPct ?? 5);
    const slipH = dimsResolved.slipH || 0;
    const extraMm = slipH > 0 && offsetPct > 0 ? (slipH * offsetPct) / 100 : 0;
    // Inject the extra offset by augmenting the bodyCss padding-top.
    // Simpler: append a CSS variable then rely on it; but easier to just
    // re-emit the padding-top.
    return pos.bodyCss + (extraMm > 0 ? `padding-top:calc(${(s?.bill?.safetyTopMm || 0)}mm + ${extraMm.toFixed(2)}mm);` : '');
  })()}}
  .sheet{
    width:${paperWidth};
    ${paperHeight !== 'auto' ? `min-height:${paperHeight};` : ''}
    ${getSlipPositionCSS(s, dimsResolved).sheetMarginCss}
    display:inline-flex;flex-direction:column;vertical-align:top;text-align:left;
  }
  .meta{display:grid;grid-template-columns:1fr 1.2fr;border:${bw}px solid #000;}
  .meta .left{padding:${padMeta}px ${padMeta+1}px;border-right:${bw}px solid #000;display:flex;flex-direction:column;justify-content:center;font-weight:900;font-size:${fs.title}pt;}
  .meta .left .cust{font-weight:700;font-size:${fs.row}pt;letter-spacing:0.3px;margin-top:3px;text-transform:uppercase;}
  .meta .left .status{
    display:inline-block;font-size:${Math.max(fs.row - 2, 6)}pt;font-weight:800;letter-spacing:0.5px;
    padding:1px 4px;border-radius:2px;color:#fff;background:${statusColor};margin-top:4px;
  }
  .meta .right{padding:${padMeta-1}px ${padMeta+1}px;font-size:${fs.meta}pt;display:flex;flex-direction:column;gap:1px;}
  .meta .right b{font-weight:800;}

  .section-title{
    border:${bw}px solid #000;border-top:none;
    text-align:center;font-weight:800;letter-spacing:0.5px;
    font-size:${fs.head}pt;padding:${padCellY}px ${padCellX}px;
    text-transform:uppercase;background:#000;color:#fff;
  }

  table.items{width:100%;border-collapse:collapse;border:${bw}px solid #000;border-top:none;}
  table.items th{font-weight:800;text-align:center;font-size:${fs.head}pt;}
  table.items td{font-size:${fs.row}pt;vertical-align:top;}
  table.items tr+tr td{border-top:${ibw}px solid #000;}

  .grand{border:${bw}px solid #000;border-top:none;display:grid;grid-template-columns:1fr 0.9fr;font-size:${fs.totals}pt;}
  .grand .grow{padding:${padCellY}px ${padCellX}px;}
  .grand .grow.l{border-right:${bw}px solid #000;font-weight:700;}
  .grand .grow.r{text-align:right;font-weight:900;}
  .grand .grow+.grow.l{border-top:${ibw}px solid #000;}
  .grand .grow.r+.grow.r{border-top:${ibw}px solid #000;}
  .grand .grow:nth-child(odd)+.grow{border-top:${ibw}px solid #000;}
  .grand .grow.payable{background:#000;color:#fff;font-size:${fs.grand}pt;}
  @media print {
    @page {size:A4;margin:0;}
    html,body{padding:0;margin:0;}
    body{${(() => {
      const pos = getSlipPositionCSS(s, dimsResolved);
      const offsetPct = Number(s?.bill?.grOffsetPct ?? 5);
      const slipH = dimsResolved.slipH || 0;
      const extraMm = slipH > 0 && offsetPct > 0 ? (slipH * offsetPct) / 100 : 0;
      return pos.bodyCss + (extraMm > 0 ? `padding-top:calc(${(s?.bill?.safetyTopMm || 0)}mm + ${extraMm.toFixed(2)}mm);` : '');
    })()}}
    .sheet{display:block;min-height:0;${getSlipPositionCSS(s, dimsResolved).sheetMarginCss}}
  }
</style>
</head><body>
<div class="sheet">
  <div class="meta" style="border-top:${bw}px solid #000;">
    <div class="left">
      <div class="title">${kind === 'po' ? 'PO CREDIT NOTE' : 'CO CREDIT NOTE'}</div>
      <div class="cust">${esc(supplier || '-')}</div>
      <span class="status">${statusLabel}</span>
    </div>
    <div class="right">
      <div><b>Doc No:</b> ${esc(docNo)}</div>
      ${docDate ? `<div><b>Date:</b> ${esc(docDate)}</div>` : ''}
      ${refInvoice ? `<div><b>Ref Inv:</b> ${esc(refInvoice)}</div>` : ''}
      <div><b>Printed:</b> ${TODAY_STR()}</div>
    </div>
  </div>

  <div class="section-title">${kind === 'po' ? 'Returned Items' : 'Goods Returned'}</div>
  <table class="items">
    <thead>${itemsHeaderHTML}</thead>
    <tbody>${itemsHTML}</tbody>
  </table>

  <div class="grand">
    ${summaryHTML}
  </div>
</div>
</body></html>`;
};

export const printGRSlip = (payload) => {
  const html = buildGRSlipHTML(payload);
  const w = window.open('', '_blank', 'width=900,height=900');
  if (!w) { alert('Allow pop-ups for this site to print the GR slip.'); return; }
  w.document.open();
  w.document.write(html);
  w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch (e) { /* user can press Ctrl+P */ } }, 250);
};

export const downloadGRSlip = (payload) => {
  const html = buildGRSlipHTML(payload);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const docNo = (payload.kind === 'po' ? payload.entry?.invoice_no : payload.entry?.challan) || 'draft';
  a.href = url;
  a.download = `gr_${payload.kind}_${docNo}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
