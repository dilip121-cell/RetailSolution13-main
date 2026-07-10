// Held Bills tab — lists every bill the cashier parked from the Sale tab
// (BILL HOLD / F12). Each held bill can be recalled (restores the cart on
// the New Bill tab) or deleted. Storage is `localStorage['billing_held']`
// (an array of { at, cart, phone, customer, paymentMode }).
import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { PauseCircle, RotateCcw, Trash2, RefreshCw } from 'lucide-react';
import { textMain, textSub, fmt } from './shared';

const loadHeld = () => {
  try { return JSON.parse(localStorage.getItem('billing_held') || '[]'); }
  catch { return []; }
};

const HeldBillsTab = ({ isDarkMode, onRecall }) => {
  const [held, setHeld] = useState(loadHeld);

  // Refresh whenever the user navigates back to this tab — handles bills
  // added via F12 since the component last mounted.
  useEffect(() => {
    const refresh = () => setHeld(loadHeld());
    window.addEventListener('storage', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const deleteHeld = (idx) => {
    const next = held.filter((_, i) => i !== idx);
    localStorage.setItem('billing_held', JSON.stringify(next));
    setHeld(next);
    toast.success('Held bill removed');
  };

  const billTotal = (snap) => (snap.cart || []).reduce(
    (s, c) => s + Number(c.total || c.sell_price || 0), 0
  );

  const fmtTime = (iso) => {
    try { return new Date(iso).toLocaleString('en-GB', { hour12: false }); }
    catch { return iso || '—'; }
  };

  return (
    <div className={`p-5 rounded-xl border ${isDarkMode ? 'bg-slate-900/70 border-slate-600' : 'bg-white border-slate-300 shadow-sm'}`} data-testid="held-bills-tab">
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div className="flex items-center gap-2">
          <PauseCircle className="w-5 h-5 text-blue-500" />
          <h3 className={`text-lg font-semibold ${textMain(isDarkMode)}`}>Held Bills</h3>
          <span className={`text-xs ${isDarkMode ? 'text-slate-300' : 'text-slate-700'}`}>
            {held.length} on hold
          </span>
        </div>
        <button
          onClick={() => setHeld(loadHeld())}
          className="px-3 py-2 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white text-sm flex items-center gap-1 shadow"
          data-testid="held-bills-reload-btn"
        >
          <RefreshCw className="w-4 h-4" /> Reload
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg">
        <table className="w-full text-sm">
          <thead>
            <tr className={`${isDarkMode ? 'bg-slate-700 text-slate-200' : 'bg-slate-300 text-slate-800'}`}>
              <th className="px-3 py-2 text-left">#</th>
              <th className="px-3 py-2 text-left">Held At</th>
              <th className="px-3 py-2 text-left">Customer</th>
              <th className="px-3 py-2 text-right">Items</th>
              <th className="px-3 py-2 text-right">Amount</th>
              <th className="px-3 py-2 text-left">Mode</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {held.length === 0 ? (
              <tr>
                <td colSpan={7} className={`text-center py-10 ${isDarkMode ? 'text-slate-400' : 'text-slate-500'}`} data-testid="held-bills-empty">
                  No bills on hold. Press <b>F12 / Bill Hold</b> on the New Bill tab to park a cart here.
                </td>
              </tr>
            ) : held.map((h, i) => (
              <tr
                key={i}
                className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-300'} ${textMain(isDarkMode)}`}
                data-testid={`held-bill-row-${i}`}
              >
                <td className="px-3 py-2 font-mono">{i + 1}</td>
                <td className="px-3 py-2 text-xs">{fmtTime(h.at)}</td>
                <td className="px-3 py-2">
                  <div>{h.customer?.name || '-'}</div>
                  <div className={`text-xs ${textSub(isDarkMode)}`}>{h.phone || ''}</div>
                </td>
                <td className="px-3 py-2 text-right">{(h.cart || []).length}</td>
                <td className="px-3 py-2 text-right font-semibold text-emerald-500">{fmt(billTotal(h))}</td>
                <td className="px-3 py-2">{h.paymentMode || 'Cash'}</td>
                <td className="px-3 py-2 text-right">
                  <div className="flex justify-end gap-2">
                    <button
                      onClick={() => onRecall(i)}
                      data-testid={`held-bill-recall-${i}`}
                      className="px-2.5 py-1 rounded-md bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white text-xs font-semibold flex items-center gap-1 shadow"
                      title="Recall onto New Bill"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Recall
                    </button>
                    <button
                      onClick={() => deleteHeld(i)}
                      data-testid={`held-bill-delete-${i}`}
                      className="px-2 py-1 rounded-md bg-rose-500/20 text-rose-500 hover:bg-rose-500/30 text-xs flex items-center"
                      title="Delete held bill"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default HeldBillsTab;
