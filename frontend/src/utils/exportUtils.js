// Professional Styled Export Utilities
// Provides consistent colored exports across all apps (Excel & Word)
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';

// ==================== THEME COLORS ====================
// Consistent professional teal/blue gradient theme matching app design
export const THEME = {
  // Primary brand colors (teal/indigo gradient)
  primary: 'FF1F3A8A',          // Deep indigo - main brand
  primaryLight: 'FF3B82F6',     // Blue accent
  accent: 'FF0D9488',           // Teal accent
  accentLight: 'FF14B8A6',      // Light teal
  
  // Status colors
  success: 'FF16A34A',          // Green - paid/settled
  successBg: 'FFD1FAE5',        // Light green bg
  warning: 'FFF59E0B',          // Amber - pending
  warningBg: 'FFFEF3C7',        // Light amber bg
  danger: 'FFDC2626',           // Red - GR/Refund
  dangerBg: 'FFFEE2E2',         // Light red bg
  
  // Neutral
  white: 'FFFFFFFF',
  lightGray: 'FFF1F5F9',        // Alternating row
  mediumGray: 'FFE2E8F0',       // Borders
  darkGray: 'FF334155',         // Text
  
  // Header text
  headerText: 'FFFFFFFF',
};

// ==================== EXCEL HELPERS ====================

// Apply professional styled header to a row
export const styleHeaderRow = (row, fillColor = THEME.primary) => {
  row.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: fillColor }
    };
    cell.font = {
      bold: true,
      color: { argb: THEME.headerText },
      size: 11,
      name: 'Calibri'
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: THEME.mediumGray } },
      bottom: { style: 'medium', color: { argb: THEME.primary } },
      left: { style: 'thin', color: { argb: THEME.mediumGray } },
      right: { style: 'thin', color: { argb: THEME.mediumGray } }
    };
  });
  row.height = 28;
};

// Apply data row styling with alternating colors
export const styleDataRow = (row, rowIndex, statusColumn = null, statusValue = null) => {
  const isAlt = rowIndex % 2 === 0;
  const bgColor = isAlt ? THEME.lightGray : THEME.white;
  
  row.eachCell((cell, colNumber) => {
    // Special background for status rows
    let cellBg = bgColor;
    let cellFontColor = THEME.darkGray;
    
    if (statusColumn && statusValue) {
      if (statusValue === 'Paid' || statusValue === 'Settled') {
        cellBg = THEME.successBg;
        cellFontColor = THEME.success;
      } else if (statusValue === 'Pending') {
        cellBg = THEME.warningBg;
        cellFontColor = THEME.warning;
      }
    }
    
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: cellBg }
    };
    cell.font = {
      color: { argb: cellFontColor },
      size: 10,
      name: 'Calibri'
    };
    cell.border = {
      top: { style: 'thin', color: { argb: THEME.mediumGray } },
      bottom: { style: 'thin', color: { argb: THEME.mediumGray } },
      left: { style: 'thin', color: { argb: THEME.mediumGray } },
      right: { style: 'thin', color: { argb: THEME.mediumGray } }
    };
    cell.alignment = { vertical: 'middle', wrapText: false };
  });
  row.height = 22;
};

// Style total/summary row (bold with accent color)
export const styleTotalRow = (row, fillColor = THEME.accent) => {
  row.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: fillColor }
    };
    cell.font = {
      bold: true,
      color: { argb: THEME.headerText },
      size: 11,
      name: 'Calibri'
    };
    cell.border = {
      top: { style: 'medium', color: { argb: THEME.primary } },
      bottom: { style: 'medium', color: { argb: THEME.primary } },
      left: { style: 'thin', color: { argb: THEME.mediumGray } },
      right: { style: 'thin', color: { argb: THEME.mediumGray } }
    };
    cell.alignment = { vertical: 'middle' };
  });
  row.height = 26;
};

// Add a title block at the top of the sheet
export const addTitleBlock = (worksheet, title, subtitle, columnsCount = 8) => {
  // Title row
  const titleRow = worksheet.addRow([title]);
  worksheet.mergeCells(titleRow.number, 1, titleRow.number, columnsCount);
  titleRow.getCell(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: THEME.primary }
  };
  titleRow.getCell(1).font = {
    bold: true,
    color: { argb: THEME.headerText },
    size: 18,
    name: 'Calibri'
  };
  titleRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
  titleRow.height = 38;
  
  // Subtitle row
  if (subtitle) {
    const subtitleRow = worksheet.addRow([subtitle]);
    worksheet.mergeCells(subtitleRow.number, 1, subtitleRow.number, columnsCount);
    subtitleRow.getCell(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: THEME.accent }
    };
    subtitleRow.getCell(1).font = {
      italic: true,
      color: { argb: THEME.headerText },
      size: 11,
      name: 'Calibri'
    };
    subtitleRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'center' };
    subtitleRow.height = 24;
  }
  
  // Blank spacer row
  worksheet.addRow([]);
};

