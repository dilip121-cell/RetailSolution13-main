import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import Barcode from 'react-barcode';
import { X, ScanLine, AlertTriangle } from 'lucide-react';
import { API } from '../App';
import { getSettings } from '../utils/settings';

/**
 * StockCheckModal — quick barcode lookup for the cashier.
 *
 * Opens from the Sale tab right-side button matrix. The cashier scans (or
 * types + Enter) a barcode; we hit `/api/barcodes/lookup-group/{code}`
 * (iter 25) which returns the ENTIRE purchase entry containing the scan —
 * i.e. ALL barcodes for that SKU (every size + status) — and render a
 * compact card showing the shared SKU info up top, the scanned-barcode
 * sticker preview, and a list of every barcode in the entry below it.
 * The scanned code is highlighted so the cashier can spot it at a glance.
 */
const FIRM_NAME_FALLBACK = 'M J COLLECTION';
const getFirmName = () =>
  (getSettings().branding?.firmName || FIRM_NAME_FALLBACK).toUpperCase();

const STATUS_META = {
  in_stock:          { label: 'IN STOCK',          cls: 'bg-emerald-100 text-emerald-700 border border-emerald-300', dim: false },
  sold:              { label: 'SOLD',              cls: 'bg-rose-100 text-rose-700 border border-rose-300',           dim: true  },
  returned:          { label: 'RETURNED TO SUPP.', cls: 'bg-amber-100 text-amber-700 border border-amber-300',         dim: true  },
  customer_returned: { label: 'CUST. RETURNED',    cls: 'bg-sky-100 text-sky-700 border border-sky-300',               dim: false },
};

