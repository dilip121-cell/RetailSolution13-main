import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Trash2, Receipt as ReceiptIcon, Eye, RefreshCw, Printer, Calendar } from 'lucide-react';
import { API } from '../../App';
import { textMain, textSub, fmt, Modal, printReceipt } from './shared';

// `YYYY-MM-DD` for today's date in the user's local TZ.
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const SalesHistoryTab = ({ isDarkMode, initialAction }) => {
  const [sales, setSales] = useState([]);
  const [returns, setReturns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [search, setSearch] = useState('');

  // Date filter — one of: 'all' | 'today' | 'single' | 'range'.
  // Defaults to 'today' so the screen shows just the current shift's bills
  // when the cashier first opens it.
  const [dateMode, setDateMode] = useState('today');
  const [singleDate, setSingleDate] = useState(todayStr());
  const [fromDate, setFromDate] = useState(todayStr());
  const [toDate, setToDate] = useState(todayStr());

  // Type toggle — show Sales, Sale Returns, or both side-by-side.
  const [typeFilter, setTypeFilter] = useState('sales'); // 'sales' | 'returns' | 'both'

  const load = async () => {
    setLoading(true);
    try {
      const [salesRes, retRes] = await Promise.all([
        axios.get(`${API}/sales`),
        axios.get(`${API}/sale-returns`).catch(() => ({ data: [] })),
      ]);
      setSales(salesRes.data || []);
      setReturns(retRes.data || []);
    } catch (e) {
      toast.error('Failed to load sales');
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  // Deep-link from Global Search (Ctrl+K jumping to a specific bill):
  //  - widen the date filter to "all" so the target bill is definitely visible
  //  - pre-fill the search box with the bill_no
  //  - once sales load, auto-open the bill's detail modal.
  useEffect(() => {
    if (!initialAction?.bill_no) return;
    setDateMode('all');
    setTypeFilter('sales');
    setSearch(initialAction.bill_no);
  }, [initialAction]);

  useEffect(() => {
    if (!initialAction?.bill_no || sales.length === 0) return;
    const target = sales.find((s) => s.id === initialAction.id) ||
                   sales.find((s) => (s.bill_no || '').toLowerCase() === initialAction.bill_no.toLowerCase());
    if (target) setViewing(target);
  }, [initialAction, sales]);

  const deleteSale = async (id, billNo) => {
    if (!window.confirm(`Delete bill ${billNo}? Barcodes will be restored to stock.`)) return;
    try {
      await axios.delete(`${API}/sales/${id}`);
      toast.success('Bill deleted');
      load();
    } catch {
      toast.error('Delete failed');
    }
  };

  // Extract `YYYY-MM-DD` from a row regardless of whether the backend stored
  // it on `.date` or `.created_at`. Works for both sales and sale-returns.
  const billDate = (s) => (s.date || (s.created_at || '').slice(0, 10) || '');

  // Normalise sale-returns into the same shape the table renders for sales:
  // amounts come from sell_price / total, `type` distinguishes the icon &
  // colour. Per-row `id` survives so delete actions stay row-specific.
  const normalisedReturns = useMemo(() => returns.map((r) => ({
    id: r.id,
    bill_no: r.bill_no || r.return_id || '—',
    date: billDate(r),
    created_at: r.created_at,
    customer_name: r.customer_name || '',
    customer_phone: r.customer_phone || '',
    payment_mode: 'Refund',
    items: [{
      item: r.item || '', size: r.size || '', barcode: r.barcode || '',
      mrp: Number(r.sell_price || r.amount || 0),
      sell_price: Number(r.sell_price || r.amount || 0),
      total: Number(r.sell_price || r.amount || 0),
    }],
    total: -Math.abs(Number(r.sell_price || r.amount || r.total || 0)),
    reason: r.reason || '',
    _isReturn: true,
  })), [returns]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const tdy = todayStr();
    const pool = typeFilter === 'returns'
      ? normalisedReturns
      : typeFilter === 'both'
      ? [...sales.map(s => ({ ...s, _isReturn: false })), ...normalisedReturns]
      : sales.map(s => ({ ...s, _isReturn: false }));
    return pool.filter((s) => {
      const d = billDate(s);
      if (dateMode === 'today' && d !== tdy) return false;
      if (dateMode === 'single' && d !== singleDate) return false;
      if (dateMode === 'range') {
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
      }
      if (!q) return true;
      return (
        (s.bill_no || '').toLowerCase().includes(q) ||
        (s.customer_name || '').toLowerCase().includes(q) ||
        (s.customer_phone || '').toLowerCase().includes(q) ||
        (s.date || '').toLowerCase().includes(q)
      );
    }).sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));
  }, [sales, normalisedReturns, typeFilter, search, dateMode, singleDate, fromDate, toDate]);

  // ===== Net Revenue =====
  // Always computed as (Sales − Sale Returns) inside the current date window,
  // regardless of the Sales/Returns/Both type filter. The cashier sees the
  // same "true" revenue figure no matter which view is active.
  const netRevenue = useMemo(() => {
    const tdy = todayStr();
    const inWindow = (d) => {
      if (dateMode === 'today' && d !== tdy) return false;
      if (dateMode === 'single' && d !== singleDate) return false;
      if (dateMode === 'range') {
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
      }
      return true;
    };
    const salesSum = sales.reduce((s, x) => {
      if (!inWindow(billDate(x))) return s;
      return s + Number(x.total || 0);
    }, 0);
    const returnsSum = normalisedReturns.reduce((s, x) => {
      if (!inWindow(billDate(x))) return s;
      // normalisedReturns store total as negative; use abs so we subtract once.
      return s + Math.abs(Number(x.total || 0));
    }, 0);
    return salesSum - returnsSum;
  }, [sales, normalisedReturns, dateMode, singleDate, fromDate, toDate]);

  const totalRevenue = netRevenue;

  return (
    <div className={`p-5 rounded-xl border ${isDarkMode ? 'bg-slate-900/70 border-slate-600' : 'bg-white border-slate-300 shadow-sm'}`}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
        <h3 className={`text-lg font-semibold ${textMain(isDarkMode)}`}>Sales History</h3>
        <div className="flex items-center gap-2">
          <input
            placeholder="Search bill / customer / phone / date"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={`px-3 py-2 rounded-lg border ${
              isDarkMode
                ? 'bg-slate-800 text-slate-100 border-slate-600'
                : 'bg-white text-slate-900 border-slate-400'
            } focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 w-72`}
          />
          <button onClick={load} className="px-3 py-2 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white flex items-center gap-1 shadow">
            <RefreshCw className="w-4 h-4" /> Reload
          </button>
        </div>
      </div>

      {/* Type + Date filter row */}
      <div className={`mb-3 p-2.5 rounded-lg flex items-center flex-wrap gap-2 ${
        isDarkMode ? 'bg-slate-900/40 border border-slate-700' : 'bg-slate-100 border border-slate-200'
      }`}>
        <span className={`text-xs font-semibold uppercase tracking-wide ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Show</span>
        {[
          { id: 'sales',   label: 'Sales' },
          { id: 'returns', label: 'Sale Returns' },
          { id: 'both',    label: 'Both' },
        ].map((m) => {
          const active = typeFilter === m.id;
          return (
            <button
              key={m.id}
              onClick={() => setTypeFilter(m.id)}
              data-testid={`history-type-${m.id}`}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                active
                  ? (m.id === 'returns' ? 'bg-gradient-to-br from-rose-600 to-rose-700 text-white shadow' : 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow')
                  : isDarkMode
                  ? 'bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-600'
                  : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-300'
              }`}
            >
              {m.label}
            </button>
          );
        })}

        <span className={`ml-3 text-xs font-semibold uppercase tracking-wide ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>Date</span>
        <Calendar className={`w-4 h-4 ${isDarkMode ? 'text-slate-300' : 'text-slate-600'}`} />
        {[
          { id: 'today',  label: 'Current Date' },
          { id: 'single', label: 'Other Date' },
          { id: 'range',  label: 'From – To' },
          { id: 'all',    label: 'All' },
        ].map((m) => {
          const active = dateMode === m.id;
          return (
            <button
              key={m.id}
              onClick={() => setDateMode(m.id)}
              data-testid={`history-date-mode-${m.id}`}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                active
                  ? 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white shadow'
                  : isDarkMode
                  ? 'bg-slate-800 text-slate-200 hover:bg-slate-700 border border-slate-600'
                  : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-300'
              }`}
            >
              {m.label}
            </button>
          );
        })}

        {dateMode === 'single' && (
          <input
            type="date"
            value={singleDate}
            onChange={(e) => setSingleDate(e.target.value)}
            data-testid="history-single-date"
            className={`px-2 py-1.5 rounded-md border text-sm ${
              isDarkMode
                ? 'bg-slate-800 text-slate-100 border-slate-600'
                : 'bg-white text-slate-900 border-slate-300'
            } focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
          />
        )}
        {dateMode === 'range' && (
          <>
            <label className={`text-xs ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>From</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              data-testid="history-from-date"
              className={`px-2 py-1.5 rounded-md border text-sm ${
                isDarkMode
                  ? 'bg-slate-800 text-slate-100 border-slate-600'
                  : 'bg-white text-slate-900 border-slate-300'
              } focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
            />
            <label className={`text-xs ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>To</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              data-testid="history-to-date"
              className={`px-2 py-1.5 rounded-md border text-sm ${
                isDarkMode
                  ? 'bg-slate-800 text-slate-100 border-slate-600'
                  : 'bg-white text-slate-900 border-slate-300'
              } focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
            />
          </>
        )}
      </div>

      <div className={`mb-3 text-sm ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
        Showing <b className={textMain(isDarkMode)}>{filtered.length}</b> {typeFilter === 'returns' ? 'returns' : typeFilter === 'both' ? 'rows' : 'bills'} · Net Revenue: <b className={totalRevenue >= 0 ? 'text-emerald-500' : 'text-rose-500'} data-testid="history-net-revenue">{fmt(totalRevenue)}</b>
      </div>

      <div className="overflow-x-auto rounded-lg">
        <table className="w-full text-sm">
          <thead>
            <tr className={`${isDarkMode ? 'bg-slate-700 text-slate-200' : 'bg-slate-300 text-slate-800'}`}>
              <th className="px-3 py-2 text-left">Type</th>
              <th className="px-3 py-2 text-left">Bill #</th>
              <th className="px-3 py-2 text-left">Date</th>
              <th className="px-3 py-2 text-left">Customer</th>
              <th className="px-3 py-2 text-left">Payment</th>
              <th className="px-3 py-2 text-right">Items</th>
              <th className="px-3 py-2 text-right">Total</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className={`text-center py-6 ${textSub(isDarkMode)}`}>Loading…</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={8} className={`text-center py-6 ${textSub(isDarkMode)}`} data-testid="history-empty">No records</td></tr>
            ) : filtered.map(s => {
              const isReturn = !!s._isReturn;
              return (
                <tr key={`${isReturn ? 'r' : 's'}-${s.id}`} className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-300'} ${textMain(isDarkMode)}`} data-testid={`history-row-${s.id}`}>
                  <td className="px-3 py-2">
                    {isReturn ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-500/20 text-rose-500">RETURN</span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/20 text-emerald-500">SALE</span>
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono">{s.bill_no}</td>
                  <td className="px-3 py-2">{s.date}</td>
                  <td className="px-3 py-2">{s.customer_name || '-'}<div className={`text-xs ${textSub(isDarkMode)}`}>{s.customer_phone || ''}</div></td>
                  <td className="px-3 py-2">{s.payment_mode}</td>
                  <td className="px-3 py-2 text-right">{(s.items || []).length}</td>
                  <td className={`px-3 py-2 text-right font-semibold ${(s.total ?? 0) < 0 ? 'text-rose-500' : 'text-emerald-500'}`}>{fmt(s.total)}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setViewing(s)} className="text-blue-500 hover:text-blue-400" title="View"><Eye className="w-4 h-4" /></button>
                      {!isReturn && (
                        <>
                          <button onClick={() => printReceipt(s)} className={isDarkMode ? 'text-slate-300 hover:text-slate-100' : 'text-slate-600 hover:text-slate-800'} title="Print"><Printer className="w-4 h-4" /></button>
                          <button onClick={() => deleteSale(s.id, s.bill_no)} className="text-rose-500 hover:text-rose-400" title="Delete"><Trash2 className="w-4 h-4" /></button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {viewing && (
        <Modal onClose={() => setViewing(null)} isDarkMode={isDarkMode} title={`Bill ${viewing.bill_no}`}>
          <div className={`text-base ${textMain(isDarkMode)} space-y-3`}>
            <div className="grid grid-cols-3 gap-3">
              <div><b>Date:</b> {viewing.date}</div>
              <div><b>Customer:</b> {viewing.customer_name || '-'} {viewing.customer_phone && `(${viewing.customer_phone})`}</div>
              <div><b>Payment:</b> {viewing.payment_mode}</div>
            </div>
            {viewing.is_exchange && (
              <div className="inline-block px-3 py-1 rounded text-xs font-bold bg-amber-500/20 text-amber-600" data-testid="history-view-exchange-badge">
                EXCHANGE BILL
              </div>
            )}
            <hr className={isDarkMode ? 'border-slate-700' : 'border-gray-200'} />

            {viewing.is_exchange && Array.isArray(viewing.exchange_returned_lines) && viewing.exchange_returned_lines.length > 0 && (
              <div data-testid="history-view-returned-section">
                <div className={`text-base font-bold uppercase tracking-wider mb-2 ${isDarkMode ? 'text-rose-300' : 'text-rose-600'}`}>Items Returned</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className={textSub(isDarkMode)}>
                      <th className="text-left py-2">Barcode</th><th className="text-left">Item</th>
                      <th className="text-left">Brand</th><th className="text-left">Size</th>
                      <th className="text-left">From Bill</th><th className="text-right">MRP</th>
                      <th className="text-right">Disc</th><th className="text-right">Amount</th>
                    </tr></thead>
                    <tbody>
                      {viewing.exchange_returned_lines.map((r, i) => {
                        const mrp = Number(r.mrp || r.sell_price || 0);
                        const sell = Number(r.sell_price || 0) || mrp;
                        const disc = Math.max(0, mrp - sell);
                        return (
                          <tr key={`ret-${i}`} className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
                            <td className="py-2 font-mono">{r.barcode}</td>
                            <td>{r.item}</td>
                            <td>{r.brand || '-'}</td>
                            <td>{r.size || '-'}</td>
                            <td className="font-mono text-xs">{r.original_bill_no || '-'}</td>
                            <td className="text-right">{fmt(mrp)}</td>
                            <td className="text-right text-rose-500">{fmt(disc)}</td>
                            <td className="text-right font-semibold text-rose-500">-{fmt(sell)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className={`text-base font-bold uppercase tracking-wider mt-5 mb-2 ${isDarkMode ? 'text-emerald-300' : 'text-emerald-600'}`}>Items Given (Exchanged In)</div>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className={textSub(isDarkMode)}>
                  <th className="text-left py-2">Barcode</th><th className="text-left">Item</th>
                  <th className="text-left">Size</th><th className="text-right">MRP</th>
                  <th className="text-right">Disc</th><th className="text-right">Price</th>
                </tr></thead>
                <tbody>
                  {(viewing.items || []).map((it, i) => (
                    <tr key={i} className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
                      <td className="py-2 font-mono">{it.barcode}</td>
                      <td>{it.item}</td><td>{it.size}</td>
                      <td className="text-right">{fmt(it.mrp)}</td>
                      <td className="text-right text-rose-500">{fmt(it.selling_discount ?? it.dis_rs)}</td>
                      <td className="text-right font-semibold">{fmt(it.sell_price ?? it.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Loyalty redemption + F.TOTAL block — only shown when the
                customer redeemed points on this bill. Mirrors the printed
                receipt so cashiers + customers see the same breakdown. */}
            {Number(viewing.points_redeemed || 0) > 0 && (() => {
              const pts = Number(viewing.points_redeemed || 0);
              const rupees = Number(viewing.redeem_rupees || 0) || (pts * (Number(viewing.redeem_value || 1) || 1));
              const cashPaid = (viewing.items || []).reduce((t, it) => t + Number(it.sell_price || it.total || 0), 0);
              const fTotal = Math.max(0, cashPaid - rupees);
              return (
                <div className="pt-3 mt-2 border-t border-current/20 text-base" data-testid="history-view-loyalty-block">
                  <div className="flex justify-between">
                    <span>Cash Paid</span>
                    <span className="font-semibold">{fmt(cashPaid)}</span>
                  </div>
                  <div className="flex justify-between" data-testid="history-view-red-pts">
                    <span className="text-amber-500">RED PTS ({pts} pts)</span>
                    <span className="font-semibold text-rose-500">-{fmt(rupees)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-lg mt-2 pt-2 border-t border-current/20" data-testid="history-view-f-total">
                    <span>F.TOTAL</span>
                    <span className="text-emerald-500">{fmt(fTotal)}</span>
                  </div>
                </div>
              );
            })()}

            {/* Default total row — kept for non-loyalty bills so the modal
                always shows a clear final number. */}
            {!(Number(viewing.points_redeemed || 0) > 0) && (
              <div className="flex justify-between font-semibold pt-3 text-lg">
                <span>Total</span><span className={Number(viewing.total) < 0 ? 'text-rose-500' : 'text-emerald-500'}>{fmt(viewing.total)}</span>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};


export default SalesHistoryTab;