// Auto-size all columns (with min/max bounds)
export const autoSizeColumns = (worksheet, minWidth = 12, maxWidth = 40) => {
  worksheet.columns.forEach((column) => {
    let maxLen = minWidth;
    column.eachCell({ includeEmpty: false }, (cell) => {
      const len = cell.value ? String(cell.value).length : 0;
      if (len > maxLen) maxLen = len;
    });
    column.width = Math.min(maxLen + 2, maxWidth);
  });
};

// Save workbook as xlsx file
export const saveWorkbook = async (workbook, filename) => {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  saveAs(blob, filename);
};

// ==================== HIGH-LEVEL EXCEL EXPORT ====================

// One-call professional Excel export
// data: array of objects (column headers from object keys)
// options: { title, subtitle, currencyColumns, statusColumn, sheetName, filename }
export const exportStyledExcel = async (data, options = {}) => {
  const {
    title = 'Report',
    subtitle = '',
    currencyColumns = [],
    statusColumn = null,
    sheetName = 'Report',
    filename = 'report.xlsx',
    showSummary = false,
    summaryColumns = []  // columns to sum at bottom
  } = options;
  
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Finance Hub';
  workbook.created = new Date();
  
  const sheet = workbook.addWorksheet(sheetName, {
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true }
  });
  
  if (!data || data.length === 0) {
    addTitleBlock(sheet, title, subtitle || 'No data available', 4);
    sheet.addRow(['No records found.']);
    autoSizeColumns(sheet);
    await saveWorkbook(workbook, filename);
    return;
  }
  
  const columns = Object.keys(data[0]);
  
  // Title block
  addTitleBlock(sheet, title, subtitle, columns.length);
  
  // Header row
  const headerRow = sheet.addRow(columns);
  styleHeaderRow(headerRow);
  
  // Data rows
  data.forEach((item, idx) => {
    const values = columns.map(col => {
      const val = item[col];
      return val !== undefined && val !== null ? val : '';
    });
    const dataRow = sheet.addRow(values);
    
    const statusVal = statusColumn ? item[statusColumn] : null;
    styleDataRow(dataRow, idx, statusColumn, statusVal);
    
    // Format currency columns
    currencyColumns.forEach((colName) => {
      const colIdx = columns.indexOf(colName);
      if (colIdx >= 0) {
        const cell = dataRow.getCell(colIdx + 1);
        cell.numFmt = '₹#,##0.00';
        cell.alignment = { ...cell.alignment, horizontal: 'right' };
      }
    });
  });
  
  // Summary/Total row
  if (showSummary && summaryColumns.length > 0) {
    const totals = {};
    summaryColumns.forEach((col) => {
      totals[col] = data.reduce((sum, row) => sum + (parseFloat(row[col]) || 0), 0);
    });
    const totalValues = columns.map((col, idx) => {
      if (idx === 0) return 'TOTAL';
      return totals[col] !== undefined ? totals[col] : '';
    });
    const totalRow = sheet.addRow(totalValues);
    styleTotalRow(totalRow);
    summaryColumns.forEach((colName) => {
      const colIdx = columns.indexOf(colName);
      if (colIdx >= 0) {
        totalRow.getCell(colIdx + 1).numFmt = '₹#,##0.00';
        totalRow.getCell(colIdx + 1).alignment = { horizontal: 'right', vertical: 'middle' };
      }
    });
  }
  
  // Freeze header (3 rows: title + subtitle + spacer + header = freeze at row 5)
  sheet.views = [{ state: 'frozen', ySplit: subtitle ? 4 : 3 }];
  
  autoSizeColumns(sheet);
  await saveWorkbook(workbook, filename);
};

