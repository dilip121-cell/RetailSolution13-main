import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Receipt, Download, Calendar, TrendingUp, Package, FileSpreadsheet } from 'lucide-react';
import { exportStyledExcel } from '../utils/exportUtils';
import { getSettings } from '../utils/settings';

const BACKEND_URL =
  (typeof window !== 'undefined' && window.APP_CONFIG && window.APP_CONFIG.backendUrl) ||
  process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// ---- GST / Composition constants -------------------------------------
// Composition scheme: trader rate = 1% of turnover, split equally as
// 0.5% CGST + 0.5% SGST. Fixed per the shopkeeper's confirmation.
const COMPOSITION_RATE_PCT = 1.0;
const CGST_HALF_PCT = COMPOSITION_RATE_PCT / 2;
const SGST_HALF_PCT = COMPOSITION_RATE_PCT / 2;
// Inward supplies (purchases) — Purchase App entries only, flat 5%
// (2.5% CGST + 2.5% SGST) per business setup. CO-Purchase entries are
// intentionally EXCLUDED from inward-supplies reporting.
const INWARD_RATE_PCT = 5.0;

// ---- Indian Financial-Year helpers -----------------------------------
// FY starts 1 April. Q1 = Apr-Jun, Q2 = Jul-Sep, Q3 = Oct-Dec, Q4 = Jan-Mar.
// We label a financial year by the starting calendar year — FY 2024-25 -> 2024.
const QUARTERS = [
  { id: 'Q1', label: 'Q1 (Apr-Jun)', months: [3, 4, 5]  },
  { id: 'Q2', label: 'Q2 (Jul-Sep)', months: [6, 7, 8]  },
  { id: 'Q3', label: 'Q3 (Oct-Dec)', months: [9, 10, 11] },
  { id: 'Q4', label: 'Q4 (Jan-Mar)', months: [0, 1, 2]  },
];

const fyForDate = (d) => (d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1);

const fyLabel = (fy) => `FY ${fy}-${String((fy + 1) % 100).padStart(2, '0')}`;

const quarterRange = (fy, qid) => {
  const q = QUARTERS.find((x) => x.id === qid) || QUARTERS[0];
  // Q4 spans Jan-Mar of the NEXT calendar year.
  const year = qid === 'Q4' ? fy + 1 : fy;
  const start = new Date(year, q.months[0], 1);
  const end = new Date(year, q.months[2] + 1, 0); // last day of last month
  return { start, end };
};

const isoDateInRange = (iso, start, end) => {
  if (!iso) return false;
  const d = new Date(iso);
  return d >= start && d <= new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59);
};

