// Builds a printable Salary Summary slip in the SAME paper dimensions and
// page positioning as the cashier's sale bill. We read the live paperWidth
// + paper position from Settings (the same source the Billing app uses) so
// the same physical roll/sheet the shopkeeper already has loaded prints
// flawlessly.
import { getSettings, getPaperDims, getSlipPositionCSS } from './settings';

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const inr = (n) => `Rs. ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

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

// ---- Build slip HTML ----------------------------------------------------
// Inputs:
//   employee        : { name, mobile, dob, basic, commission_rate }
//   period          : { year, month } (month 1-12)
//   attendanceSummary: { P, A, L, M }
//   advances        : [{ day, amount }, ...]
//   salary          : { basic, commission, monday, bonus, leave, other,
//                       monthly_advance, carry_prev, calculated, paid,
//                       carry_next, note }
export const buildSalarySlipHTML = ({ employee, period, attendanceSummary, advances, salary }) => {
  const s = getSettings();
  // Shrink by 6mm in length+breadth so the outer border is clearly visible
  // inside the physical slip (same treatment as the bill + GR slip). Slip
  // is centred at the top of an A4 sheet — exactly like the cashier bill.
  const dimsResolved = getPaperDims(s);
  const paperWidth = `${dimsResolved.slipW}mm`;
  const paperHeight = dimsResolved.slipH ? `${dimsResolved.slipH}mm` : 'auto';
  const isCompact = dimsResolved.rawW <= 80;
  const f = s.bill?.fonts || {};
  // Salary slip shrink — multiplies every font + spacing value by this
  // factor so the shopkeeper can "centre-shrink" the whole slip by N%
  // from Settings (default 93% = 7% smaller).
  const SCL = Math.max(0.5, Math.min(2, Number(s?.bill?.salaryScalePct ?? 93) / 100));
  const fs = {
    salutation: (f.salutation ?? (isCompact ? 6.5 : 10)) * SCL,
    firm: (f.firm ?? (isCompact ? 13 : 22)) * SCL,
    address: (f.address ?? (isCompact ? 6.5 : 9)) * SCL,
    title: (f.title ?? (isCompact ? 9 : 13)) * SCL,
    meta: (f.meta ?? (isCompact ? 7.5 : 11)) * SCL,
    head: (f.itemHeader ?? (isCompact ? 7 : 10)) * SCL,
    row: (f.itemRow ?? (isCompact ? 7.5 : 11)) * SCL,
    totals: (f.totals ?? (isCompact ? 7.5 : 11)) * SCL,
    grand: (f.grandTotal ?? (isCompact ? 9 : 12)) * SCL,
    terms: (f.terms ?? (isCompact ? 5.5 : 8.5)) * SCL,
    cashier: (f.cashier ?? (isCompact ? 6.5 : 9.5)) * SCL,
  };
  const lay = s.bill?.layout || {};
  const bw = Number(lay.borderThickness ?? 1.5);
  const ibw = Number(lay.borderInnerThickness ?? 1);
  const padHead = Number(lay.headPadding ?? 3) * SCL;
  const padMeta = Number(lay.metaPadding ?? 5) * SCL;
  const padCellY = Number(lay.cellPaddingY ?? 3) * SCL;
  const padCellX = Number(lay.cellPaddingX ?? 4) * SCL;

  const monthLabel = `${MONTHS[(period.month || 1) - 1]} ${period.year}`;

  // Earnings + deductions rows for the slip.
  const earnings = [
    { label: 'Basic Salary',  amt: salary.basic },
    { label: 'Commission',    amt: salary.commission },
    { label: 'Monday Bonus',  amt: salary.monday },
    { label: 'Other Bonus',   amt: salary.bonus },
  ];
  const deductions = [
    { label: 'Leave',           amt: salary.leave },
    { label: 'Other Deduction', amt: salary.other },
    { label: 'Monthly Advance', amt: salary.monthly_advance },
    { label: 'Prev. Carry Fwd', amt: salary.carry_prev },
  ];
  const totalEarnings   = earnings.reduce((a, b) => a + Number(b.amt || 0), 0);
  const totalDeductions = deductions.reduce((a, b) => a + Number(b.amt || 0), 0);
  const totalAdvancesPeriod = (advances || []).reduce((a, b) => a + Number(b.amount || 0), 0);

  const advanceRowsHTML = (advances || []).length === 0
    ? `<tr><td colspan="3" style="text-align:center;padding:${padCellY}px;font-style:italic;opacity:0.7;">No advances taken</td></tr>`
    : (advances || []).map((a, i) => `
        <tr>
          <td style="text-align:center;border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;">${i + 1}</td>
          <td style="text-align:center;border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;">${esc(a.day || '-')}</td>
          <td style="text-align:right;padding:${padCellY}px ${padCellX}px;font-weight:700;">${inr(a.amount)}</td>
        </tr>`).join('');

  const attSummary = attendanceSummary || { P: 0, A: 0, L: 0, M: 0 };

  return `
