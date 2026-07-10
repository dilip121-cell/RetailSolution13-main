import React, { useRef, useEffect, useCallback, useState } from 'react';
import Barcode from 'react-barcode';
import { X, Printer, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { saveAs } from 'file-saver';
import { getSettings } from '../utils/settings';

/**
 * BarcodeViewer modal — shows all barcodes generated for a purchase / co_purchase.
 *
 * Sticker layout (top → bottom):
 *   M J COLLECTION                          (firm name, top-centered)
 *   [ barcode bars (reduced height) ]       (centered)
 *   barcode number                          (centered, small)
 *   ┌─ left column ────┬─ right column ─┐
 *   │  BRAND            │    Size       │
 *   │  Item name        │    ₹ MRP      │
 *   │  Fit              │               │
 *   └───────────────────┴───────────────┘
 *
 * Props:
 *   open: boolean
 *   onClose: () => void
 *   purchase: the purchase record (purchase or co_purchase)
 *   source: 'purchase' | 'co_purchase'
 *   isDarkMode: boolean
 *   autoPrint: when true (and open) auto-opens the print sheet once
 */

// Default firm name (used until the user updates Settings).
const FIRM_NAME_FALLBACK = 'M J COLLECTION';
const getFirmName = () => (getSettings().branding?.firmName || FIRM_NAME_FALLBACK).toUpperCase();

const BarcodeViewer = ({
  open,
  onClose,
  purchase,
  source = 'purchase',
  isDarkMode = true,
  autoPrint = false,
}) => {
  const printRef = useRef(null);
  const autoPrintFiredRef = useRef(false);
  // After the legacy-barcode migration, the most useful default is to
  // reprint only the stickers that are still on the shop floor (status
  // = in_stock). Sold / supplier-returned / customer-returned pieces
  // either no longer exist physically or already left the store. The
  // shopkeeper can flip this off when they want a full reprint.
  const [printInStockOnly, setPrintInStockOnly] = useState(true);
  // Sticker grid is 3 cols × 5 rows = 15 stickers per A4 page. When the
  // shopkeeper feeds a partially-used label sheet back in, they need to
  // SKIP the already-used positions — this offset (1..15) says where the
  // FIRST barcode of the print job should land. 1=top-left, 2=right of 1,
  // 3=right of 2, 4=below 1 (row 2 col 1), …, 15=bottom-right. Only the
  // FIRST page honours the offset; subsequent pages restart from 1.
  const STICKERS_PER_PAGE = 15;
  const [startPosition, setStartPosition] = useState(1);

  const invoiceNo = purchase
    ? (source === 'co_purchase' ? purchase.challan : purchase.invoice_no)
    : '';
  const itemsList = purchase
    ? ((source === 'co_purchase' ? purchase.items : purchase.ref_items) || [])
    : [];

  // Flatten barcodes
  const allBarcodes = [];
  itemsList.forEach((it) => {
    const itemName = source === 'co_purchase' ? it.name : it.item;
    (it.barcodes || []).forEach((bc) => {
      allBarcodes.push({
        code: bc.code,
        item: itemName,
        brand: it.brand || '',
        fit: it.fit || '',
        colour: it.colour || '',
        size: bc.size || '',
        selling_price: it.selling_price || 0,
        selling_discount: it.selling_discount || 0,
        status: bc.status || 'in_stock',
      });
    });
  });

  const handlePrint = useCallback(() => {
    if (!purchase) return;
    const settings = getSettings();
    // Apply the in-stock-only filter when toggled on. The on-screen grid
    // still shows every piece so the cashier can SEE sold/returned codes;
    // only the printed sheet is filtered.
    const printPayload = printInStockOnly
      ? allBarcodes.filter((b) => (b.status || 'in_stock') === 'in_stock')
      : allBarcodes;
    if (printPayload.length === 0) {
      // Nothing to print — give the cashier a clear nudge instead of an
      // empty print preview.
      window.alert(printInStockOnly
        ? 'No IN-STOCK pieces to reprint. Untick "Only in-stock" to reprint all stickers.'
        : 'No barcodes saved for this entry.');
      return;
    }
    // Honour the partial-sheet start position by prepending (start-1) blank
    // placeholder slots so the REAL stickers land at the requested grid
    // position (1=top-left, 2=right of 1, …, 15=bottom-right). Anything
    // outside 1..STICKERS_PER_PAGE silently falls back to 1.
    const skipSlots = Math.max(0, Math.min(STICKERS_PER_PAGE - 1, Math.floor(Number(startPosition) || 1) - 1));
    const printPayloadWithOffset = skipSlots > 0
      ? [
          ...Array.from({ length: skipSlots }, () => ({ _blank: true, code: '', item: '', brand: '', fit: '', colour: '', size: '', selling_price: 0, selling_discount: 0, status: 'in_stock' })),
          ...printPayload,
        ]
      : printPayload;
    const printWindow = window.open('', '_blank', 'width=900,height=700');
    if (!printWindow) return;
    // Layout:
    //   Paper: A4 (210mm × 297mm), no page margins.
    //   Sticker block: 137mm × 145mm, anchored to the TOP edge and horizontally
    //   centered on the sheet (≈ 36.5mm left/right margin on A4).
    //   Inside the block: 3×5 = 15 stickers, equidistant, no border around each.
    const html = `
      <!doctype html><html><head><title>Barcodes ${invoiceNo}</title>
      <style>
        @page { size: A4; margin: 0; }
        html, body { margin: 0; padding: 0; background: #fff; color: #000; font-family: Arial, sans-serif; }
        .sheet {
          width: 137mm;
          height: 145mm;
          margin: 0 auto;          /* center horizontally, top-aligned */
          padding: 4mm;
          box-sizing: border-box;
          page-break-after: always;
        }
        .sheet:last-child { page-break-after: auto; }
        .grid {
          width: 100%; height: 100%;
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          grid-template-rows: repeat(5, 1fr);
          column-gap: 3mm;
          row-gap: 3mm;
        }
        .label {
          border: none;
          padding: 0.5mm 0.8mm;
          display: flex; flex-direction: column;
          overflow: hidden;
          break-inside: avoid;
          box-sizing: border-box;
        }
        .firm { font-size: ${(settings.barcode?.fonts?.firm ?? 8.5)}pt; font-weight: 800; text-align: center; letter-spacing: 0.4pt; line-height: 1; margin-bottom: 0.2mm; ${settings.barcode?.showFirmName === false ? 'display:none;' : ''} }
        .bc-wrap { flex: 0 0 auto; display: flex; align-items: center; justify-content: center; padding: 0; min-height: 0; }
        .bc-wrap svg { max-width: 100%; max-height: 100%; height: auto; display: block; }
        .num { font-family: 'Courier New', monospace; font-size: ${(settings.barcode?.fonts?.code ?? 6)}pt; letter-spacing: 0.4pt; line-height: 1; text-align: center; margin-top: 0.2mm; margin-bottom: 0.8mm; }
        .row3 { display: grid; grid-template-columns: 1fr auto; align-items: stretch; gap: 1mm; padding: 0 ${(settings.barcode?.belowSideInsetMm ?? 1)}mm; line-height: 1.15; }
        .left-block { text-align: left; min-width: 0; display: flex; flex-direction: column; justify-content: center; }
        .right-block { text-align: right; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 0.4mm; }
        .brand-name { font-weight: 800; text-transform: uppercase; font-size: ${(settings.barcode?.fonts?.brand ?? 7.5)}pt; line-height: 1.15; letter-spacing: 0.2pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .item-name { font-weight: 700; text-transform: uppercase; font-size: ${(settings.barcode?.fonts?.item ?? 7)}pt; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .fit-name { font-weight: 600; text-transform: uppercase; font-size: ${(settings.barcode?.fonts?.fit ?? 6.5)}pt; line-height: 1.15; letter-spacing: 0.2pt; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: #333; }
        .size { font-weight: 800; font-size: ${(settings.barcode?.fonts?.size ?? 9)}pt; line-height: 1.15; text-align: right; }
        .price { font-weight: 800; font-size: ${(settings.barcode?.fonts?.mrp ?? 9)}pt; line-height: 1.15; text-align: right; }
        .returned { opacity: .45 }
        .topbar { padding: 6mm; }
        @media print { .no-print { display: none } .topbar { display: none } }
      </style></head><body>
        <div class="topbar no-print">
          <button onclick="window.print()">Print</button>
          <span style="margin-left:8px">Invoice: ${invoiceNo} — Supplier: ${purchase.supplier || ''}</span>
        </div>
        <div id="root"></div>
        <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
        <script>
          const data = ${JSON.stringify(printPayloadWithOffset)};
          const FIRM = ${JSON.stringify(getFirmName())};
          const PER_PAGE = ${STICKERS_PER_PAGE};
          const root = document.getElementById('root');
          for (let p = 0; p < Math.ceil(data.length / PER_PAGE); p++) {
            const sheet = document.createElement('div');
            sheet.className = 'sheet';
            const grid = document.createElement('div');
            grid.className = 'grid';
            const slice = data.slice(p * PER_PAGE, (p + 1) * PER_PAGE);
            slice.forEach((d, j) => {
              const i = p * PER_PAGE + j;
              const div = document.createElement('div');
              // Blank "spacer" cell when the cashier is reusing a partial
              // sheet — keeps the grid alignment but prints nothing in the
              // slot so the previously-used sticker stays untouched.
              if (d._blank) {
                div.className = 'label blank';
                div.innerHTML = '&nbsp;';
                grid.appendChild(div);
                return;
              }
              div.className = 'label' + (d.status === 'returned' ? ' returned' : '');
              const sz = d.size ? d.size : '';
              const price = '₹' + (d.selling_price || 0);
              div.innerHTML =
                '<div class="firm">' + FIRM + '</div>' +
                '<div class="bc-wrap"><svg id="bc' + i + '"></svg></div>' +
                '<div class="num">' + d.code + '</div>' +
                '<div class="row3">' +
                  '<div class="left-block">' +
                    '<div class="brand-name">' + (d.brand || '') + '</div>' +
                    '<div class="item-name">' + (d.item || '') + '</div>' +
                    '<div class="fit-name">' + (d.fit || '') + '</div>' +
                  '</div>' +
                  '<div class="right-block">' +
                    '<div class="size">' + sz + '</div>' +
                    '<div class="price">' + price + '</div>' +
                  '</div>' +
                '</div>';
              grid.appendChild(div);
              setTimeout(function() {
                try {
                  JsBarcode('#bc' + i, d.code, {
                    format: 'CODE128',
                    height: 18,
                    width: 1.4,
                    fontSize: 0,
                    margin: 0,
                    displayValue: false
                  });
                } catch(e) {}
              }, 0);
            });
            sheet.appendChild(grid);
            root.appendChild(sheet);
          }
          setTimeout(function() { try { window.focus(); window.print(); } catch(e) {} }, 350);
        </script>
      </body></html>`;
    printWindow.document.write(html);
    printWindow.document.close();
  }, [purchase, invoiceNo, allBarcodes, printInStockOnly, startPosition]);

  // Auto-print: when the viewer is opened with autoPrint=true, fire once.
  useEffect(() => {
    if (open && autoPrint && !autoPrintFiredRef.current && allBarcodes.length > 0) {
      autoPrintFiredRef.current = true;
      const t = setTimeout(() => handlePrint(), 250);
      return () => clearTimeout(t);
    }
    if (!open) {
      autoPrintFiredRef.current = false;
    }
  }, [open, autoPrint, allBarcodes.length, handlePrint]);

  if (!open || !purchase) return null;

  const handleExport = () => {
    const rows = allBarcodes.map((b) => ({
      Barcode: b.code,
      Item: b.item,
      Brand: b.brand,
      Fit: b.fit,
      Colour: b.colour,
      Size: b.size,
      'Selling Price': b.selling_price,
      Discount: b.selling_discount,
      'Net Price': (b.selling_price || 0) - (b.selling_discount || 0),
      Status: b.status,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Barcodes');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    saveAs(
      new Blob([buf], { type: 'application/octet-stream' }),
      `barcodes_${invoiceNo || 'invoice'}.xlsx`
    );
  };

  const cardCls = isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-gray-200';
  const textCls = isDarkMode ? 'text-white' : 'text-gray-900';
  const subtleCls = isDarkMode ? 'text-slate-400' : 'text-gray-600';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" data-testid="barcode-viewer">
      <div className={`relative w-full max-w-5xl rounded-2xl border ${cardCls} shadow-2xl flex flex-col max-h-[90vh]`}>
        {/* Header */}
        <div className={`flex items-center justify-between p-5 border-b ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
          <div>
            <h2 className={`text-lg font-bold ${textCls}`}>Saved Barcodes</h2>
            <p className={`text-xs ${subtleCls}`}>
              Invoice: {invoiceNo} • Supplier: {purchase.supplier} • {allBarcodes.length} barcode(s)
            </p>
            {/* Status counts — quick read of every barcode's current position */}
            {allBarcodes.length > 0 && (() => {
              const counts = allBarcodes.reduce((acc, b) => {
                const k = (b.status || 'in_stock').toLowerCase();
                acc[k] = (acc[k] || 0) + 1;
                return acc;
              }, {});
              const pill = (c) => 'text-[10px] font-semibold px-2 py-0.5 rounded border tracking-wide ' + c;
              return (
                <div className="flex flex-wrap gap-2 mt-2" data-testid="barcode-status-summary">
                  <span className={pill('bg-emerald-100 text-emerald-700 border-emerald-300')}>In Stock · {counts.in_stock || 0}</span>
                  <span className={pill('bg-rose-100 text-rose-700 border-rose-300')}>Sold · {counts.sold || 0}</span>
                  <span className={pill('bg-amber-100 text-amber-700 border-amber-300')}>Returned to Supp. · {counts.returned || 0}</span>
                  <span className={pill('bg-sky-100 text-sky-700 border-sky-300')}>Cust. Returned · {counts.customer_returned || 0}</span>
                </div>
              );
            })()}
          </div>
          <div className="flex items-center gap-2">
            {/* Print filter — defaults to in-stock only so the most common
                use case (reprint stickers after the barcode migration)
                doesn't waste paper on already-sold / returned pieces. */}
            <label
              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-xs cursor-pointer ${isDarkMode ? 'bg-slate-800 border-slate-600 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-700'}`}
              title="When ticked, the printed sheet only contains barcodes still in stock"
              data-testid="barcode-instock-only-label"
            >
              <input
                type="checkbox"
                checked={printInStockOnly}
                onChange={(e) => setPrintInStockOnly(e.target.checked)}
                data-testid="barcode-instock-only-toggle"
                className="w-4 h-4 accent-emerald-600"
              />
              Only in-stock
            </label>
            {/* Partial-sheet start position — lets the cashier reuse a
                sheet whose first few labels have already been peeled off.
                1 = top-left, 2 = right of 1, 3 = right of 2, 4 = below 1
                (row 2 col 1), …, 15 = bottom-right. Default 1 (fresh
                sheet). Each subsequent printed page restarts from 1. */}
            <label
              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-xs ${isDarkMode ? 'bg-slate-800 border-slate-600 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-700'}`}
              title="Pick the sticker slot where the FIRST barcode should land on the sheet. 1=top-left … 15=bottom-right. Lets you reuse a partially-used label sheet."
              data-testid="barcode-start-position-label"
            >
              Start at #
              <input
                type="number"
                min={1}
                max={STICKERS_PER_PAGE}
                step={1}
                value={startPosition}
                onChange={(e) => {
                  const v = Math.max(1, Math.min(STICKERS_PER_PAGE, Math.floor(Number(e.target.value) || 1)));
                  setStartPosition(v);
                }}
                data-testid="barcode-start-position-input"
                className={`w-12 text-center px-1 py-0.5 rounded border text-xs font-semibold ${isDarkMode ? 'bg-slate-900 border-slate-600 text-white' : 'bg-white border-slate-300 text-slate-900'}`}
              />
              <span className="text-[10px] opacity-70">/ {STICKERS_PER_PAGE}</span>
            </label>
            <button onClick={handlePrint} className="px-3 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg flex items-center gap-2 text-sm" data-testid="barcode-print-btn">
              <Printer className="w-4 h-4" /> Print / Reprint
            </button>
            <button onClick={handleExport} className="px-3 py-2 bg-green-500 hover:bg-green-600 text-white rounded-lg flex items-center gap-2 text-sm" data-testid="barcode-export-btn">
              <Download className="w-4 h-4" /> Export
            </button>
            <button onClick={onClose} className={`p-2 rounded-lg ${isDarkMode ? 'hover:bg-slate-700' : 'hover:bg-gray-100'}`} data-testid="barcode-close-btn">
              <X className={`w-5 h-5 ${textCls}`} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto" ref={printRef}>
          {allBarcodes.length === 0 ? (
            <div className={`text-center py-10 ${subtleCls}`}>
              No barcodes saved for this entry. (Items added with the old method don't include barcodes.)
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {allBarcodes.map((b, i) => {
                const price = b.selling_price || 0;
                const st = (b.status || 'in_stock').toLowerCase();
                // Visual status — shown for EVERY barcode so the user can
                // tell at-a-glance whether the piece is still in stock,
                // already sold, was returned to the supplier, or was
                // customer-returned (which sends it back into stock).
                const STATUS = {
                  in_stock:          { label: 'IN STOCK',          cls: 'bg-emerald-100 text-emerald-700 border border-emerald-300', dim: false },
                  sold:              { label: 'SOLD',              cls: 'bg-rose-100 text-rose-700 border border-rose-300',           dim: true  },
                  returned:          { label: 'RETURNED TO SUPP.', cls: 'bg-amber-100 text-amber-700 border border-amber-300',         dim: true  },
                  customer_returned: { label: 'CUST. RETURNED',    cls: 'bg-sky-100 text-sky-700 border border-sky-300',               dim: false },
                };
                const meta = STATUS[st] || STATUS.in_stock;
                return (
                  <div
                    key={i}
                    className={`rounded-lg p-3 border bg-white border-gray-300 flex flex-col ${meta.dim ? 'opacity-60' : ''}`}
                    style={{ minHeight: '152px' }}
                    data-testid={`barcode-card-${b.code}`}
                  >
                    <div className="text-center text-[13px] font-extrabold tracking-wider text-gray-900 leading-none">{getFirmName()}</div>
                    <div className="flex items-center justify-center my-1">
                      <Barcode value={b.code} format="CODE128" height={28} width={1.5} displayValue={false} margin={0} />
                    </div>
                    <div className="text-center font-mono text-[10px] tracking-wider text-gray-800 leading-none mb-1">{b.code}</div>
                    <div className="grid grid-cols-[1fr_auto] items-stretch gap-1 px-2 text-gray-900 leading-tight">
                      <div className="text-left min-w-0 flex flex-col justify-center">
                        <div className="font-extrabold uppercase truncate text-[11px] tracking-wide" data-testid="barcode-brand-name">{b.brand || ''}</div>
                        <div className="font-bold uppercase truncate text-[10.5px]" data-testid="barcode-item-name">{b.item || ''}</div>
                        <div className="font-semibold uppercase truncate text-[9.5px] text-gray-700" data-testid="barcode-fit-name">{b.fit || ''}</div>
                      </div>
                      <div className="text-right min-w-0 flex flex-col justify-center gap-0.5">
                        <div className="font-extrabold text-[12px] leading-none">{b.size || ''}</div>
                        <div className="font-extrabold text-[12px] leading-none">₹{price}</div>
                      </div>
                    </div>
                    <div className={`mt-1 self-end text-[9px] px-1.5 py-0.5 rounded font-semibold tracking-wide ${meta.cls}`} data-testid={`barcode-status-${b.code}`}>
                      {meta.label}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default BarcodeViewer;
