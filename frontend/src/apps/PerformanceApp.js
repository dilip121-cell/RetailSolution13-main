import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import {
  ResponsiveContainer, ComposedChart, Bar, Line, Area, XAxis, YAxis,
  CartesianGrid, Tooltip as RTooltip, Legend, AreaChart,
} from 'recharts';
import {
  TrendingUp, BarChart3, LineChart as LineIcon, Activity,
  Calendar, Filter, ArrowLeft, Home, Sun, Moon,
} from 'lucide-react';

const BACKEND_URL =
  (typeof window !== 'undefined' && window.APP_CONFIG && window.APP_CONFIG.backendUrl) ||
  process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// ---- Helpers --------------------------------------------------------------
const fyLabelForDate = (dateStr) => {
  // Indian FY: Apr 1 → Mar 31. Returns 'YY-YY' e.g. '25-26'.
  if (!dateStr) return null;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return null;
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const y1 = m >= 4 ? y : y - 1;
  const y2 = y1 + 1;
  return `${String(y1).slice(-2)}-${String(y2).slice(-2)}`;
};

const monthIdxInFy = (dateStr) => {
  // 0 = April, 11 = March
  const d = new Date(dateStr);
  const m = d.getMonth(); // 0=Jan
  return (m - 3 + 12) % 12;
};

const FY_MONTHS = ['Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar'];
const FY_QUARTERS = ['Q1 (Apr-Jun)', 'Q2 (Jul-Sep)', 'Q3 (Oct-Dec)', 'Q4 (Jan-Mar)'];

const METRICS = [
  { key: 'sales', name: 'Sales (Revenue)', color: '#22c55e', kind: 'currency' },
  { key: 'purchases', name: 'Purchase Value', color: '#3b82f6', kind: 'currency' },
  { key: 'pieces', name: 'Pieces Purchased', color: '#a855f7', kind: 'number' },
  { key: 'grossProfit', name: 'Gross Profit', color: '#10b981', kind: 'currency' },
  { key: 'grossMargin', name: 'Gross Margin %', color: '#14b8a6', kind: 'percent' },
  { key: 'expenses', name: 'Expenses', color: '#f97316', kind: 'currency' },
  { key: 'netProfit', name: 'Net Profit', color: '#16a34a', kind: 'currency' },
  { key: 'netMargin', name: 'Net Margin %', color: '#0ea5e9', kind: 'percent' },
  { key: 'turnover', name: 'Inventory Turnover', color: '#6366f1', kind: 'ratio' },
  { key: 'avgBill', name: 'Avg Bill Value', color: '#ec4899', kind: 'currency' },
  { key: 'billCount', name: 'Bill Count', color: '#f43f5e', kind: 'number' },
  { key: 'returnsRatio', name: 'Returns Ratio %', color: '#ef4444', kind: 'percent' },
];

const GRANULARITIES = [
  { key: 'monthly', label: 'Monthly', icon: BarChart3 },
  { key: 'quarterly', label: 'Quarterly', icon: Activity },
  { key: 'yearly', label: 'Yearly', icon: TrendingUp },
];

const CHART_TYPES = [
  { key: 'bar', label: 'Bar', icon: BarChart3 },
  { key: 'line', label: 'Line', icon: LineIcon },
  { key: 'area', label: 'Area', icon: Activity },
];