<html><head><title>&nbsp;</title>
<style>
  *{box-sizing:border-box}
  html,body{font-family:'Arial Narrow',Arial,Helvetica,sans-serif;color:#000;margin:0;padding:0;}
  body{${getSlipPositionCSS(s, dimsResolved).bodyCss}}
  .sheet{
    width:${paperWidth};
    ${paperHeight !== 'auto' ? `min-height:${paperHeight};` : ''}
    ${getSlipPositionCSS(s, dimsResolved).sheetMarginCss}
    display:inline-flex;flex-direction:column;vertical-align:top;text-align:left;
  }
  .head{text-align:center;border:${bw}px solid #000;border-bottom:none;padding:${padHead}px ${padHead+1}px;}
  .salute{font-size:${fs.salutation}pt;letter-spacing:1px;}
  .firm{font-size:${fs.firm}pt;font-weight:900;letter-spacing:1px;margin:1px 0;}
  .addr{font-size:${fs.address}pt;font-weight:600;letter-spacing:0.3px;margin-top:1px;}

  .meta{display:grid;grid-template-columns:1fr 1.2fr;border:${bw}px solid #000;}
  .meta .left{padding:${padMeta}px ${padMeta+1}px;border-right:${bw}px solid #000;display:flex;flex-direction:column;justify-content:center;font-weight:900;font-size:${fs.title}pt;}
  .meta .left .cust{font-weight:700;font-size:${fs.row}pt;letter-spacing:0.3px;margin-top:3px;text-transform:uppercase;}
  .meta .left .cust-ph{font-weight:600;font-size:${Math.max(fs.row - 1.5, 7)}pt;opacity:0.85;}
  .meta .right{padding:${padMeta-1}px ${padMeta+1}px;font-size:${fs.meta}pt;display:flex;flex-direction:column;gap:1px;}
  .meta .right b{font-weight:800;}

  .section-title{
    border:${bw}px solid #000;border-top:none;
    text-align:center;font-weight:800;letter-spacing:0.5px;
    font-size:${fs.head}pt;padding:${padCellY}px ${padCellX}px;
    text-transform:uppercase;background:#000;color:#fff;
  }

  table.box{width:100%;border-collapse:collapse;border:${bw}px solid #000;border-top:none;}
  table.box th{border-bottom:${ibw}px solid #000;border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;font-size:${fs.head}pt;font-weight:800;text-align:center;}
  table.box th:last-child{border-right:none;}
  table.box td{border-right:${ibw}px solid #000;padding:${padCellY}px ${padCellX}px;font-size:${fs.row}pt;}
  table.box td:last-child{border-right:none;}
  table.box tr+tr td{border-top:${ibw}px solid #000;}

  /* Attendance grid: 4 evenly-sized boxes */
  .att{display:grid;grid-template-columns:repeat(4,1fr);border:${bw}px solid #000;border-top:none;}
  .att .cell{padding:${padCellY+1}px ${padCellX}px;border-right:${ibw}px solid #000;text-align:center;}
  .att .cell:last-child{border-right:none;}
  .att .num{font-size:${fs.grand}pt;font-weight:900;}
  .att .lbl{font-size:${fs.terms}pt;text-transform:uppercase;letter-spacing:0.5px;}

  .grand{
    border:${bw}px solid #000;border-top:none;
    display:grid;grid-template-columns:1fr 0.9fr;
    font-size:${fs.totals}pt;
  }
  .grand .l{padding:${padMeta}px;border-right:${bw}px solid #000;font-weight:700;}
  .grand .r{padding:${padMeta}px;text-align:right;font-weight:900;font-size:${fs.grand}pt;}
  .grand .r.payable{background:#000;color:#fff;}

  .foot{
    border:${bw}px solid #000;border-top:none;font-size:${fs.terms}pt;
    padding:${padMeta}px;
    display:flex;justify-content:space-between;gap:8px;
  }
  .foot .left{font-weight:700;}
  .foot .gstin{font-weight:800;font-size:${fs.cashier}pt;letter-spacing:0.5px;}

  .sig{
    border:${bw}px solid #000;border-top:none;
    display:grid;grid-template-columns:1fr 1fr;font-size:${fs.terms}pt;
  }
  .sig .box{padding:${padMeta+6}px ${padMeta}px ${padMeta-1}px;text-align:center;}
  .sig .box.first{border-right:${bw}px solid #000;}
  .sig .lbl{margin-top:14px;border-top:1px solid #000;padding-top:2px;font-weight:700;}

  .note{
    border:${bw}px solid #000;border-top:none;
    padding:${padCellY}px ${padCellX}px;font-size:${fs.terms}pt;font-style:italic;
  }
  .total-row td{background:#f0f0f0;font-weight:800;}
  .neg{color:#b30000;}
  @media print {
    @page {size:A4;margin:0;}
    html,body{padding:0;margin:0;}
    body{${getSlipPositionCSS(s, dimsResolved).bodyCss}}
    .sheet{display:block;min-height:0;${getSlipPositionCSS(s, dimsResolved).sheetMarginCss}}
  }
</style>
</head><body>
<div class="sheet">
  <div class="meta" style="border-top:${bw}px solid #000;">
    <div class="left">
      <div class="title">SALARY SLIP</div>
      <div class="cust">${esc(employee.name || '-')}</div>
      ${employee.mobile ? `<div class="cust-ph">${esc(employee.mobile)}</div>` : ''}
    </div>
    <div class="right">
      <div><b>Period:</b> ${esc(monthLabel)}</div>
      <div><b>Basic:</b> ${inr(employee.basic)}</div>
      ${Number(employee.commission_rate || 0) > 0 ? `<div><b>Comm. Rate:</b> ${Number(employee.commission_rate).toFixed(2)}%</div>` : ''}
      <div><b>Printed:</b> ${TODAY_STR()}</div>
    </div>
  </div>

  <div class="section-title">Attendance</div>
  <div class="att">
    <div class="cell"><div class="num">${attSummary.P || 0}</div><div class="lbl">Present</div></div>
    <div class="cell"><div class="num">${attSummary.A || 0}</div><div class="lbl">Absent</div></div>
    <div class="cell"><div class="num">${attSummary.L || 0}</div><div class="lbl">Leave</div></div>
    <div class="cell"><div class="num">${attSummary.M || 0}</div><div class="lbl">Monday</div></div>
  </div>

  <div class="section-title">Earnings</div>
  <table class="box">
    <tbody>
      ${earnings.map(e => `
        <tr>
          <td>${esc(e.label)}</td>
          <td style="text-align:right;font-weight:700;">${inr(e.amt)}</td>
        </tr>`).join('')}
      <tr class="total-row">
        <td>Total Earnings</td>
        <td style="text-align:right;">${inr(totalEarnings)}</td>
      </tr>
    </tbody>
  </table>

  <div class="section-title">Deductions</div>
  <table class="box">
    <tbody>
      ${deductions.map(d => `
        <tr>
          <td>${esc(d.label)}</td>
          <td style="text-align:right;font-weight:700;" class="neg">${inr(d.amt)}</td>
        </tr>`).join('')}
      <tr class="total-row">
        <td>Total Deductions</td>
        <td style="text-align:right;" class="neg">${inr(totalDeductions)}</td>
      </tr>
    </tbody>
  </table>

  <div class="section-title">Advances This Period (₹${Number(totalAdvancesPeriod || 0).toFixed(2)})</div>
  <table class="box">
    <thead>
      <tr><th style="width:14%">#</th><th style="width:24%">Day</th><th>Amount</th></tr>
    </thead>
    <tbody>${advanceRowsHTML}</tbody>
  </table>

  <div class="grand">
    <div class="l">CALCULATED</div>
    <div class="r">${inr(salary.calculated)}</div>
    <div class="l" style="border-top:${ibw}px solid #000;">PAID</div>
    <div class="r" style="border-top:${ibw}px solid #000;">${inr(salary.paid)}</div>
    <div class="l" style="border-top:${ibw}px solid #000;">CARRY FORWARD</div>
    <div class="r" style="border-top:${ibw}px solid #000;${Number(salary.carry_next || 0) < 0 ? 'color:#b30000;' : ''}">${inr(salary.carry_next)}</div>
    <div class="l payable" style="border-top:${bw}px solid #000;background:#000;color:#fff;">NET PAYABLE</div>
    <div class="r payable" style="border-top:${bw}px solid #000;">${inr(Number(salary.calculated || 0) - Number(salary.paid || 0) > 0 ? (Number(salary.calculated || 0) - Number(salary.paid || 0)) : 0)}</div>
  </div>
</div>
</body></html>`;
};

// Open a popup and trigger print. Matches the cashier's bill print flow.
export const printSalarySlip = (payload) => {
  const html = buildSalarySlipHTML(payload);
  const w = window.open('', '_blank', 'width=900,height=900');
  if (!w) {
    alert('Allow pop-ups for this site to print the salary slip.');
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  // Give the browser a moment to lay out, then print.
  setTimeout(() => {
    try { w.focus(); w.print(); } catch (e) { /* user can press Ctrl+P */ }
  }, 250);
};

// Save the exact same printable slip as an HTML file the shopkeeper can
// archive / mail. Browsers reliably open .html for print/PDF.
export const downloadSalarySlip = (payload) => {
  const html = buildSalarySlipHTML(payload);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = String(payload?.employee?.name || 'employee').replace(/[^A-Za-z0-9_-]+/g, '_');
  const m = String(payload?.period?.month || '').padStart(2, '0');
  const y = String(payload?.period?.year || '');
  a.href = url;
  a.download = `salary_${safeName}_${y}_${m}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};