const StockCheckModal = ({ open, onClose, isDarkMode = true }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null); // BarcodeGroupLookup
  const [error, setError] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setCode('');
      setResult(null);
      setError('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  const lookup = async () => {
    const c = code.trim();
    if (!c) return;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const res = await axios.get(`${API}/barcodes/lookup-group/${encodeURIComponent(c)}`);
      if (!res.data || !res.data.code) {
        setError('Unknown barcode — never received in stock.');
      } else {
        setResult(res.data);
      }
    } catch {
      setError('Lookup failed — barcode not on file.');
    }
    setBusy(false);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      lookup();
    }
  };

  if (!open) return null;

  const cardCls = isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-white border-gray-200';
  const textCls = isDarkMode ? 'text-white' : 'text-gray-900';
  const subCls  = isDarkMode ? 'text-slate-400' : 'text-gray-600';
  const inputCls = isDarkMode
    ? 'bg-slate-800 text-slate-100 placeholder-slate-500 border border-slate-600 focus:border-blue-400 focus:ring-2 focus:ring-blue-500/40 outline-none'
    : 'bg-white text-slate-900 placeholder-slate-400 border border-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/40 outline-none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      data-testid="stock-check-modal"
    >
      <div className={`relative w-full max-w-4xl rounded-2xl border ${cardCls} shadow-2xl flex flex-col max-h-[94vh]`}>
        {/* Header */}
        <div className={`flex items-center justify-between p-4 border-b ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-md bg-gradient-to-br from-blue-600 to-indigo-700 text-white">
              <ScanLine className="w-5 h-5" />
            </div>
            <div>
              <h2 className={`text-lg font-bold ${textCls}`}>Stock Check</h2>
              <p className={`text-xs ${subCls}`}>Scan a barcode to view ALL sizes &amp; stock for that purchase entry</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-2 rounded-lg ${isDarkMode ? 'hover:bg-slate-700' : 'hover:bg-gray-100'}`}
            data-testid="stock-check-close-btn"
          >
            <X className={`w-6 h-6 ${textCls}`} />
          </button>
        </div>

        {/* Scan input */}
        <div className={`p-4 border-b ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
          <div className={`text-xs uppercase tracking-wider ${subCls} mb-1`}>Barcode</div>
          <div className="flex gap-2">
            <input
              ref={inputRef}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Scan or type, then Enter"
              className={`flex-1 px-3 py-2 rounded-md ${inputCls} font-mono text-base`}
              data-testid="stock-check-input"
            />
            <button
              onClick={lookup}
              disabled={busy || !code.trim()}
              className="px-4 py-2 rounded-md bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white text-sm font-semibold disabled:opacity-50"
              data-testid="stock-check-lookup-btn"
            >
              {busy ? 'Looking…' : 'Lookup'}
            </button>
          </div>
        </div>

        {/* Result body */}
        <div className="p-4 overflow-y-auto">
          {error && (
            <div
              className="flex items-start gap-2 p-3 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-500"
              data-testid="stock-check-error"
            >
              <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <div className="text-sm font-medium">{error}</div>
            </div>
          )}

          {!error && !result && (
            <div className={`text-center py-10 ${subCls} text-base`} data-testid="stock-check-empty">
              No barcode scanned yet.
            </div>
          )}

          {result && (() => {
            const scannedSt = (result.scanned_status || 'in_stock').toLowerCase();
            const scannedMeta = STATUS_META[scannedSt] || STATUS_META.in_stock;
            const price = Number(result.selling_price || 0);
            // Sort barcodes so IN_STOCK rises first, sold/returned sink to
            // the bottom. Within the same status, sort by size for a
            // predictable display.
            const order = { in_stock: 0, customer_returned: 1, sold: 2, returned: 3 };
            const sorted = [...(result.barcodes || [])].sort((a, b) => {
              const oa = order[(a.status || 'in_stock').toLowerCase()] ?? 4;
              const ob = order[(b.status || 'in_stock').toLowerCase()] ?? 4;
              if (oa !== ob) return oa - ob;
              return String(a.size || '').localeCompare(String(b.size || ''), undefined, { numeric: true });
            });
            return (
              <div className="flex flex-col gap-4" data-testid="stock-check-result">
                {/* ===== Shared SKU info card ===== */}
                <div className={`grid grid-cols-3 gap-3 p-3 rounded-lg border ${isDarkMode ? 'bg-slate-800/70 border-slate-600' : 'bg-slate-50 border-slate-300'}`}>
                  <div className="col-span-2 flex flex-col">
                    <div className={`text-[11px] uppercase tracking-wider ${subCls}`}>Brand · Item</div>
                    <div className={`font-extrabold text-xl ${textCls}`} data-testid="stock-check-brand">{result.brand || '—'}</div>
                    <div className={`font-bold text-base ${textCls}`} data-testid="stock-check-item">{result.item || '—'}</div>
                    <div className={`text-sm ${subCls}`} data-testid="stock-check-fit-colour">
                      {[result.fit, result.colour].filter(Boolean).join(' · ') || '—'}
                    </div>
                  </div>
                  <div className="flex flex-col items-end justify-center">
                    <div className={`text-[11px] uppercase tracking-wider ${subCls}`}>MRP</div>
                    <div className={`font-extrabold text-3xl ${textCls}`} data-testid="stock-check-price">₹{price}</div>
                  </div>
                </div>

                {/* ===== Source + count strip ===== */}
                <div className={`grid grid-cols-4 gap-2 text-sm ${textCls}`}>
                  <div className={`px-3 py-2 rounded ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
                    <div className={`text-[10px] uppercase tracking-wider ${subCls}`}>Source</div>
                    <div className="font-semibold capitalize" data-testid="stock-check-source">
                      {(result.source || '').replace('_', ' ')}
                    </div>
                  </div>
                  <div className={`px-3 py-2 rounded ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
                    <div className={`text-[10px] uppercase tracking-wider ${subCls}`}>Invoice / Challan</div>
                    <div className="font-semibold truncate" data-testid="stock-check-invoice">
                      {result.invoice_no || '—'}
                    </div>
                  </div>
                  <div className={`px-3 py-2 rounded ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
                    <div className={`text-[10px] uppercase tracking-wider ${subCls}`}>Supplier</div>
                    <div className="font-semibold truncate" data-testid="stock-check-supplier">
                      {result.supplier || '—'}
                    </div>
                  </div>
                  <div className={`px-3 py-2 rounded ${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'}`}>
                    <div className={`text-[10px] uppercase tracking-wider ${subCls}`}>Stock</div>
                    <div className="font-bold text-base" data-testid="stock-check-stock-count">
                      <span className="text-emerald-500">{result.in_stock_count ?? 0}</span>
                      <span className={subCls}> / {result.total_count ?? 0}</span>
                    </div>
                  </div>
                </div>

                {/* ===== Scanned-barcode sticker preview ===== */}
                <div className="flex flex-col items-center" data-testid="stock-check-sticker">
                  <div
                    className={`relative rounded-lg p-3 border-2 bg-white border-gray-400 shadow-md flex flex-col ${scannedMeta.dim ? 'opacity-60' : ''}`}
                  >
                    <div
                      className="flex flex-col"
                      style={{ width: '420px', padding: '6px 10px' }}
                    >
                      <div
                        className="text-center font-extrabold tracking-wider text-gray-900 leading-none"
                        style={{ fontSize: '20px', letterSpacing: '1.4px', marginBottom: '4px' }}
                      >
                        {getFirmName()}
                      </div>
                      <div className="flex items-center justify-center" style={{ margin: '6px 0' }}>
                        <Barcode value={result.code} format="CODE128" height={64} width={2.8} displayValue={false} margin={0} />
                      </div>
                      <div
                        className="text-center font-mono text-gray-900 leading-none"
                        style={{ fontSize: '14px', letterSpacing: '1.2px', marginTop: '4px', marginBottom: '10px' }}
                      >
                        {result.code}
                      </div>
                      <div
                        className="grid items-stretch text-gray-900 leading-tight"
                        style={{ gridTemplateColumns: '1fr auto', gap: '8px', padding: '0 8px', lineHeight: 1.15 }}
                      >
                        <div className="text-left min-w-0 flex flex-col justify-center">
                          <div className="font-extrabold uppercase truncate" style={{ fontSize: '18px', letterSpacing: '0.6px' }}>{result.brand || ''}</div>
                          <div className="font-bold uppercase truncate" style={{ fontSize: '16px' }}>{result.item || ''}</div>
                          <div className="font-semibold uppercase truncate text-gray-700" style={{ fontSize: '15px', letterSpacing: '0.4px' }}>{result.fit || ''}</div>
                        </div>
                        <div className="text-right min-w-0 flex flex-col justify-center" style={{ gap: '3px' }}>
                          <div className="font-extrabold" style={{ fontSize: '22px', lineHeight: 1 }} data-testid="stock-check-size">{result.scanned_size || ''}</div>
                          <div className="font-extrabold" style={{ fontSize: '22px', lineHeight: 1 }}>₹{price}</div>
                        </div>
                      </div>
                    </div>
                    <div className={`absolute top-2 right-2 text-[10px] px-2 py-0.5 rounded font-semibold tracking-wide ${scannedMeta.cls}`} data-testid="stock-check-status">
                      {scannedMeta.label}
                    </div>
                  </div>
                </div>

                {/* ===== Full entry barcode list ===== */}
                <div>
                  <div className={`text-xs uppercase tracking-wider font-bold mb-2 ${subCls}`}>
                    All Barcodes in this Purchase Entry ({result.total_count ?? 0} pcs)
                  </div>
                  <div className="overflow-x-auto rounded-lg border max-h-[40vh] overflow-y-auto"
                       style={{ borderColor: isDarkMode ? '#475569' : '#cbd5e1' }}>
                    <table className="w-full text-sm" data-testid="stock-check-barcode-list">
                      <thead className={`sticky top-0 ${isDarkMode ? 'bg-slate-700' : 'bg-slate-200'}`}>
                        <tr className={isDarkMode ? 'text-slate-200' : 'text-slate-800'}>
                          <th className="px-3 py-2 text-left text-xs uppercase tracking-wider">#</th>
                          <th className="px-3 py-2 text-left text-xs uppercase tracking-wider">Barcode</th>
                          <th className="px-3 py-2 text-left text-xs uppercase tracking-wider">Size</th>
                          <th className="px-3 py-2 text-left text-xs uppercase tracking-wider">Status</th>
                        </tr>
                      </thead>
                      <tbody className={textCls}>
                        {sorted.map((bc, i) => {
                          const st = (bc.status || 'in_stock').toLowerCase();
                          const m = STATUS_META[st] || STATUS_META.in_stock;
                          const isScanned = bc.code === result.code;
                          const highlightCls = isScanned
                            ? (isDarkMode ? 'bg-blue-700/40 border-l-4 border-blue-400' : 'bg-blue-100 border-l-4 border-blue-500')
                            : (isDarkMode ? 'border-l-4 border-transparent' : 'border-l-4 border-transparent');
                          return (
                            <tr
                              key={`${bc.code}-${i}`}
                              data-testid={`stock-check-barcode-row-${i}`}
                              className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-200'} ${highlightCls} ${m.dim ? 'opacity-70' : ''}`}
                            >
                              <td className="px-3 py-2 text-sm">{i + 1}</td>
                              <td className="px-3 py-2 font-mono text-xs">
                                {bc.code}
                                {isScanned && (
                                  <span className="ml-2 inline-block px-1.5 py-0.5 rounded bg-blue-500 text-white text-[10px] font-bold tracking-wide" data-testid="stock-check-scanned-badge">SCANNED</span>
                                )}
                              </td>
                              <td className="px-3 py-2 font-semibold">{bc.size || '-'}</td>
                              <td className="px-3 py-2">
                                <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold tracking-wide ${m.cls}`}>
                                  {m.label}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
};

export default StockCheckModal;