// ==================== STYLED WORD EXPORT (1/4 A4) ====================
// Returns HTML string for Word export with professional colored format
// kind: 'po' | 'co'
export const buildStyledCreditNoteHTML = ({ entry, kind, supplier, supplierGst, today, fmtINR }) => {
  let itemRowsHTML = '';
  let summaryRowsHTML = '';
  let docNo = '';
  let docDate = '';

  if (kind === 'po') {
    docNo = entry.invoice_no;
    docDate = entry.invoice_date;
    const taxable = (entry.gross || 0) - ((entry.gross || 0) * (entry.discount || 0) / 100);
    (entry.ref_items || []).forEach((ri, i) => {
      const altBg = i % 2 === 0 ? '#f8fafc' : '#ffffff';
      itemRowsHTML += `<tr style="background:${altBg}"><td style="padding:1px 2px;text-align:center">${i + 1}</td><td style="padding:1px 2px">${ri.item || ''}</td><td style="padding:1px 2px;text-align:right">${ri.qty || 0}</td></tr>`;
    });
    if (!itemRowsHTML) itemRowsHTML = `<tr><td colspan="3" style="padding:2px;text-align:center;font-style:italic;color:#777">No items</td></tr>`;
    summaryRowsHTML = `
      <tr><td style="padding:1px 2px">Gross</td><td style="padding:1px 2px;text-align:right">${fmtINR(entry.gross)}</td></tr>
      <tr style="background:#f8fafc"><td style="padding:1px 2px">Disc (${entry.discount || 0}%)</td><td style="padding:1px 2px;text-align:right">${fmtINR((entry.gross || 0) * (entry.discount || 0) / 100)}</td></tr>
      <tr><td style="padding:1px 2px">Taxable</td><td style="padding:1px 2px;text-align:right">${fmtINR(taxable)}</td></tr>
      <tr style="background:#f8fafc"><td style="padding:1px 2px">CGST (${entry.cgst || 0}%)</td><td style="padding:1px 2px;text-align:right">${fmtINR((entry.gst_amount || 0) / 2)}</td></tr>
      <tr><td style="padding:1px 2px">SGST (${entry.sgst || 0}%)</td><td style="padding:1px 2px;text-align:right">${fmtINR((entry.gst_amount || 0) / 2)}</td></tr>
      <tr style="background:#f8fafc"><td style="padding:1px 2px">Round Off</td><td style="padding:1px 2px;text-align:right">${fmtINR(entry.round_off)}</td></tr>
      <tr style="background:#0d9488;color:#fff;font-weight:bold"><td style="padding:2px 2px">NET CREDIT</td><td style="padding:2px 2px;text-align:right">${fmtINR(entry.net)}</td></tr>
    `;
  } else {
    docNo = entry.challan;
    docDate = entry.date;
    (entry.items || []).forEach((it, i) => {
      const altBg = i % 2 === 0 ? '#f8fafc' : '#ffffff';
      itemRowsHTML += `<tr style="background:${altBg}">
        <td style="padding:1px 2px;text-align:center">${i + 1}</td>
        <td style="padding:1px 2px">${it.name || ''}${it.description ? ' - ' + it.description : ''}</td>
        <td style="padding:1px 2px;text-align:right">${it.qty || 0}</td>
        <td style="padding:1px 2px;text-align:right">${fmtINR(it.rate)}</td>
        <td style="padding:1px 2px;text-align:right">${fmtINR(it.total)}</td>
      </tr>`;
    });
    if (!itemRowsHTML) itemRowsHTML = `<tr><td colspan="5" style="padding:2px;text-align:center;font-style:italic;color:#777">No items</td></tr>`;
    const netAmt = (entry.final_amount || 0) - (entry.discount || 0);
    summaryRowsHTML = `
      <tr><td style="padding:1px 2px">Total Qty</td><td style="padding:1px 2px;text-align:right">${entry.total_qty || 0}</td></tr>
      <tr style="background:#f8fafc"><td style="padding:1px 2px">Subtotal</td><td style="padding:1px 2px;text-align:right">${fmtINR(entry.final_amount)}</td></tr>
      <tr><td style="padding:1px 2px">Discount</td><td style="padding:1px 2px;text-align:right">${fmtINR(entry.discount)}</td></tr>
      <tr style="background:#0d9488;color:#fff;font-weight:bold"><td style="padding:2px 2px">NET CREDIT</td><td style="padding:2px 2px;text-align:right">${fmtINR(netAmt)}</td></tr>
    `;
  }

  const itemsTableHeader = kind === 'po'
    ? `<tr style="background:#1f3a8a;color:#fff"><th style="padding:1px 2px;width:10%">#</th><th style="padding:1px 2px;text-align:left">Item</th><th style="padding:1px 2px;width:20%;text-align:right">Qty</th></tr>`
    : `<tr style="background:#1f3a8a;color:#fff"><th style="padding:1px 2px;width:6%">#</th><th style="padding:1px 2px;text-align:left">Item</th><th style="padding:1px 2px;width:10%;text-align:right">Qty</th><th style="padding:1px 2px;width:18%;text-align:right">Rate</th><th style="padding:1px 2px;width:20%;text-align:right">Total</th></tr>`;

  const statusBadge = entry.settled
    ? '<span style="background:#16a34a;color:#fff;padding:1px 4px;border-radius:2px;font-weight:bold;font-size:5pt">SETTLED</span>'
    : '<span style="background:#f59e0b;color:#fff;padding:1px 4px;border-radius:2px;font-weight:bold;font-size:5pt">PENDING</span>';

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8" />
<title>Credit Note ${docNo}</title>
<style>
  @page { size: 5.25cm 7.4cm; margin: 0.25cm; }
  body { font-family: 'Calibri', Arial, sans-serif; color:#222; margin:0; padding:2px; font-size:6.5pt; width: 5.25cm; }
  .brand-bar { background: linear-gradient(90deg, #1f3a8a 0%, #0d9488 100%); color:#fff; padding:3px 4px; margin-bottom:3px; border-radius:1px; }
  .title { font-size:10pt; font-weight:bold; letter-spacing:0.5px; }
  .subtitle { font-size:5pt; opacity:0.9; }
  .meta-table { width:100%; margin-top:2px; border-collapse:collapse; font-size:6pt; }
  .meta-table td { padding:0.5px 2px; vertical-align:top; }
  .meta-table .label { color:#1f3a8a; font-weight:bold; width:22mm; }
  .section-title { font-size:6.5pt; font-weight:bold; margin-top:3px; margin-bottom:1px; color:#fff; background:#1f3a8a; padding:1px 3px; border-radius:1px; }
  table.items { width:100%; border-collapse:collapse; margin-top:1px; font-size:5.5pt; }
  table.items th, table.items td { border:0.5px solid #cbd5e1; padding:1px 2px; }
  table.summary { width:100%; margin-top:2px; border-collapse:collapse; font-size:5.5pt; }
  table.summary td { border:0.5px solid #cbd5e1; padding:1px 2px; }
  .note { margin-top:3px; font-size:4.5pt; color:#64748b; font-style:italic; padding:1px; background:#f1f5f9; border-left:1px solid #0d9488; }
  .footer { margin-top:3px; display:flex; justify-content:space-between; font-size:4.5pt; }
  .sign-block { width:30%; text-align:center; border-top:0.5px solid #1f3a8a; padding-top:1px; color:#1f3a8a; font-weight:bold; }
</style>
</head>
<body>
  <div class="brand-bar">
    <div class="title">CREDIT NOTE</div>
    <div class="subtitle">${kind === 'po' ? 'PO - Goods Return' : 'CO - Goods Return'} | ${statusBadge}</div>
  </div>

  <table class="meta-table">
    <tr><td class="label">Doc No:</td><td><b>${docNo || '-'}</b></td></tr>
    <tr><td class="label">Doc Date:</td><td><b>${docDate || '-'}</b></td></tr>
    <tr><td class="label">Issued:</td><td>${today}</td></tr>
  </table>

  <div class="section-title">SUPPLIER</div>
  <table class="meta-table">
    <tr><td class="label">Name:</td><td><b>${supplier || '-'}</b></td></tr>
    ${supplierGst ? `<tr><td class="label">GST:</td><td>${supplierGst}</td></tr>` : ''}
    ${kind === 'po' && entry.ref_invoice ? `<tr><td class="label">Ref Inv:</td><td>${entry.ref_invoice}</td></tr>` : ''}
    ${kind === 'co' && entry.note ? `<tr><td class="label">Ref Chal:</td><td>${entry.note}</td></tr>` : ''}
  </table>

  <div class="section-title">ITEMS RETURNED</div>
  <table class="items">
    <thead>${itemsTableHeader}</thead>
    <tbody>${itemRowsHTML}</tbody>
  </table>

  <table class="summary">${summaryRowsHTML}</table>

  <div class="note">System-generated credit note. Amount to be credited against supplier account.</div>

  <div class="footer">
    <div class="sign-block">Prepared</div>
    <div class="sign-block">Verified</div>
    <div class="sign-block">Authorized</div>
  </div>
</body>
</html>`;
};