// ---- Component -------------------------------------------------------
const GSTFilingApp = ({ isDarkMode }) => {
  const [tab, setTab] = useState('cmp08'); // 'cmp08' | 'gstr4' | 'co-ledger'
  const [sales, setSales] = useState([]);
  const [saleReturns, setSaleReturns] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [coPurchases, setCoPurchases] = useState([]);
  const [loading, setLoading] = useState(true);

  // Default to the CURRENT quarter so the shopkeeper lands on a useful view.
  const today = new Date();
  const [fy, setFy] = useState(fyForDate(today));
  const [quarter, setQuarter] = useState(QUARTERS.find((q) => q.months.includes(today.getMonth()))?.id || 'Q1');

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const [s, r, p, cp] = await Promise.all([
          axios.get(`${API}/sales`),
          axios.get(`${API}/sale-returns`),
          axios.get(`${API}/purchases`),
          axios.get(`${API}/co-purchases`),
        ]);
        if (!alive) return;
        setSales(s.data || []);
        setSaleReturns(r.data || []);
        setPurchases(p.data || []);
        setCoPurchases(cp.data || []);
      } catch (e) {
        toast.error('Could not load GST data — ' + (e?.message || ''));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  // ---- Aggregations ------------------------------------------------
  // Per the user's GST filing policy, anything that originated from a CO
  // Purchase entry is EXCLUDED — both on the inward side (purchase
  // bills) and the outward side (sales/returns of CO-Purchase pieces).
  // CO-Purchase pieces are tagged either by `item.source === 'co_purchase'`
  // or by their barcode starting with '2' (the source-digit convention).
  const isCoPurchaseSource = (item) => {
    if ((item?.source || '').toLowerCase() === 'co_purchase') return true;
    const bc = String(item?.barcode || '');
    return bc.length > 0 && bc.startsWith('2');
  };

  // Sale row → "outward supply" turnover. We sum ONLY line items whose
  // source is the Purchase App. If a bill mixes PO + CO items, only the
  // PO portion counts; the CO portion is silently dropped from the
  // turnover (and so is its discount share).
  const saleTurnover = (s) => {
    const items = s?.items || [];
    if (items.length === 0) return 0;
    return items
      .filter((it) => !isCoPurchaseSource(it))
      .reduce((sum, it) => sum + Number(it.total || it.sell_price || 0), 0);
  };

  // Sale-return row → reduces turnover by the refund amount, but only
  // when the returned barcode originated from a Purchase App entry.
  const returnRefund = (r) => {
    if (isCoPurchaseSource(r)) return 0;
    return Number(r.refund_total || r.net || r.amount || 0);
  };

  // Purchase row → inward supply. Purchase model already stores cgst,
  // sgst and gross/net; the taxable value = net − gst_amount. CO-Purchase
  // entries are NEVER included (we never read the co_purchases endpoint).
  const purchaseTaxable = (p) => Number((p.net || 0) - (p.gst_amount || 0));
  const purchaseCgst = (p) => Number(p.cgst || 0);
  const purchaseSgst = (p) => Number(p.sgst || 0);

  const cmp08 = useMemo(() => {
    const { start, end } = quarterRange(fy, quarter);
    const qSales = sales.filter((s) => isoDateInRange(s.created_at || s.bill_date, start, end));
    const qReturns = saleReturns.filter((r) => isoDateInRange(r.created_at || r.return_date, start, end));
    const gross = qSales.reduce((sum, s) => sum + saleTurnover(s), 0);
    const refunds = qReturns.reduce((sum, r) => sum + returnRefund(r), 0);
    const turnover = Math.max(0, gross - refunds);
    const tax = turnover * (COMPOSITION_RATE_PCT / 100);
    return {
      start, end,
      billCount: qSales.length,
      returnCount: qReturns.length,
      grossTurnover: gross,
      refunds,
      netTurnover: turnover,
      cgst: tax / 2,
      sgst: tax / 2,
      totalTax: tax,
    };
  }, [sales, saleReturns, fy, quarter]);

  const gstr4 = useMemo(() => {
    // Annual roll-up — one row per quarter for OUTWARD supplies + one
    // INWARD supplies summary row at 5% from Purchase App entries only.
    const fyStart = new Date(fy, 3, 1);
    const fyEnd = new Date(fy + 1, 2, 31, 23, 59, 59);
    const quarters = QUARTERS.map((q) => {
      const { start, end } = quarterRange(fy, q.id);
      const qSales = sales.filter((s) => isoDateInRange(s.created_at || s.bill_date, start, end));
      const qReturns = saleReturns.filter((r) => isoDateInRange(r.created_at || r.return_date, start, end));
      const gross = qSales.reduce((sum, s) => sum + saleTurnover(s), 0);
      const refunds = qReturns.reduce((sum, r) => sum + returnRefund(r), 0);
      const netTurn = Math.max(0, gross - refunds);
      const tax = netTurn * (COMPOSITION_RATE_PCT / 100);
      return {
        quarter: q.label,
        gross, refunds,
        net: netTurn,
        cgst: tax / 2,
        sgst: tax / 2,
        total: tax,
      };
    });
    const totals = quarters.reduce(
      (a, b) => ({
        gross: a.gross + b.gross,
        refunds: a.refunds + b.refunds,
        net: a.net + b.net,
        cgst: a.cgst + b.cgst,
        sgst: a.sgst + b.sgst,
        total: a.total + b.total,
      }),
      { gross: 0, refunds: 0, net: 0, cgst: 0, sgst: 0, total: 0 }
    );

    // Inward supplies — Purchase App only (CO-Purchase intentionally
    // excluded as confirmed by the user). Bucket everything at 5%.
    const fyPurchases = purchases.filter((p) => isoDateInRange(p.invoice_date, fyStart, fyEnd));
    const inward = fyPurchases.reduce(
      (acc, p) => ({
        count: acc.count + 1,
        taxable: acc.taxable + purchaseTaxable(p),
        cgst: acc.cgst + purchaseCgst(p),
        sgst: acc.sgst + purchaseSgst(p),
        net: acc.net + Number(p.net || 0),
      }),
      { count: 0, taxable: 0, cgst: 0, sgst: 0, net: 0 }
    );
    inward.total = inward.cgst + inward.sgst;

    return { quarters, totals, inward };
  }, [sales, saleReturns, purchases, fy]);

  // ---- CO-Purchase Side Ledger (Off-GST) ---------------------------
  // CO-Purchase entries + the sales/returns of CO-sourced pieces are
  // intentionally invisible to the GST tabs. This tab gives the user a
  // separate ledger so they can still track revenue, cost and net margin
  // from the CO channel — useful internally, not for any GST return.
  const coLedger = useMemo(() => {
    const isCo = (it) => isCoPurchaseSource(it);
    const coSaleRevenue = (s) => (s.items || [])
      .filter(isCo)
      .reduce((sum, it) => sum + Number(it.total || it.sell_price || 0), 0);
    const coReturnRefund = (r) => (isCo(r) ? Number(r.refund_total || r.net || r.amount || 0) : 0);
    // Estimated cost-of-goods-sold for CO sales — use the line item's
    // recorded `mrp` × `qty` is not the cost; we instead look up the
    // matching CO purchase by invoice_no + barcode for the actual
    // purchase_price. Fall back gracefully when the lookup misses.
    const coCostIndex = (() => {
      const idx = {};
      for (const p of coPurchases) {
        for (const it of p.items || []) {
          for (const bc of it.barcodes || []) {
            const key = `${p.id || ''}::${bc.code || ''}`;
            idx[key] = Number(it.purchase_price || 0);
          }
        }
      }
      return idx;
    })();
    const lineCost = (item) => {
      // CO sales record `source: 'co_purchase'` and an `invoice_no` /
      // sometimes `source_id`. Most reliable match is the barcode itself
      // — every CO sold barcode exists in exactly one CO purchase.
      for (const p of coPurchases) {
        for (const it of p.items || []) {
          for (const bc of it.barcodes || []) {
            if (bc.code === item.barcode) {
              return Number(it.purchase_price || 0) * Number(item.qty || 1);
            }
          }
        }
      }
      return 0;
    };
    void coCostIndex; // kept above for future fast lookup

    const quarters = QUARTERS.map((q) => {
      const { start, end } = quarterRange(fy, q.id);
      const qSales = sales.filter((s) => isoDateInRange(s.created_at || s.bill_date, start, end));
      const qReturns = saleReturns.filter((r) => isoDateInRange(r.created_at || r.return_date, start, end));
      const qCoPurchases = coPurchases.filter((p) => isoDateInRange(p.invoice_date || p.challan_date, start, end));

      const revenue = qSales.reduce((sum, s) => sum + coSaleRevenue(s), 0);
      const refunds = qReturns.reduce((sum, r) => sum + coReturnRefund(r), 0);
      const netRevenue = Math.max(0, revenue - refunds);

      // Cost of CO items sold in the quarter (COGS).
      const cogs = qSales.reduce((sum, s) => sum
        + (s.items || []).filter(isCo).reduce((a, it) => a + lineCost(it), 0), 0);

      // Total CO purchase value added in the quarter (cash outflow).
      const purchaseValue = qCoPurchases.reduce((sum, p) => sum + Number(p.net || 0), 0);

      return {
        quarter: q.label,
        revenue, refunds, netRevenue,
        cogs,
        margin: netRevenue - cogs,
        purchaseValue,
        purchaseCount: qCoPurchases.length,
      };
    });

    const totals = quarters.reduce(
      (a, b) => ({
        revenue: a.revenue + b.revenue,
        refunds: a.refunds + b.refunds,
        netRevenue: a.netRevenue + b.netRevenue,
        cogs: a.cogs + b.cogs,
        margin: a.margin + b.margin,
        purchaseValue: a.purchaseValue + b.purchaseValue,
        purchaseCount: a.purchaseCount + b.purchaseCount,
      }),
      { revenue: 0, refunds: 0, netRevenue: 0, cogs: 0, margin: 0, purchaseValue: 0, purchaseCount: 0 }
    );

    return { quarters, totals };
  }, [sales, saleReturns, coPurchases, fy]);

  // ---- Export helpers ---------------------------------------------
  const exportCmp08Excel = async () => {
    const { start, end } = cmp08;
    const dateRange = `${start.toLocaleDateString('en-GB')} → ${end.toLocaleDateString('en-GB')}`;
    const rows = [{
      'Period': `${fyLabel(fy)} · ${quarter}`,
      'Date Range': dateRange,
      'Bill Count': cmp08.billCount,
      'Gross Turnover (₹)': cmp08.grossTurnover,
      'Sale Returns (₹)': cmp08.refunds,
      'Net Turnover (₹)': cmp08.netTurnover,
      'Composition Rate (%)': COMPOSITION_RATE_PCT,
      'CGST (₹) @ 0.5%': cmp08.cgst,
      'SGST (₹) @ 0.5%': cmp08.sgst,
      'Total Tax Payable (₹)': cmp08.totalTax,
    }];
    const branding = getSettings().branding || {};
    await exportStyledExcel(rows, {
      title: `CMP-08 SUMMARY — ${fyLabel(fy)} · ${quarter}`,
      subtitle: `${branding.firmName || 'Firm'} · GSTIN: ${branding.gstin || '—'} · ${dateRange}`,
      currencyColumns: ['Gross Turnover (₹)', 'Sale Returns (₹)', 'Net Turnover (₹)', 'CGST (₹) @ 0.5%', 'SGST (₹) @ 0.5%', 'Total Tax Payable (₹)'],
      sheetName: 'CMP-08',
      filename: `cmp08_${fy}_${quarter}.xlsx`,
    });
  };

  const exportGstr4Excel = async () => {
    const outRows = gstr4.quarters.map((q) => ({
      'Quarter': q.quarter,
      'Gross Turnover (₹)': q.gross,
      'Sale Returns (₹)': q.refunds,
      'Net Turnover (₹)': q.net,
      'CGST (₹) @ 0.5%': q.cgst,
      'SGST (₹) @ 0.5%': q.sgst,
      'Total Tax (₹)': q.total,
    }));
    outRows.push({
      'Quarter': 'TOTAL',
      'Gross Turnover (₹)': gstr4.totals.gross,
      'Sale Returns (₹)': gstr4.totals.refunds,
      'Net Turnover (₹)': gstr4.totals.net,
      'CGST (₹) @ 0.5%': gstr4.totals.cgst,
      'SGST (₹) @ 0.5%': gstr4.totals.sgst,
      'Total Tax (₹)': gstr4.totals.total,
    });
    const branding = getSettings().branding || {};
    await exportStyledExcel(outRows, {
      title: `GSTR-4 — OUTWARD SUPPLIES (${fyLabel(fy)})`,
      subtitle: `${branding.firmName || 'Firm'} · GSTIN: ${branding.gstin || '—'} · Composition Scheme @ 1%`,
      currencyColumns: ['Gross Turnover (₹)', 'Sale Returns (₹)', 'Net Turnover (₹)', 'CGST (₹) @ 0.5%', 'SGST (₹) @ 0.5%', 'Total Tax (₹)'],
      sheetName: 'GSTR-4 Outward',
      filename: `gstr4_outward_${fy}.xlsx`,
    });

    const inRows = [{
      'Rate (%)': INWARD_RATE_PCT,
      'Source': 'Purchase App (PO only)',
      'Bill Count': gstr4.inward.count,
      'Taxable Value (₹)': gstr4.inward.taxable,
      'CGST (₹) @ 2.5%': gstr4.inward.cgst,
      'SGST (₹) @ 2.5%': gstr4.inward.sgst,
      'Total GST (₹)': gstr4.inward.total,
      'Net Paid (₹)': gstr4.inward.net,
    }];
    await exportStyledExcel(inRows, {
      title: `GSTR-4 — INWARD SUPPLIES (${fyLabel(fy)})`,
      subtitle: `${branding.firmName || 'Firm'} · GSTIN: ${branding.gstin || '—'} · CO-Purchase entries excluded by policy`,
      currencyColumns: ['Taxable Value (₹)', 'CGST (₹) @ 2.5%', 'SGST (₹) @ 2.5%', 'Total GST (₹)', 'Net Paid (₹)'],
      sheetName: 'GSTR-4 Inward',
      filename: `gstr4_inward_${fy}.xlsx`,
    });
  };

  const exportCoLedgerExcel = async () => {
    const rows = coLedger.quarters.map((q) => ({
      'Quarter': q.quarter,
      'CO Sales Revenue (₹)': q.revenue,
      'CO Returns (₹)': q.refunds,
      'Net CO Revenue (₹)': q.netRevenue,
      'COGS — CO Items Sold (₹)': q.cogs,
      'Margin (₹)': q.margin,
      'CO Purchase Value Added (₹)': q.purchaseValue,
      'CO Purchase Bills': q.purchaseCount,
    }));
    rows.push({
      'Quarter': 'TOTAL',
      'CO Sales Revenue (₹)': coLedger.totals.revenue,
      'CO Returns (₹)': coLedger.totals.refunds,
      'Net CO Revenue (₹)': coLedger.totals.netRevenue,
      'COGS — CO Items Sold (₹)': coLedger.totals.cogs,
      'Margin (₹)': coLedger.totals.margin,
      'CO Purchase Value Added (₹)': coLedger.totals.purchaseValue,
      'CO Purchase Bills': coLedger.totals.purchaseCount,
    });
    const branding = getSettings().branding || {};
    await exportStyledExcel(rows, {
      title: `CO-PURCHASE SIDE LEDGER (Off-GST) — ${fyLabel(fy)}`,
      subtitle: `${branding.firmName || 'Firm'} · NOT for GST filing · Internal margin tracking only`,
      currencyColumns: ['CO Sales Revenue (₹)', 'CO Returns (₹)', 'Net CO Revenue (₹)', 'COGS — CO Items Sold (₹)', 'Margin (₹)', 'CO Purchase Value Added (₹)'],
      sheetName: 'CO Ledger (Off-GST)',
      filename: `co_ledger_${fy}.xlsx`,
    });
  };

  // ---- Theme tokens ------------------------------------------------
  const cardCls = isDarkMode ? 'bg-slate-800/70 border-slate-700' : 'bg-white border-gray-200';
  const subCardCls = isDarkMode ? 'bg-slate-900/60 border-slate-700' : 'bg-slate-50 border-gray-200';
  const textMain = isDarkMode ? 'text-white' : 'text-gray-900';
  const textSub = isDarkMode ? 'text-slate-400' : 'text-gray-600';
  const inputCls = isDarkMode
    ? 'bg-slate-900 text-slate-100 border-slate-700'
    : 'bg-white text-slate-900 border-slate-300';

  const fmt = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // ---- Render ------------------------------------------------------
  const fyOptions = (() => {
    const arr = [];
    for (let y = today.getFullYear() - 4; y <= today.getFullYear(); y++) arr.push(y);
    return arr.reverse();
  })();

  return (
    <div className={`min-h-[80vh] ${textMain}`} data-testid="gst-filing-app">
      {/* Tabs */}
      <div className={`rounded-xl p-1.5 mb-4 inline-flex gap-1.5 border ${cardCls}`}>
        <button
          onClick={() => setTab('cmp08')}
          data-testid="gst-tab-cmp08"
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
            tab === 'cmp08'
              ? 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow'
              : isDarkMode ? 'text-slate-300 hover:bg-slate-700' : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          <Calendar className="inline w-4 h-4 mr-1.5" />
          CMP-08 (Quarterly)
        </button>
        <button
          onClick={() => setTab('gstr4')}
          data-testid="gst-tab-gstr4"
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
            tab === 'gstr4'
              ? 'bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow'
              : isDarkMode ? 'text-slate-300 hover:bg-slate-700' : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          <TrendingUp className="inline w-4 h-4 mr-1.5" />
          GSTR-4 (Annual)
        </button>
        <button
          onClick={() => setTab('co-ledger')}
          data-testid="gst-tab-co-ledger"
          className={`px-4 py-2 rounded-lg text-sm font-semibold transition-all ${
            tab === 'co-ledger'
              ? 'bg-gradient-to-br from-amber-500 to-orange-600 text-white shadow'
              : isDarkMode ? 'text-slate-300 hover:bg-slate-700' : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          <Package className="inline w-4 h-4 mr-1.5" />
          CO Ledger <span className="ml-1 opacity-80 text-[10px]">(Off-GST)</span>
        </button>
      </div>

      {loading && (
        <div className={`p-8 text-center ${textSub}`} data-testid="gst-loading">Loading sales &amp; purchase data…</div>
      )}

      {!loading && tab === 'cmp08' && (
        <div className={`rounded-xl border p-5 ${cardCls}`} data-testid="cmp08-panel">
          {/* Filter strip */}
          <div className="flex flex-wrap items-end gap-3 mb-5">
            <div>
              <div className={`text-[10px] uppercase tracking-wider ${textSub} mb-1`}>Financial Year</div>
              <select
                value={fy}
                onChange={(e) => setFy(parseInt(e.target.value))}
                data-testid="cmp08-fy"
                className={`px-3 py-2 rounded-md border text-sm ${inputCls}`}
              >
                {fyOptions.map((y) => <option key={y} value={y}>{fyLabel(y)}</option>)}
              </select>
            </div>
            <div>
              <div className={`text-[10px] uppercase tracking-wider ${textSub} mb-1`}>Quarter</div>
              <select
                value={quarter}
                onChange={(e) => setQuarter(e.target.value)}
                data-testid="cmp08-quarter"
                className={`px-3 py-2 rounded-md border text-sm ${inputCls}`}
              >
                {QUARTERS.map((q) => <option key={q.id} value={q.id}>{q.label}</option>)}
              </select>
            </div>
            <div className={`ml-auto ${textSub} text-sm`} data-testid="cmp08-date-range">
              {cmp08.start.toLocaleDateString('en-GB')} → {cmp08.end.toLocaleDateString('en-GB')}
            </div>
            <button
              onClick={exportCmp08Excel}
              data-testid="cmp08-export-btn"
              className="px-3 py-2 bg-gradient-to-br from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white text-sm font-semibold rounded-md flex items-center gap-1.5 shadow"
            >
              <Download className="w-4 h-4" /> Export to Excel
            </button>
          </div>

          {/* Outward supplies summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
            <Stat label="Gross Sales (Bills)" value={fmt(cmp08.grossTurnover)} sub={`${cmp08.billCount} bills`} subCardCls={subCardCls} textSub={textSub} testid="cmp08-gross" />
            <Stat label="Sale Returns" value={`− ${fmt(cmp08.refunds)}`} sub={`${cmp08.returnCount} returns`} subCardCls={subCardCls} textSub={textSub} testid="cmp08-refunds" />
            <Stat label="Net Outward Supplies" value={fmt(cmp08.netTurnover)} sub="Taxable turnover" subCardCls={subCardCls} textSub={textSub} testid="cmp08-net" accent />
          </div>

          {/* Tax payable block */}
          <div className={`rounded-lg border ${subCardCls} p-4`}>
            <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-3 flex items-center gap-2`}>
              <Receipt className="w-4 h-4" /> Composition Tax Payable @ 1%
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Stat label="CGST (0.5%)" value={fmt(cmp08.cgst)} subCardCls={cardCls} textSub={textSub} testid="cmp08-cgst" />
              <Stat label="SGST (0.5%)" value={fmt(cmp08.sgst)} subCardCls={cardCls} textSub={textSub} testid="cmp08-sgst" />
              <Stat label="TOTAL TAX" value={fmt(cmp08.totalTax)} subCardCls={cardCls} textSub={textSub} accent testid="cmp08-total-tax" />
            </div>
            <div className={`mt-3 text-[11px] ${textSub}`}>
              Under the Composition Scheme you cannot collect GST from customers, so the
              above is paid entirely from your own turnover. Round to the nearest
              rupee while filing on the GST portal.
              <br/>
              <span className="opacity-80">
                <b>Scope:</b> Outward turnover counts only Purchase-App barcodes
                (PO source). Sales / returns of CO-Purchase pieces are excluded.
              </span>
            </div>
          </div>
        </div>
      )}

      {!loading && tab === 'gstr4' && (
        <div className={`rounded-xl border p-5 ${cardCls}`} data-testid="gstr4-panel">
          {/* Filter strip */}
          <div className="flex flex-wrap items-end gap-3 mb-5">
            <div>
              <div className={`text-[10px] uppercase tracking-wider ${textSub} mb-1`}>Financial Year</div>
              <select
                value={fy}
                onChange={(e) => setFy(parseInt(e.target.value))}
                data-testid="gstr4-fy"
                className={`px-3 py-2 rounded-md border text-sm ${inputCls}`}
              >
                {fyOptions.map((y) => <option key={y} value={y}>{fyLabel(y)}</option>)}
              </select>
            </div>
            <button
              onClick={exportGstr4Excel}
              data-testid="gstr4-export-btn"
              className="ml-auto px-3 py-2 bg-gradient-to-br from-emerald-600 to-teal-700 hover:from-emerald-500 hover:to-teal-600 text-white text-sm font-semibold rounded-md flex items-center gap-1.5 shadow"
            >
              <FileSpreadsheet className="w-4 h-4" /> Export to Excel
            </button>
          </div>

          {/* Outward supplies — quarterly table */}
          <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center gap-2`}>
            <TrendingUp className="w-4 h-4" /> Outward Supplies (Sales)
            <span className="ml-1 normal-case opacity-70">(Purchase-App barcodes only · CO-Purchase sales excluded)</span>
          </div>
          <div className={`rounded-lg border ${subCardCls} overflow-hidden mb-5`}>
            <table className="w-full text-sm">
              <thead className={`${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'} ${textSub}`}>
                <tr>
                  <th className="px-3 py-2 text-left text-[11px] uppercase">Quarter</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">Gross Sales</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">Returns</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">Net Turnover</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">CGST 0.5%</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">SGST 0.5%</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">Total Tax</th>
                </tr>
              </thead>
              <tbody>
                {gstr4.quarters.map((q, i) => (
                  <tr key={i} data-testid={`gstr4-row-${i}`} className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
                    <td className="px-3 py-2 font-semibold">{q.quarter}</td>
                    <td className="px-3 py-2 text-right">{fmt(q.gross)}</td>
                    <td className="px-3 py-2 text-right text-rose-500">{q.refunds ? `− ${fmt(q.refunds)}` : fmt(0)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{fmt(q.net)}</td>
                    <td className="px-3 py-2 text-right">{fmt(q.cgst)}</td>
                    <td className="px-3 py-2 text-right">{fmt(q.sgst)}</td>
                    <td className="px-3 py-2 text-right font-bold">{fmt(q.total)}</td>
                  </tr>
                ))}
                <tr data-testid="gstr4-total-row" className={`${isDarkMode ? 'bg-slate-800/60' : 'bg-slate-100'} border-t-2 ${isDarkMode ? 'border-slate-600' : 'border-slate-300'} font-bold`}>
                  <td className="px-3 py-2">TOTAL</td>
                  <td className="px-3 py-2 text-right">{fmt(gstr4.totals.gross)}</td>
                  <td className="px-3 py-2 text-right text-rose-500">{gstr4.totals.refunds ? `− ${fmt(gstr4.totals.refunds)}` : fmt(0)}</td>
                  <td className="px-3 py-2 text-right">{fmt(gstr4.totals.net)}</td>
                  <td className="px-3 py-2 text-right">{fmt(gstr4.totals.cgst)}</td>
                  <td className="px-3 py-2 text-right">{fmt(gstr4.totals.sgst)}</td>
                  <td className="px-3 py-2 text-right">{fmt(gstr4.totals.total)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Inward supplies summary */}
          <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center gap-2`}>
            <Package className="w-4 h-4" /> Inward Supplies — Purchase App @ 5%
            <span className="ml-1 normal-case opacity-70">(CO-Purchase intentionally excluded)</span>
          </div>
          <div className={`rounded-lg border ${subCardCls} p-4 grid grid-cols-2 md:grid-cols-5 gap-3`}>
            <Stat label="Bill Count" value={gstr4.inward.count.toString()} subCardCls={cardCls} textSub={textSub} testid="gstr4-inward-count" />
            <Stat label="Taxable Value" value={fmt(gstr4.inward.taxable)} subCardCls={cardCls} textSub={textSub} testid="gstr4-inward-taxable" />
            <Stat label="CGST (2.5%)" value={fmt(gstr4.inward.cgst)} subCardCls={cardCls} textSub={textSub} testid="gstr4-inward-cgst" />
            <Stat label="SGST (2.5%)" value={fmt(gstr4.inward.sgst)} subCardCls={cardCls} textSub={textSub} testid="gstr4-inward-sgst" />
            <Stat label="Total GST Paid" value={fmt(gstr4.inward.total)} subCardCls={cardCls} textSub={textSub} accent testid="gstr4-inward-total" />
          </div>
          <div className={`mt-3 text-[11px] ${textSub}`}>
            Under Composition Scheme, input GST paid on purchases is NOT claimable as
            ITC — it becomes part of your cost. The block above is for GSTR-4 disclosure
            only.
          </div>
        </div>
      )}

      {!loading && tab === 'co-ledger' && (
        <div className={`rounded-xl border p-5 ${cardCls}`} data-testid="co-ledger-panel">
          {/* Filter strip */}
          <div className="flex flex-wrap items-end gap-3 mb-3">
            <div>
              <div className={`text-[10px] uppercase tracking-wider ${textSub} mb-1`}>Financial Year</div>
              <select
                value={fy}
                onChange={(e) => setFy(parseInt(e.target.value))}
                data-testid="co-ledger-fy"
                className={`px-3 py-2 rounded-md border text-sm ${inputCls}`}
              >
                {fyOptions.map((y) => <option key={y} value={y}>{fyLabel(y)}</option>)}
              </select>
            </div>
            <button
              onClick={exportCoLedgerExcel}
              data-testid="co-ledger-export-btn"
              className="ml-auto px-3 py-2 bg-gradient-to-br from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white text-sm font-semibold rounded-md flex items-center gap-1.5 shadow"
            >
              <Download className="w-4 h-4" /> Export to Excel
            </button>
          </div>

          {/* Amber off-GST notice — make it unmissable. */}
          <div className={`mb-4 rounded-md px-3 py-2 border text-[12px] ${isDarkMode ? 'bg-amber-500/10 border-amber-500/30 text-amber-300' : 'bg-amber-50 border-amber-200 text-amber-800'}`}>
            <b>Off-GST — internal only.</b> Nothing on this tab is part of any GST
            return. It is a side-ledger so you can still see margin from CO-Purchase
            stock that is intentionally excluded from CMP-08 / GSTR-4.
          </div>

          {/* Summary tiles */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
            <Stat label="CO Sales Revenue" value={fmt(coLedger.totals.revenue)} subCardCls={subCardCls} textSub={textSub} testid="co-revenue" />
            <Stat label="CO Returns" value={`− ${fmt(coLedger.totals.refunds)}`} subCardCls={subCardCls} textSub={textSub} testid="co-refunds" />
            <Stat label="Net CO Revenue" value={fmt(coLedger.totals.netRevenue)} subCardCls={subCardCls} textSub={textSub} accent testid="co-net-revenue" />
            <Stat label="COGS (sold pieces)" value={fmt(coLedger.totals.cogs)} subCardCls={subCardCls} textSub={textSub} testid="co-cogs" />
            <Stat label="Margin" value={fmt(coLedger.totals.margin)} subCardCls={subCardCls} textSub={textSub} accent testid="co-margin" />
          </div>

          {/* Quarterly breakdown */}
          <div className={`text-xs font-semibold uppercase tracking-wide ${textSub} mb-2 flex items-center gap-2`}>
            <Calendar className="w-4 h-4" /> Quarterly Breakdown
          </div>
          <div className={`rounded-lg border ${subCardCls} overflow-hidden mb-5`}>
            <table className="w-full text-sm">
              <thead className={`${isDarkMode ? 'bg-slate-800' : 'bg-slate-100'} ${textSub}`}>
                <tr>
                  <th className="px-3 py-2 text-left  text-[11px] uppercase">Quarter</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">Revenue</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">Returns</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">Net Revenue</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">COGS</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">Margin</th>
                  <th className="px-3 py-2 text-right text-[11px] uppercase">CO Purchases Added</th>
                </tr>
              </thead>
              <tbody>
                {coLedger.quarters.map((q, i) => (
                  <tr key={i} data-testid={`co-row-${i}`} className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
                    <td className="px-3 py-2 font-semibold">{q.quarter}</td>
                    <td className="px-3 py-2 text-right">{fmt(q.revenue)}</td>
                    <td className="px-3 py-2 text-right text-rose-500">{q.refunds ? `− ${fmt(q.refunds)}` : fmt(0)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{fmt(q.netRevenue)}</td>
                    <td className="px-3 py-2 text-right">{fmt(q.cogs)}</td>
                    <td className={`px-3 py-2 text-right font-bold ${q.margin >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{fmt(q.margin)}</td>
                    <td className="px-3 py-2 text-right">{fmt(q.purchaseValue)} <span className={`text-[10px] ${textSub}`}>({q.purchaseCount})</span></td>
                  </tr>
                ))}
                <tr data-testid="co-total-row" className={`${isDarkMode ? 'bg-slate-800/60' : 'bg-slate-100'} border-t-2 ${isDarkMode ? 'border-slate-600' : 'border-slate-300'} font-bold`}>
                  <td className="px-3 py-2">TOTAL</td>
                  <td className="px-3 py-2 text-right">{fmt(coLedger.totals.revenue)}</td>
                  <td className="px-3 py-2 text-right text-rose-500">{coLedger.totals.refunds ? `− ${fmt(coLedger.totals.refunds)}` : fmt(0)}</td>
                  <td className="px-3 py-2 text-right">{fmt(coLedger.totals.netRevenue)}</td>
                  <td className="px-3 py-2 text-right">{fmt(coLedger.totals.cogs)}</td>
                  <td className={`px-3 py-2 text-right ${coLedger.totals.margin >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>{fmt(coLedger.totals.margin)}</td>
                  <td className="px-3 py-2 text-right">{fmt(coLedger.totals.purchaseValue)} <span className={`text-[10px] ${textSub}`}>({coLedger.totals.purchaseCount})</span></td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className={`text-[11px] ${textSub}`}>
            <b>How values are derived:</b> Revenue sums every sale-line whose
            barcode starts with <code>2</code> (CO source). COGS looks up each
            sold CO barcode in its parent CO-Purchase entry and totals the
            recorded <code>purchase_price</code> × qty. CO Purchases Added is
            the total <code>net</code> of CO-Purchase bills entered that quarter
            — a cash-outflow indicator, NOT a deduction from margin.
          </div>
        </div>
      )}
    </div>
  );
};

// Small stat card — kept inline so the GST app stays single-file.
const Stat = ({ label, value, sub, subCardCls, textSub, accent, testid }) => (
  <div className={`rounded-lg border ${subCardCls} p-3`} data-testid={testid}>
    <div className={`text-[10px] uppercase tracking-wider ${textSub}`}>{label}</div>
    <div className={`text-2xl font-extrabold mt-1 ${accent ? 'text-emerald-500' : ''}`}>{value}</div>
    {sub && <div className={`text-[11px] mt-0.5 ${textSub}`}>{sub}</div>}
  </div>
);

export default GSTFilingApp;