const fmt = (v, kind) => {
  if (v == null || Number.isNaN(v)) return '-';
  if (kind === 'currency') return `₹${Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
  if (kind === 'percent') return `${Number(v).toFixed(2)}%`;
  if (kind === 'ratio') return Number(v).toFixed(2);
  return Number(v).toLocaleString('en-IN');
};

// ---- Component ------------------------------------------------------------
export default function PerformanceApp({ onBack, isDarkMode, toggleTheme }) {
  const [purchases, setPurchases] = useState([]);
  const [coPurchases, setCoPurchases] = useState([]);
  const [sales, setSales] = useState([]);
  const [saleReturns, setSaleReturns] = useState([]);
  const [grs, setGrs] = useState([]);
  const [coGrs, setCoGrs] = useState([]);
  const [dailyEntries, setDailyEntries] = useState([]);
  const [loading, setLoading] = useState(true);

  // Selections
  const [selectedFys, setSelectedFys] = useState([]);
  const [granularity, setGranularity] = useState('monthly');
  const [primaryMetric, setPrimaryMetric] = useState('sales');
  const [secondaryMetric, setSecondaryMetric] = useState('purchases');
  const [tertiaryMetric, setTertiaryMetric] = useState('netProfit');
  const [chartType, setChartType] = useState('bar');

  // Theme classes
  const pageBg = isDarkMode ? 'bg-slate-900' : 'bg-gradient-to-br from-slate-50 to-blue-50';
  const cardBg = isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-white border-slate-200';
  const textCls = isDarkMode ? 'text-white' : 'text-slate-900';
  const subTextCls = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const inputCls = isDarkMode
    ? 'bg-slate-700 border-slate-600 text-white'
    : 'bg-white border-slate-300 text-slate-900';

  // ---- Data load --------------------------------------------------------
  useEffect(() => {
    (async () => {
      try {
        const [p, cp, s, sr, g, cg, de] = await Promise.all([
          axios.get(`${API}/purchases`),
          axios.get(`${API}/co-purchases`),
          axios.get(`${API}/sales`),
          axios.get(`${API}/sale-returns`).catch(() => ({ data: [] })),
          axios.get(`${API}/grs`),
          axios.get(`${API}/co-grs`),
          axios.get(`${API}/daily-entries`),
        ]);
        setPurchases(p.data || []);
        setCoPurchases(cp.data || []);
        setSales(s.data || []);
        setSaleReturns(sr.data || []);
        setGrs(g.data || []);
        setCoGrs(cg.data || []);
        setDailyEntries(de.data || []);
      } catch (e) {
        console.error('PerformanceApp load failed', e);
      }
      setLoading(false);
    })();
  }, []);

  // Track FYs in data + extra custom ones the user adds.
  const [customFys, setCustomFys] = useState([]);
  const [showAddFy, setShowAddFy] = useState(false);
  const [newFyInput, setNewFyInput] = useState('');

  // ---- FYs that actually have data --------------------------------------
  const dataFys = useMemo(() => {
    const set = new Set();
    const add = (d) => { const f = fyLabelForDate(d); if (f) set.add(f); };
    purchases.forEach(p => add(p.invoice_date));
    coPurchases.forEach(p => add(p.date));
    sales.forEach(s => add(s.date));
    grs.forEach(x => add(x.invoice_date));
    coGrs.forEach(x => add(x.date));
    dailyEntries.forEach(e => add(e.date));
    saleReturns.forEach(r => add(r.date));
    return new Set(Array.from(set));
  }, [purchases, coPurchases, sales, saleReturns, grs, coGrs, dailyEntries]);

  // ---- All selectable FYs (current FY + last 4 + next 1 + data + custom) ---
  const availableFys = useMemo(() => {
    const set = new Set();
    // Current FY band: last 4 + current + next 1 (so you can pre-pin future years).
    const now = new Date();
    const m = now.getMonth() + 1;
    const baseY = m >= 4 ? now.getFullYear() : now.getFullYear() - 1;
    for (let off = -4; off <= 1; off += 1) {
      const y1 = baseY + off;
      set.add(`${String(y1).slice(-2)}-${String(y1 + 1).slice(-2)}`);
    }
    dataFys.forEach(fy => set.add(fy));
    customFys.forEach(fy => set.add(fy));
    return Array.from(set).sort();
  }, [dataFys, customFys]);

  // Initialize selectedFys once data arrives — prefer FYs that have data;
  // fall back to current + previous FY if everything is empty.
  useEffect(() => {
    if (availableFys.length && !selectedFys.length) {
      const dataOnly = availableFys.filter(fy => dataFys.has(fy));
      if (dataOnly.length >= 2) {
        setSelectedFys(dataOnly.slice(-2));
      } else if (dataOnly.length === 1) {
        // Pair the data FY with the previous one for comparison.
        const idx = availableFys.indexOf(dataOnly[0]);
        const prev = idx > 0 ? availableFys[idx - 1] : null;
        setSelectedFys(prev ? [prev, dataOnly[0]] : [dataOnly[0]]);
      } else {
        setSelectedFys(availableFys.slice(-2));
      }
    }
  }, [availableFys, selectedFys.length, dataFys]);

  // ---- Aggregation engine ------------------------------------------------
  const aggregate = (fy) => {
    // Returns { monthly: [{period, ...metrics}], quarterly: [...], yearly: [...] }
    const monthly = Array.from({ length: 12 }, (_, i) => ({
      period: FY_MONTHS[i],
      sales: 0, purchases: 0, pieces: 0, expenses: 0,
      cogs: 0, billCount: 0, returnValue: 0,
    }));

    const inFy = (dateStr) => fyLabelForDate(dateStr) === fy;

    sales.forEach(s => {
      if (!inFy(s.date)) return;
      const idx = monthIdxInFy(s.date);
      monthly[idx].sales += Number(s.total || 0);
      monthly[idx].billCount += 1;
      // COGS = sum of (purchase_price * net qty)
      (s.items || []).forEach(it => {
        if (it.returned || it.exchanged) return;
        const pp = Number(it.purchase_price || 0);
        monthly[idx].cogs += pp;
      });
    });

    purchases.forEach(p => {
      if (!inFy(p.invoice_date)) return;
      const idx = monthIdxInFy(p.invoice_date);
      monthly[idx].purchases += Number(p.net || 0);
      (p.ref_items || []).forEach(ri => {
        const sizes = ri.sizes || {};
        const sizeQty = Object.values(sizes).reduce((a, b) => a + Number(b || 0), 0);
        monthly[idx].pieces += sizeQty > 0 ? sizeQty : Number(ri.qty || 0);
      });
    });

    coPurchases.forEach(p => {
      if (!inFy(p.date)) return;
      const idx = monthIdxInFy(p.date);
      monthly[idx].purchases += Number((p.final_amount || 0) - (p.discount || 0));
      (p.items || []).forEach(it => {
        const sizes = it.sizes || {};
        const sizeQty = Object.values(sizes).reduce((a, b) => a + Number(b || 0), 0);
        monthly[idx].pieces += sizeQty > 0 ? sizeQty : Number(it.qty || 0);
      });
    });

    grs.forEach(x => {
      if (!inFy(x.invoice_date)) return;
      const idx = monthIdxInFy(x.invoice_date);
      monthly[idx].purchases -= Number(x.net || 0);
    });

    coGrs.forEach(x => {
      if (!inFy(x.date)) return;
      const idx = monthIdxInFy(x.date);
      monthly[idx].purchases -= Number((x.final_amount || 0) - (x.discount || 0));
    });

    saleReturns.forEach(r => {
      const d = r.date || r.created_at;
      if (!inFy(d)) return;
      const idx = monthIdxInFy(d);
      monthly[idx].returnValue += Number(r.amount || r.total || 0);
    });

    dailyEntries.forEach(e => {
      if (!inFy(e.date)) return;
      const idx = monthIdxInFy(e.date);
      const ex = Array.isArray(e.expenses)
        ? e.expenses.reduce((a, b) => a + Number(b.amount || 0), 0)
        : 0;
      monthly[idx].expenses += ex;
    });

    // Derived monthly metrics
    monthly.forEach(m => {
      m.grossProfit = m.sales - m.cogs;
      m.grossMargin = m.sales ? (m.grossProfit / m.sales) * 100 : 0;
      m.netProfit = m.sales - m.purchases - m.expenses;
      m.netMargin = m.sales ? (m.netProfit / m.sales) * 100 : 0;
      m.turnover = m.purchases ? m.sales / m.purchases : 0;
      m.avgBill = m.billCount ? m.sales / m.billCount : 0;
      m.returnsRatio = m.sales ? (m.returnValue / m.sales) * 100 : 0;
    });

    // Quarterly aggregate
    const quarterly = [0, 1, 2, 3].map(q => {
      const slice = monthly.slice(q * 3, q * 3 + 3);
      const sum = slice.reduce((acc, m) => {
        for (const k of Object.keys(m)) {
          if (k === 'period') continue;
          acc[k] = (acc[k] || 0) + (Number(m[k]) || 0);
        }
        return acc;
      }, {});
      // Recompute ratios on aggregated raw values
      sum.grossProfit = sum.sales - sum.cogs;
      sum.grossMargin = sum.sales ? (sum.grossProfit / sum.sales) * 100 : 0;
      sum.netProfit = sum.sales - sum.purchases - sum.expenses;
      sum.netMargin = sum.sales ? (sum.netProfit / sum.sales) * 100 : 0;
      sum.turnover = sum.purchases ? sum.sales / sum.purchases : 0;
      sum.avgBill = sum.billCount ? sum.sales / sum.billCount : 0;
      sum.returnsRatio = sum.sales ? (sum.returnValue / sum.sales) * 100 : 0;
      return { period: FY_QUARTERS[q], ...sum };
    });

    const yearlyRaw = monthly.reduce((acc, m) => {
      for (const k of Object.keys(m)) {
        if (k === 'period') continue;
        acc[k] = (acc[k] || 0) + (Number(m[k]) || 0);
      }
      return acc;
    }, {});
    yearlyRaw.grossProfit = yearlyRaw.sales - yearlyRaw.cogs;
    yearlyRaw.grossMargin = yearlyRaw.sales ? (yearlyRaw.grossProfit / yearlyRaw.sales) * 100 : 0;
    yearlyRaw.netProfit = yearlyRaw.sales - yearlyRaw.purchases - yearlyRaw.expenses;
    yearlyRaw.netMargin = yearlyRaw.sales ? (yearlyRaw.netProfit / yearlyRaw.sales) * 100 : 0;
    yearlyRaw.turnover = yearlyRaw.purchases ? yearlyRaw.sales / yearlyRaw.purchases : 0;
    yearlyRaw.avgBill = yearlyRaw.billCount ? yearlyRaw.sales / yearlyRaw.billCount : 0;
    yearlyRaw.returnsRatio = yearlyRaw.sales ? (yearlyRaw.returnValue / yearlyRaw.sales) * 100 : 0;
    const yearly = { period: `FY ${fy}`, ...yearlyRaw };

    return { monthly, quarterly, yearly };
  };

  const fyData = useMemo(() => {
    const out = {};
    selectedFys.forEach(fy => { out[fy] = aggregate(fy); });
    return out;
  }, [selectedFys, purchases, coPurchases, sales, saleReturns, grs, coGrs, dailyEntries]);

  // Build chart rows: one row per period label, each FY contributes its own series key.
  const chartData = useMemo(() => {
    if (granularity === 'yearly') {
      // Yearly: one row per FY for clear bar comparison.
      return selectedFys.map(fy => {
        const y = fyData[fy]?.yearly || {};
        return { period: `FY ${fy}`, [`${primaryMetric}__${fy}`]: y[primaryMetric] || 0,
          [`${secondaryMetric}__${fy}`]: y[secondaryMetric] || 0,
          [`${tertiaryMetric}__${fy}`]: y[tertiaryMetric] || 0,
        };
      });
    }
    const periods = granularity === 'monthly' ? FY_MONTHS : FY_QUARTERS;
    return periods.map((label, idx) => {
      const row = { period: label };
      selectedFys.forEach(fy => {
        const series = granularity === 'monthly'
          ? fyData[fy]?.monthly
          : fyData[fy]?.quarterly;
        const point = series ? series[idx] : {};
        row[`${primaryMetric}__${fy}`] = point ? point[primaryMetric] || 0 : 0;
        row[`${secondaryMetric}__${fy}`] = point ? point[secondaryMetric] || 0 : 0;
        row[`${tertiaryMetric}__${fy}`] = point ? point[tertiaryMetric] || 0 : 0;
      });
      return row;
    });
  }, [granularity, selectedFys, fyData, primaryMetric, secondaryMetric, tertiaryMetric]);

  // ---- KPI cards (yearly totals + YoY) -----------------------------------
  const kpiCards = useMemo(() => {
    if (!selectedFys.length) return [];
    const sorted = [...selectedFys].sort();
    const latest = sorted[sorted.length - 1];
    const previous = sorted.length > 1 ? sorted[sorted.length - 2] : null;
    const latestY = fyData[latest]?.yearly || {};
    const prevY = previous ? fyData[previous]?.yearly || {} : null;

    const cards = [primaryMetric, secondaryMetric, tertiaryMetric].map(mk => {
      const m = METRICS.find(x => x.key === mk);
      const val = latestY[mk] || 0;
      const prev = prevY ? prevY[mk] || 0 : null;
      let yoy = null;
      if (prev !== null && prev !== 0) {
        yoy = ((val - prev) / Math.abs(prev)) * 100;
      } else if (prev === 0 && val > 0) {
        yoy = 100;
      }
      return { metric: m, val, prev, yoy, latestFy: latest, prevFy: previous };
    });
    return cards;
  }, [fyData, selectedFys, primaryMetric, secondaryMetric, tertiaryMetric]);

  // ---- Render ------------------------------------------------------------
  const toggleFy = (fy) => {
    setSelectedFys(prev => prev.includes(fy)
      ? prev.filter(x => x !== fy)
      : [...prev, fy].sort());
  };

  const renderSeriesFor = (mk) => {
    const metric = METRICS.find(m => m.key === mk);
    if (!metric) return null;
    return selectedFys.map((fy, i) => {
      const key = `${mk}__${fy}`;
      const baseColor = metric.color;
      // Shift hue/opacity per FY for distinction.
      const opacity = 1 - (i * 0.18);
      const seriesName = `${metric.name} (FY ${fy})`;
      if (chartType === 'line') {
        return <Line key={key} type="monotone" dataKey={key} name={seriesName}
          stroke={baseColor} strokeWidth={3} strokeOpacity={opacity}
          dot={{ r: 4 }} activeDot={{ r: 6 }} />;
      }
      if (chartType === 'area') {
        return <Area key={key} type="monotone" dataKey={key} name={seriesName}
          stroke={baseColor} fill={baseColor} fillOpacity={0.3 * opacity}
          strokeOpacity={opacity} strokeWidth={2} />;
      }
      // bar
      return <Bar key={key} dataKey={key} name={seriesName}
        fill={baseColor} fillOpacity={opacity} radius={[6, 6, 0, 0]} />;
    });
  };

  if (loading) {
    return (
      <div className={`min-h-screen ${pageBg} flex items-center justify-center`}>
        <p className={textCls}>Loading performance data...</p>
      </div>
    );
  }

  const ChartWrapper = chartType === 'area' ? AreaChart : ComposedChart;

  return (
    <div className={`min-h-screen ${pageBg} transition-colors duration-300`}>
      {/* Header */}
      <div className={`sticky top-0 z-20 ${isDarkMode ? 'bg-slate-800/95' : 'bg-white/95'} backdrop-blur border-b ${isDarkMode ? 'border-slate-700' : 'border-slate-200'} shadow-sm`}>
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button onClick={onBack} className={`p-2 rounded-lg ${isDarkMode ? 'hover:bg-slate-700 text-white' : 'hover:bg-slate-100 text-slate-700'}`} data-testid="performance-back-btn">
              <Home className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-fuchsia-500 to-violet-600 flex items-center justify-center shadow-lg">
                <TrendingUp className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className={`text-lg font-bold ${textCls}`}>Performance Analytics</h1>
                <p className={`text-[10px] uppercase tracking-widest ${subTextCls}`}>Ratios · Trends · YoY Comparison</p>
              </div>
            </div>
          </div>
          <button
            onClick={toggleTheme}
            className={`p-2 rounded-lg ${isDarkMode ? 'hover:bg-slate-700 text-yellow-300' : 'hover:bg-slate-100 text-slate-600'}`}
            data-testid="performance-theme-toggle"
          >
            {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-6 space-y-6">
        {/* Toolbar */}
        <div className={`rounded-2xl border ${cardBg} p-5 space-y-4 shadow-sm`}>
          {/* FY chips */}
          <div>
            <div className={`flex items-center gap-2 text-xs uppercase tracking-wider mb-2 ${subTextCls}`}>
              <Calendar className="w-3.5 h-3.5" /> Financial Years
              <span className={`ml-2 normal-case tracking-normal ${subTextCls}`}>
                (click chips to select multiple — solid = has data, faded = empty)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {availableFys.map(fy => {
                const active = selectedFys.includes(fy);
                const hasData = dataFys.has(fy);
                return (
                  <button
                    key={fy}
                    onClick={() => toggleFy(fy)}
                    className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition-all ${
                      active
                        ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white border-transparent shadow-md scale-105'
                        : isDarkMode
                          ? `${hasData ? 'bg-slate-700 text-slate-200' : 'bg-slate-800 text-slate-500'} border-slate-600 hover:bg-slate-600`
                          : `${hasData ? 'bg-white text-slate-700' : 'bg-slate-50 text-slate-400'} border-slate-300 hover:bg-slate-100`
                    }`}
                    data-testid={`perf-fy-chip-${fy}`}
                    title={hasData ? 'Has data' : 'No data in this FY yet'}
                  >
                    FY {fy}{hasData ? '' : ' ·'}
                  </button>
                );
              })}

              {showAddFy ? (
                <div className="flex items-center gap-1">
                  <input
                    autoFocus
                    type="text"
                    placeholder="YY-YY (e.g. 23-24)"
                    value={newFyInput}
                    onChange={(e) => setNewFyInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const v = newFyInput.trim();
                        if (/^\d{2}-\d{2}$/.test(v)) {
                          setCustomFys(prev => prev.includes(v) ? prev : [...prev, v]);
                          setSelectedFys(prev => prev.includes(v) ? prev : [...prev, v].sort());
                          setNewFyInput('');
                          setShowAddFy(false);
                        }
                      }
                      if (e.key === 'Escape') { setShowAddFy(false); setNewFyInput(''); }
                    }}
                    className={`px-2 py-1 rounded-md border text-sm w-32 ${inputCls}`}
                    data-testid="perf-add-fy-input"
                  />
                  <button
                    onClick={() => {
                      const v = newFyInput.trim();
                      if (/^\d{2}-\d{2}$/.test(v)) {
                        setCustomFys(prev => prev.includes(v) ? prev : [...prev, v]);
                        setSelectedFys(prev => prev.includes(v) ? prev : [...prev, v].sort());
                        setNewFyInput('');
                        setShowAddFy(false);
                      }
                    }}
                    className="px-2 py-1 rounded-md bg-emerald-500 text-white text-xs font-bold"
                    data-testid="perf-add-fy-confirm"
                  >Add</button>
                  <button
                    onClick={() => { setShowAddFy(false); setNewFyInput(''); }}
                    className={`px-2 py-1 rounded-md text-xs ${isDarkMode ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-slate-900'}`}
                  >✕</button>
                </div>
              ) : (
                <button
                  onClick={() => setShowAddFy(true)}
                  className={`px-3 py-1.5 rounded-full text-sm font-semibold border-2 border-dashed transition-all ${
                    isDarkMode
                      ? 'border-slate-600 text-slate-400 hover:border-violet-500 hover:text-violet-300'
                      : 'border-slate-300 text-slate-500 hover:border-violet-400 hover:text-violet-600'
                  }`}
                  data-testid="perf-add-fy-btn"
                  title="Add a custom Financial Year to compare"
                >
                  + Add FY
                </button>
              )}

              {!availableFys.length && (
                <span className={`text-sm ${subTextCls}`}>No data yet — add some purchases / sales.</span>
              )}
            </div>
          </div>

          {/* Granularity + Chart type */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <div className={`flex items-center gap-2 text-xs uppercase tracking-wider mb-2 ${subTextCls}`}>
                <Activity className="w-3.5 h-3.5" /> Time Frame
              </div>
              <div className="flex gap-2">
                {GRANULARITIES.map(g => {
                  const Icon = g.icon;
                  const active = granularity === g.key;
                  return (
                    <button
                      key={g.key}
                      onClick={() => setGranularity(g.key)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm border transition-all ${
                        active
                          ? 'bg-blue-500 text-white border-blue-500 shadow-md'
                          : isDarkMode
                            ? 'bg-slate-700 text-slate-300 border-slate-600 hover:bg-slate-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                      data-testid={`perf-gran-${g.key}`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {g.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <div className={`flex items-center gap-2 text-xs uppercase tracking-wider mb-2 ${subTextCls}`}>
                <Filter className="w-3.5 h-3.5" /> Chart Style
              </div>
              <div className="flex gap-2">
                {CHART_TYPES.map(c => {
                  const Icon = c.icon;
                  const active = chartType === c.key;
                  return (
                    <button
                      key={c.key}
                      onClick={() => setChartType(c.key)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm border transition-all ${
                        active
                          ? 'bg-emerald-500 text-white border-emerald-500 shadow-md'
                          : isDarkMode
                            ? 'bg-slate-700 text-slate-300 border-slate-600 hover:bg-slate-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                      }`}
                      data-testid={`perf-chart-${c.key}`}
                    >
                      <Icon className="w-3.5 h-3.5" /> {c.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Metric selectors */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {[
              { label: 'Primary Metric', value: primaryMetric, setter: setPrimaryMetric, testid: 'perf-metric-primary' },
              { label: 'Secondary Metric', value: secondaryMetric, setter: setSecondaryMetric, testid: 'perf-metric-secondary' },
              { label: 'Tertiary Metric', value: tertiaryMetric, setter: setTertiaryMetric, testid: 'perf-metric-tertiary' },
            ].map(sel => (
              <div key={sel.label}>
                <div className={`text-xs uppercase tracking-wider mb-1 ${subTextCls}`}>{sel.label}</div>
                <select
                  value={sel.value}
                  onChange={(e) => sel.setter(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border ${inputCls}`}
                  data-testid={sel.testid}
                >
                  {METRICS.map(m => (
                    <option key={m.key} value={m.key}>{m.name}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        {/* KPI cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {kpiCards.map((c, i) => {
            const positive = c.yoy != null && c.yoy >= 0;
            return (
              <div key={i} className={`rounded-2xl border ${cardBg} p-5 shadow-sm`} data-testid={`perf-kpi-${c.metric.key}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <p className={`text-xs uppercase tracking-wider ${subTextCls}`}>{c.metric.name}</p>
                    <p className={`text-2xl font-extrabold mt-1`} style={{ color: c.metric.color }}>
                      {fmt(c.val, c.metric.kind)}
                    </p>
                    <p className={`text-[11px] mt-1 ${subTextCls}`}>FY {c.latestFy}</p>
                  </div>
                  {c.yoy != null && (
                    <span className={`px-2 py-1 rounded-full text-xs font-bold ${
                      positive
                        ? 'bg-emerald-500/15 text-emerald-500'
                        : 'bg-rose-500/15 text-rose-500'
                    }`}>
                      {positive ? '▲' : '▼'} {Math.abs(c.yoy).toFixed(1)}% vs FY {c.prevFy}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Chart */}
        <div className={`rounded-2xl border ${cardBg} p-5 shadow-sm`}>
          <div className="flex items-center justify-between mb-4">
            <h3 className={`text-base font-bold ${textCls}`}>
              {METRICS.find(m => m.key === primaryMetric)?.name} · {METRICS.find(m => m.key === secondaryMetric)?.name} · {METRICS.find(m => m.key === tertiaryMetric)?.name}
            </h3>
            <p className={`text-xs ${subTextCls}`}>
              {GRANULARITIES.find(g => g.key === granularity)?.label} · {selectedFys.length} FY{selectedFys.length === 1 ? '' : 's'}
            </p>
          </div>
          <div className="h-[420px]">
            <ResponsiveContainer width="100%" height="100%">
              <ChartWrapper data={chartData} margin={{ top: 12, right: 24, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDarkMode ? '#334155' : '#e2e8f0'} />
                <XAxis dataKey="period" stroke={isDarkMode ? '#94a3b8' : '#475569'} fontSize={12} />
                <YAxis stroke={isDarkMode ? '#94a3b8' : '#475569'} fontSize={12} tickFormatter={(v) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v} />
                <RTooltip
                  contentStyle={{
                    background: isDarkMode ? '#1e293b' : '#fff',
                    border: `1px solid ${isDarkMode ? '#334155' : '#cbd5e1'}`,
                    borderRadius: 10,
                    color: isDarkMode ? '#fff' : '#0f172a',
                  }}
                  formatter={(value, name) => {
                    const metricKey = name?.split(' (FY')[0];
                    const m = METRICS.find(x => x.name === metricKey);
                    return [fmt(value, m?.kind || 'number'), name];
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {renderSeriesFor(primaryMetric)}
                {renderSeriesFor(secondaryMetric)}
                {renderSeriesFor(tertiaryMetric)}
              </ChartWrapper>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Detail table for the current view */}
        <div className={`rounded-2xl border ${cardBg} p-5 shadow-sm overflow-x-auto`}>
          <h3 className={`text-base font-bold mb-3 ${textCls}`}>Detail Table</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className={`border-b ${isDarkMode ? 'border-slate-700 text-slate-300' : 'border-slate-200 text-slate-600'}`}>
                <th className="text-left py-2 px-2">Period</th>
                {selectedFys.map(fy => [primaryMetric, secondaryMetric, tertiaryMetric].map(mk => {
                  const m = METRICS.find(x => x.key === mk);
                  return (
                    <th key={`${fy}-${mk}`} className="text-right py-2 px-2 whitespace-nowrap">
                      <span style={{ color: m.color }}>{m.name}</span><br />
                      <span className={`text-[10px] ${subTextCls}`}>FY {fy}</span>
                    </th>
                  );
                }))}
              </tr>
            </thead>
            <tbody>
              {chartData.map((row, ri) => (
                <tr key={ri} className={`border-b ${isDarkMode ? 'border-slate-800' : 'border-slate-100'}`}>
                  <td className={`py-2 px-2 font-medium ${textCls}`}>{row.period}</td>
                  {selectedFys.map(fy => [primaryMetric, secondaryMetric, tertiaryMetric].map(mk => {
                    const m = METRICS.find(x => x.key === mk);
                    const v = row[`${mk}__${fy}`];
                    return (
                      <td key={`${fy}-${mk}`} className={`text-right py-2 px-2 ${textCls}`}>
                        {fmt(v, m.kind)}
                      </td>
                    );
                  }))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
