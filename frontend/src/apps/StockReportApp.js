import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  Boxes, Search, X, Filter, CheckCircle2, Eye, ChevronLeft, FileText,
} from 'lucide-react';
import { AppWrapper, API } from '../App';

const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const StockReportApp = ({ onBack, isDarkMode, toggleTheme }) => {
  const [activeTab, setActiveTab] = useState('summary');
  const [summary, setSummary] = useState([]);
  const [loading, setLoading] = useState(false);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRow, setDetailRow] = useState(null);
  const [detailData, setDetailData] = useState(null);

  const openDetail = async (row) => {
    setDetailRow(row);
    setActiveTab('detail');
    setDetailData(null);
    setDetailLoading(true);
    try {
      const res = await axios.get(`${API}/stock-summary/sku-detail`, {
        params: {
          item: row.item || '',
          brand: row.brand || '',
          fit: row.fit || '',
          colour: row.colour || row.color || '',
          mrp: Number(row.mrp || 0),
        },
      });
      setDetailData(res.data);
    } catch (e) {
      console.error('SKU detail load failed', e);
      setDetailData({ barcodes: [], counts: {}, supplier_returned: 0 });
    } finally {
      setDetailLoading(false);
    }
  };
  const closeDetail = () => { setDetailRow(null); setDetailData(null); setActiveTab('summary'); };

  // Draft + applied filters
  const [dQuery, setDQuery] = useState('');
  const [dItem, setDItem] = useState('');
  const [dBrand, setDBrand] = useState('');
  const [dFit, setDFit] = useState('');
  const [dColour, setDColour] = useState('');
  const [dBarcode, setDBarcode] = useState('');
  const [dParty, setDParty] = useState('');
  const [dSize, setDSize] = useState('');
  const [dMrp, setDMrp] = useState('');
  const [dFrom, setDFrom] = useState('');
  const [dTo, setDTo] = useState('');
  const [allRows, setAllRows] = useState([]); // unfiltered, feeds the dropdowns

  const [applied, setApplied] = useState({
    query: '', item: '', brand: '', fit: '', colour: '', barcode: '',
    party: '', size: '', mrp: '', from: '', to: '',
  });

  const cardBg = isDarkMode ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-gray-200 shadow-sm';
  const inputCls = isDarkMode ? 'bg-slate-700 border-slate-600 text-white placeholder-slate-400' : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400';
  const textMain = isDarkMode ? 'text-white' : 'text-gray-900';
  const textSub = isDarkMode ? 'text-slate-400' : 'text-gray-600';
  const headRow = isDarkMode ? 'bg-slate-700/60 text-slate-200' : 'bg-gray-200 text-gray-800';
  const rowBorder = isDarkMode ? 'border-slate-700' : 'border-gray-200';
  const statBox = isDarkMode ? 'bg-slate-900/60 border border-slate-700' : 'bg-slate-100 border border-slate-200';
  const subRowBg = isDarkMode ? 'bg-slate-900/40' : 'bg-indigo-50/40';

  const load = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/stock-summary`, { params: { date_from: applied.from, date_to: applied.to } });
      const data = res.data;
      const list = Array.isArray(data) ? data : (data?.rows || data?.items || []);
      setSummary(list);
      if (!applied.from && !applied.to) setAllRows(list);
    } catch (e) {
      console.error('Stock load failed', e);
      setSummary([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [applied.from, applied.to]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = (applied.query || '').trim().toLowerCase();
  const iName = (applied.item || '').trim().toLowerCase();
  const iBrand = (applied.brand || '').trim().toLowerCase();
  const iFit = (applied.fit || '').trim().toLowerCase();
  const iColour = (applied.colour || '').trim().toLowerCase();
  const iBarcode = (applied.barcode || '').trim().toLowerCase();
  const iParty = (applied.party || '').trim().toLowerCase();
  const iSize = (applied.size || '').trim().toLowerCase();
  const mrpExact = applied.mrp === '' ? null : Number(applied.mrp);

  // True when ONLY the size filter or ONLY the party filter is applied
  // (and no other filter is active). In that mode each matching row is
  // expanded with per-size sub-rows underneath.
  const onlySize = !!iSize && !iName && !iBrand && !iFit && !iColour && !iBarcode && !iParty && mrpExact === null && !q;
  const onlyParty = !!iParty && !iName && !iBrand && !iFit && !iColour && !iBarcode && !iSize && mrpExact === null && !q;
  const expandMode = onlySize || onlyParty;

  const passColumnFilters = (r) => {
    if (iName && (r.item || '').trim().toLowerCase() !== iName) return false;
    if (iBrand && (r.brand || '').trim().toLowerCase() !== iBrand) return false;
    if (iFit && (r.fit || '').trim().toLowerCase() !== iFit) return false;
    if (iColour && (r.colour || r.color || '').trim().toLowerCase() !== iColour) return false;
    if (iBarcode) {
      const codes = (r.barcodes || []).map(c => String(c).toLowerCase());
      if (!codes.includes(iBarcode)) return false;
    }
    if (iParty && (r.party || '').trim().toLowerCase() !== iParty) return false;
    if (iSize) {
      const sizes = Object.keys(r.sizes_breakdown || {}).map(s => String(s).toLowerCase());
      if (!sizes.includes(iSize)) return false;
    }
    if (mrpExact !== null && !Number.isNaN(mrpExact)) {
      if (Number(r.mrp || 0) !== mrpExact) return false;
    }
    return true;
  };
  const passSearch = (r) => !q || JSON.stringify(r).toLowerCase().includes(q);

  const filteredSummary = useMemo(
    () => summary.filter((r) => passColumnFilters(r) && passSearch(r)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [summary, applied]
  );

  // Pretty list of sizes (visible string for the Sizes column).
  const sizesLabel = (r) => Object.keys(r.sizes_breakdown || {}).join(', ') || '—';

  // For the "size filter alone" expand mode we only want sub-rows whose
  // size label matches the filter.
  const subRowsForExpand = (r) => {
    const entries = Object.entries(r.sizes_breakdown || {});
    if (onlySize) {
      return entries.filter(([sz]) => String(sz).toLowerCase() === iSize);
    }
    return entries;
  };

  const totals = useMemo(() => {
    const t = { inward: 0, sold: 0, returned: 0, on_hand: 0, mrp_value: 0, purchase_value: 0, bought_value: 0 };
    filteredSummary.forEach((r) => {
      t.inward += Number(r.inward || 0);
      t.sold += Number(r.sold || 0);
      t.returned += Number(r.returned || 0);
      const oh = Number(r.on_hand ?? 0);
      t.on_hand += oh;
      t.mrp_value += oh * Number(r.mrp || 0);
      t.purchase_value += oh * Number(r.net_purchase_price || 0);
      t.bought_value += Number(r.inward || 0) * Number(r.net_purchase_price || 0);
    });
    return t;
  }, [filteredSummary]);

  const applyFilters = () => {
    setApplied({
      query: dQuery, item: dItem, brand: dBrand, fit: dFit, colour: dColour,
      barcode: dBarcode, party: dParty, size: dSize, mrp: dMrp, from: dFrom, to: dTo,
    });
  };

  const clearFilters = () => {
    setDQuery(''); setDItem(''); setDBrand(''); setDFit(''); setDColour('');
    setDBarcode(''); setDParty(''); setDSize(''); setDMrp(''); setDFrom(''); setDTo('');
    setApplied({ query: '', item: '', brand: '', fit: '', colour: '', barcode: '', party: '', size: '', mrp: '', from: '', to: '' });
  };

  const hasAnyDraft = dFrom || dTo || dItem || dBrand || dFit || dColour || dBarcode || dParty || dSize || dMrp !== '' || dQuery;
  const hasAnyApplied = applied.from || applied.to || applied.item || applied.brand || applied.fit || applied.colour || applied.barcode || applied.party || applied.size || applied.mrp !== '' || applied.query;
  const isDirty = (
    dQuery !== applied.query || dItem !== applied.item || dBrand !== applied.brand ||
    dFit !== applied.fit || dColour !== applied.colour || dBarcode !== applied.barcode ||
    dParty !== applied.party || dFrom !== applied.from || dTo !== applied.to || dSize !== applied.size || dMrp !== applied.mrp
  );
  const options = (pick) => [...new Set(allRows.flatMap((r) => [].concat(pick(r))).map((v) => String(v || '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const handleEnter = (e) => { if (e.key === 'Enter') applyFilters(); };

  const tabs = [
    { id: 'summary', label: 'Summary', icon: Boxes, enabled: true },
    { id: 'detail', label: 'Details', icon: FileText, enabled: !!detailRow },
  ];

  return (
    <AppWrapper appId="stockreport" onBack={onBack} isDarkMode={isDarkMode} toggleTheme={toggleTheme}>
      <div data-testid="stock-report-app">
        <div className={`flex gap-2 mb-3 p-1 rounded-xl border ${cardBg}`}>
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            const disabled = !t.enabled;
            return (
              <button
                key={t.id}
                data-testid={`stockreport-tab-${t.id}`}
                onClick={() => !disabled && setActiveTab(t.id)}
                disabled={disabled}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg font-medium transition-all text-sm ${
                  active
                    ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-lg'
                    : disabled
                      ? `${textSub} opacity-40 cursor-not-allowed`
                      : `${textSub} hover:${isDarkMode ? 'text-white' : 'text-gray-900'}`
                }`}
              >
                <Icon className="w-4 h-4" /> {t.label}
                {t.id === 'detail' && detailRow && (
                  <span className={`ml-1 text-[10px] px-1.5 py-0.5 rounded-full ${active ? 'bg-white/25' : 'bg-indigo-500/20 text-indigo-500'}`}>
                    {detailRow.item || '—'}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab === 'summary' && (
        <div className={`rounded-xl p-4 border ${cardBg}`}>
          <div className="flex items-center justify-between mb-3 gap-3 flex-wrap">
            <h2 className={`text-lg font-semibold ${textMain} flex items-center gap-2`}>
              <Boxes className="w-5 h-5" />
              Stock Summary
              {expandMode && (
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 font-medium ml-2 normal-case tracking-normal">
                  {onlySize ? 'Size-wise expanded view' : 'Party-wise expanded view'}
                </span>
              )}
            </h2>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative w-60">
                <Search className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${textSub}`} />
                <input
                  value={dQuery}
                  onChange={(e) => setDQuery(e.target.value)}
                  onKeyDown={handleEnter}
                  placeholder="Search anywhere…"
                  data-testid="stockreport-search"
                  className={`pl-9 pr-3 py-2 w-full rounded-lg border ${inputCls} focus:outline-none focus:ring-2 focus:ring-indigo-500`}
                />
              </div>
            </div>
          </div>

          {/* Column filters */}
          <div className={`grid grid-cols-12 gap-2 mb-3 p-3 rounded-lg ${isDarkMode ? 'bg-slate-900/40 border border-slate-700' : 'bg-slate-50 border border-slate-200'}`}>
            <div className="col-span-12 flex items-center justify-between gap-2 mb-1">
              <div className="flex items-center gap-2">
                <Filter className={`w-4 h-4 ${textSub}`} />
                <span className={`text-xs font-semibold uppercase tracking-wide ${textSub}`}>Filters</span>
                {isDirty && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-500 font-medium">
                    Unapplied changes
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={applyFilters}
                  data-testid="stockreport-apply-filter"
                  className="px-3 py-1.5 rounded-md bg-gradient-to-r from-indigo-500 to-purple-600 text-white text-xs font-semibold flex items-center gap-1 hover:opacity-90 transition"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Apply Filter
                </button>
                {(hasAnyDraft || hasAnyApplied) && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="px-3 py-1.5 rounded-md bg-rose-500/20 text-rose-500 hover:bg-rose-500/30 text-xs flex items-center gap-1"
                    data-testid="stockreport-clear-filters"
                  >
                    <X className="w-3.5 h-3.5" /> Clear
                  </button>
                )}
              </div>
            </div>
            <div className="col-span-12 md:col-span-3">
              <label className={`text-[10px] uppercase tracking-wide ${textSub}`}>Item Name</label>
              <select value={dItem} onChange={(e) => setDItem(e.target.value)} data-testid="stockreport-filter-item"
                className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${inputCls}`}>
                <option value="">All</option>
                {options((r) => r.item).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div className="col-span-6 md:col-span-2">
              <label className={`text-[10px] uppercase tracking-wide ${textSub}`}>Brand</label>
              <select value={dBrand} onChange={(e) => setDBrand(e.target.value)} data-testid="stockreport-filter-brand"
                className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${inputCls}`}>
                <option value="">All</option>
                {options((r) => r.brand).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div className="col-span-6 md:col-span-2">
              <label className={`text-[10px] uppercase tracking-wide ${textSub}`}>Fit</label>
              <select value={dFit} onChange={(e) => setDFit(e.target.value)} data-testid="stockreport-filter-fit"
                className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${inputCls}`}>
                <option value="">All</option>
                {options((r) => r.fit).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div className="col-span-6 md:col-span-2">
              <label className={`text-[10px] uppercase tracking-wide ${textSub}`}>Colour</label>
              <select value={dColour} onChange={(e) => setDColour(e.target.value)} data-testid="stockreport-filter-colour"
                className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${inputCls}`}>
                <option value="">All</option>
                {options((r) => r.colour || r.color).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div className="col-span-6 md:col-span-2">
              <label className={`text-[10px] uppercase tracking-wide ${textSub}`}>Barcode</label>
              <select value={dBarcode} onChange={(e) => setDBarcode(e.target.value)} data-testid="stockreport-filter-barcode"
                className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${inputCls}`}>
                <option value="">All</option>
                {options((r) => r.barcodes || []).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div className="col-span-12 md:col-span-1">
              <label className={`text-[10px] uppercase tracking-wide ${textSub}`}>MRP</label>
              <select value={dMrp} onChange={(e) => setDMrp(e.target.value)} data-testid="stockreport-filter-mrp"
                className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${inputCls}`}>
                <option value="">All</option>
                {options((r) => String(r.mrp || '')).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div className="col-span-6 md:col-span-4">
              <label className={`text-[10px] uppercase tracking-wide ${textSub}`}>Party (Supplier)</label>
              <select value={dParty} onChange={(e) => setDParty(e.target.value)} data-testid="stockreport-filter-party"
                className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${inputCls}`}>
                <option value="">All</option>
                {options((r) => r.party).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div className="col-span-6 md:col-span-2">
              <label className={`text-[10px] uppercase tracking-wide ${textSub}`}>Size</label>
              <select value={dSize} onChange={(e) => setDSize(e.target.value)} data-testid="stockreport-filter-size"
                className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${inputCls}`}>
                <option value="">All</option>
                {options((r) => Object.keys(r.sizes_breakdown || {})).map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div className="col-span-6 md:col-span-2">
              <label className={`text-[10px] uppercase tracking-wide ${textSub}`}>Purchased from</label>
              <input type="date" value={dFrom} onChange={(e) => setDFrom(e.target.value)} data-testid="stockreport-filter-from"
                className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${inputCls}`} />
            </div>
            <div className="col-span-6 md:col-span-2">
              <label className={`text-[10px] uppercase tracking-wide ${textSub}`}>Purchased to</label>
              <input type="date" value={dTo} onChange={(e) => setDTo(e.target.value)} data-testid="stockreport-filter-to"
                className={`mt-0.5 w-full px-2 py-1.5 rounded-md border text-sm ${inputCls}`} />
            </div>
          </div>

          {/* Totals strip */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-2 mb-3">
            <div className={`px-3 py-2 rounded-lg ${statBox}`}>
              <div className={`text-[10px] uppercase ${textSub}`}>SKUs</div>
              <div className={`text-base font-bold ${textMain}`} data-testid="stockreport-total-skus">{filteredSummary.length}</div>
            </div>
            <div className={`px-3 py-2 rounded-lg ${statBox}`}>
              <div className={`text-[10px] uppercase ${textSub}`}>Inward</div>
              <div className="text-base font-bold text-emerald-500">{totals.inward}</div>
            </div>
            <div className={`px-3 py-2 rounded-lg ${statBox}`}>
              <div className={`text-[10px] uppercase ${textSub}`}>Sold</div>
              <div className="text-base font-bold text-rose-500" data-testid="stockreport-total-sold">{totals.sold}</div>
            </div>
            <div className={`px-3 py-2 rounded-lg ${statBox}`}>
              <div className={`text-[10px] uppercase ${textSub}`}>Returned</div>
              <div className="text-base font-bold text-amber-500" data-testid="stockreport-total-returned">{totals.returned}</div>
            </div>
            <div className={`px-3 py-2 rounded-lg ${statBox}`}>
              <div className={`text-[10px] uppercase ${textSub}`}>Purchased Qty · Value</div>
              <div className={`text-base font-bold text-indigo-500`} data-testid="stockreport-total-purchase-value">{totals.inward} · {fmt(totals.bought_value)}</div>
            </div>
            <div className={`px-3 py-2 rounded-lg ${statBox}`}>
              <div className={`text-[10px] uppercase ${textSub}`}>On Hand · MRP Value</div>
              <div className={`text-base font-bold ${textMain}`} data-testid="stockreport-total-onhand">{totals.on_hand} · {fmt(totals.mrp_value)}</div>
            </div>
          </div>

          {loading ? (
            <div className={`text-center py-12 ${textSub}`}>Loading…</div>
          ) : (
            <div className="overflow-x-auto rounded-lg max-h-[55vh] overflow-y-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0">
                  <tr className={headRow}>
                    <th className="px-3 py-2 text-left">Party</th>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-left">Brand</th>
                    <th className="px-3 py-2 text-left">Fit</th>
                    <th className="px-3 py-2 text-left">Colour</th>
                    <th className="px-3 py-2 text-right">MRP</th>
                    <th className="px-3 py-2 text-left">Sizes</th>
                    <th className="px-3 py-2 text-right">Inward</th>
                    <th className="px-3 py-2 text-right">Sold</th>
                    <th className="px-3 py-2 text-right">Returned</th>
                    <th className="px-3 py-2 text-right">In Stock</th>
                    <th className="px-3 py-2 text-center">View</th>
                  </tr>
                </thead>
                <tbody data-testid="stockreport-summary-body">
                  {filteredSummary.length === 0 ? (
                    <tr><td colSpan={12} className={`text-center py-8 ${textSub}`}>No records</td></tr>
                  ) : filteredSummary.map((r, idx) => {
                    const oh = Number(r.on_hand ?? 0);
                    const sizes = Object.keys(r.sizes_breakdown || {}).join(', ') || '—';
                    const subRows = expandMode ? subRowsForExpand(r) : [];
                    return (
                      <React.Fragment key={idx}>
                        <tr className={`border-t ${rowBorder} ${textMain}`}>
                          <td className="px-3 py-2 font-medium">{r.party || '—'}</td>
                          <td className="px-3 py-2">{r.item || '—'}</td>
                          <td className="px-3 py-2">{r.brand || '—'}</td>
                          <td className="px-3 py-2">{r.fit || '—'}</td>
                          <td className="px-3 py-2">{r.colour || r.color || '—'}</td>
                          <td className="px-3 py-2 text-right">{fmt(r.mrp)}</td>
                          <td className="px-3 py-2">{sizes}</td>
                          <td className="px-3 py-2 text-right text-emerald-500">{r.inward ?? 0}</td>
                          <td className="px-3 py-2 text-right text-rose-500">{r.sold ?? 0}</td>
                          <td className="px-3 py-2 text-right text-amber-500">{r.returned ?? 0}</td>
                          <td className="px-3 py-2 text-right font-semibold">{oh}</td>
                          <td className="px-3 py-2 text-center">
                            <button type="button" onClick={() => openDetail(r)}
                              data-testid={`stockreport-view-${idx}`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-500 text-xs font-medium transition">
                              <Eye className="w-3.5 h-3.5" /> View
                            </button>
                          </td>
                        </tr>
                        {expandMode && subRows.length > 0 && (
                          <tr className={`${subRowBg}`} data-testid={`stockreport-expand-${idx}`}>
                            <td colSpan={12} className="px-6 py-2">
                              <div className={`text-[10px] uppercase tracking-wide mb-1 ${textSub}`}>
                                Size-wise breakdown
                              </div>
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className={`${textSub}`}>
                                    <th className="px-2 py-1 text-left">Size</th>
                                    <th className="px-2 py-1 text-right">Qty</th>
                                    <th className="px-2 py-1 text-right">In Stock</th>
                                    <th className="px-2 py-1 text-right">Sold</th>
                                    <th className="px-2 py-1 text-right">Returned</th>
                                    <th className="px-2 py-1 text-right">Cust. Returned</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {subRows.map(([sz, sb]) => (
                                    <tr key={sz} className={`${textMain}`}>
                                      <td className="px-2 py-1">{sz}</td>
                                      <td className="px-2 py-1 text-right">{sb.qty || 0}</td>
                                      <td className="px-2 py-1 text-right text-emerald-500 font-semibold">{sb.in_stock || 0}</td>
                                      <td className="px-2 py-1 text-right text-rose-500">{sb.sold || 0}</td>
                                      <td className="px-2 py-1 text-right text-amber-500">{sb.returned || 0}</td>
                                      <td className="px-2 py-1 text-right text-sky-500">{sb.customer_returned || 0}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        )}

        {activeTab === 'detail' && detailRow && (
          <div className={`big-tab rounded-xl border ${cardBg} overflow-hidden`} data-testid="stockreport-detail-view">
            <div className={`flex items-start justify-between gap-3 px-6 py-4 border-b ${rowBorder} flex-wrap`}>
              <div className="flex items-start gap-3">
                <button type="button" onClick={closeDetail} data-testid="stockreport-detail-back"
                  className={`mt-0.5 p-2 rounded-md hover:bg-slate-500/15 ${textSub}`} title="Back to Summary">
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <div>
                  <div className="flex items-center gap-2">
                    <Boxes className="w-5 h-5 text-indigo-500" />
                    <h3 className={`text-lg font-semibold ${textMain}`}>SKU Detail</h3>
                  </div>
                  <div className={`mt-1 text-sm ${textSub} flex flex-wrap items-center gap-x-2`}>
                    <span className={`font-semibold ${textMain}`}>{detailRow.item || '—'}</span>
                    <span>·</span><span>{detailRow.brand || '—'}</span>
                    <span>·</span><span>{detailRow.fit || '—'}</span>
                    <span>·</span><span>{detailRow.colour || detailRow.color || '—'}</span>
                    <span>·</span><span className="font-semibold">{fmt(detailRow.mrp)}</span>
                    {detailRow.party && (
                      <>
                        <span>·</span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] ${isDarkMode ? 'bg-slate-700 text-slate-200' : 'bg-slate-200 text-slate-700'}`}>
                          {detailRow.party}
                        </span>
                      </>
                    )}
                    {sizesLabel(detailRow) !== '—' && (
                      <span className={`px-2 py-0.5 rounded-full text-[10px] ${isDarkMode ? 'bg-slate-700 text-slate-200' : 'bg-slate-200 text-slate-700'}`}>
                        Sizes: {sizesLabel(detailRow)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-5">
              {detailLoading ? (
                <div className={`text-center py-12 ${textSub}`}>Loading…</div>
              ) : detailData ? (
                <>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
                    <div className={`px-3 py-2 rounded-lg ${statBox}`}>
                      <div className={`text-[10px] uppercase ${textSub}`}>Purchase Price</div>
                      <div className={`text-xl font-bold ${textMain}`} data-testid="stockreport-detail-pp">{fmt(detailRow.purchase_price)}</div>
                    </div>
                    <div className={`px-3 py-2 rounded-lg ${statBox}`}>
                      <div className={`text-[10px] uppercase ${textSub}`}>Discount</div>
                      <div className="text-xl font-bold text-amber-500" data-testid="stockreport-detail-disc">{Number(detailRow.purchase_discount || 0).toFixed(2)}%</div>
                    </div>
                    <div className={`px-3 py-2 rounded-lg ${statBox}`}>
                      <div className={`text-[10px] uppercase ${textSub}`}>Net Price</div>
                      <div className="text-xl font-bold text-indigo-500" data-testid="stockreport-detail-net">{fmt(detailRow.net_purchase_price)}</div>
                    </div>
                    <div className={`px-3 py-2 rounded-lg ${statBox}`}>
                      <div className={`text-[10px] uppercase ${textSub}`}>MRP</div>
                      <div className={`text-xl font-bold ${textMain}`}>{fmt(detailRow.mrp)}</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-5">
                    <div className={`px-3 py-2 rounded-lg ${statBox}`}>
                      <div className={`text-[10px] uppercase ${textSub}`}>Total Pieces</div>
                      <div className={`text-xl font-bold ${textMain}`} data-testid="stockreport-detail-total">{detailData.counts?.total ?? 0}</div>
                    </div>
                    <div className={`px-3 py-2 rounded-lg ${statBox}`}>
                      <div className={`text-[10px] uppercase ${textSub}`}>In Stock</div>
                      <div className="text-xl font-bold text-emerald-500" data-testid="stockreport-detail-instock">{detailData.counts?.in_stock ?? 0}</div>
                    </div>
                    <div className={`px-3 py-2 rounded-lg ${statBox}`}>
                      <div className={`text-[10px] uppercase ${textSub}`}>Sold</div>
                      <div className="text-xl font-bold text-rose-500" data-testid="stockreport-detail-sold">{detailData.counts?.sold ?? 0}</div>
                    </div>
                    <div className={`px-3 py-2 rounded-lg ${statBox}`}>
                      <div className={`text-[10px] uppercase ${textSub}`}>Returned</div>
                      <div className="text-xl font-bold text-amber-500" data-testid="stockreport-detail-returned">{detailData.counts?.returned ?? 0}</div>
                    </div>
                    <div className={`px-3 py-2 rounded-lg ${statBox}`}>
                      <div className={`text-[10px] uppercase ${textSub}`}>Cust. Returned</div>
                      <div className="text-xl font-bold text-sky-500" data-testid="stockreport-detail-cust-returned">{detailData.counts?.customer_returned ?? 0}</div>
                    </div>
                  </div>

                  {(() => {
                    const groups = new Map();
                    (detailData.barcodes || []).forEach((bc) => {
                      const k = `${bc.code}|${bc.size || ''}`;
                      if (!groups.has(k)) {
                        groups.set(k, {
                          code: bc.code, size: bc.size,
                          qty: 0, in_stock: 0, sold: 0, returned: 0, customer_returned: 0,
                          source: bc.source, ref: bc.ref, party: bc.party, date: bc.date,
                          recent_sale_bill: '', recent_sale_date: '', recent_customer: '',
                        });
                      }
                      const g = groups.get(k);
                      g.qty += 1;
                      if (bc.status === 'sold') {
                        g.sold += 1;
                        if (bc.sale_bill) g.recent_sale_bill = bc.sale_bill;
                        if (bc.sale_date) g.recent_sale_date = bc.sale_date;
                        if (bc.customer) g.recent_customer = bc.customer;
                      } else if (bc.status === 'returned') g.returned += 1;
                      else if (bc.status === 'customer_returned') g.customer_returned += 1;
                      else g.in_stock += 1;
                    });
                    const rows = Array.from(groups.values()).sort((a, b) => (a.code || '').localeCompare(b.code || '') || String(a.size).localeCompare(String(b.size)));
                    return (
                      <div className="overflow-x-auto rounded-lg max-h-[55vh] overflow-y-auto">
                        <table className="w-full text-xs">
                          <thead className="sticky top-0">
                            <tr className={headRow}>
                              <th className="px-3 py-2 text-left">Barcode</th>
                              <th className="px-3 py-2 text-left">Size</th>
                              <th className="px-3 py-2 text-right">Total Qty</th>
                              <th className="px-3 py-2 text-right">In Stock</th>
                              <th className="px-3 py-2 text-right">Sold</th>
                              <th className="px-3 py-2 text-right">Returned</th>
                              <th className="px-3 py-2 text-right">Cust. Ret.</th>
                              <th className="px-3 py-2 text-left">Source · Ref</th>
                              <th className="px-3 py-2 text-left">Party</th>
                              <th className="px-3 py-2 text-left">Last Sale</th>
                              <th className="px-3 py-2 text-left">Date</th>
                            </tr>
                          </thead>
                          <tbody data-testid="stockreport-detail-body">
                            {rows.length === 0 ? (
                              <tr><td colSpan={11} className={`text-center py-8 ${textSub}`}>No barcodes registered for this SKU.</td></tr>
                            ) : rows.map((g) => (
                              <tr key={`${g.code}-${g.size}`} className={`border-t ${rowBorder} ${textMain}`}>
                                <td className="px-3 py-2 font-mono">{g.code}</td>
                                <td className="px-3 py-2">{g.size || '—'}</td>
                                <td className="px-3 py-2 text-right font-semibold">{g.qty}</td>
                                <td className="px-3 py-2 text-right text-emerald-500 font-semibold">{g.in_stock}</td>
                                <td className="px-3 py-2 text-right text-rose-500">{g.sold || '—'}</td>
                                <td className="px-3 py-2 text-right text-amber-500">{g.returned || '—'}</td>
                                <td className="px-3 py-2 text-right text-sky-500">{g.customer_returned || '—'}</td>
                                <td className="px-3 py-2">{g.source}{g.ref ? ` · ${g.ref}` : ''}</td>
                                <td className="px-3 py-2">{g.party || '—'}</td>
                                <td className="px-3 py-2">{g.recent_sale_bill ? `${g.recent_sale_bill}${g.recent_customer ? ` · ${g.recent_customer}` : ''}` : '—'}</td>
                                <td className="px-3 py-2">{g.date || '—'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </>
              ) : (
                <div className={`text-center py-10 ${textSub}`}>Failed to load detail.</div>
              )}
            </div>
          </div>
        )}
      </div>
    </AppWrapper>
  );
};

export default StockReportApp;
