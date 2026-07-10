// Confirm dialog — non-blocking replacement for window.confirm. Exposes a
// global `confirmAction({title, message, confirmText, danger})` helper that
// returns a Promise<boolean> resolved when the user clicks Confirm/Cancel.
// Mount <ConfirmDialogHost /> once at the App root.
import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

let _push = null;

export const confirmAction = (opts = {}) => new Promise((resolve) => {
  if (!_push) {
    // Fallback to window.confirm if the host isn't mounted yet — preserves
    // legacy behaviour in tests / edge cases.
    resolve(window.confirm(opts.message || opts.title || 'Are you sure?'));
    return;
  }
  _push({ ...opts, resolve });
});

export const ConfirmDialogHost = ({ isDarkMode = false }) => {
  const [q, setQ] = useState(null);
  useEffect(() => {
    _push = (item) => setQ(item);
    return () => { _push = null; };
  }, []);

  if (!q) return null;

  const close = (ok) => {
    const r = q.resolve;
    setQ(null);
    r?.(ok);
  };

  const panelCls = isDarkMode
    ? 'bg-slate-900 border-slate-700 text-slate-100'
    : 'bg-white border-slate-200 text-slate-900';
  const subText = isDarkMode ? 'text-slate-400' : 'text-slate-600';
  const cancelCls = isDarkMode
    ? 'bg-slate-800 hover:bg-slate-700 text-slate-200'
    : 'bg-slate-100 hover:bg-slate-200 text-slate-800';
  const confirmCls = q.danger
    ? 'bg-gradient-to-br from-rose-600 to-red-700 hover:from-rose-500 hover:to-red-600 text-white'
    : 'bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white';

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4" data-testid="confirm-dialog">
      <div className={`w-full max-w-md rounded-2xl border shadow-2xl ${panelCls}`}>
        <div className="flex items-start gap-3 p-5">
          <div className={`shrink-0 w-10 h-10 rounded-full flex items-center justify-center ${q.danger ? 'bg-rose-500/15 text-rose-500' : 'bg-blue-500/15 text-blue-500'}`}>
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-base font-bold leading-snug">{q.title || 'Are you sure?'}</div>
            {q.message && <div className={`mt-1 text-sm ${subText}`}>{q.message}</div>}
          </div>
          <button onClick={() => close(false)} className={`p-1 rounded ${isDarkMode ? 'hover:bg-slate-800' : 'hover:bg-slate-100'}`} data-testid="confirm-dialog-close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className={`flex justify-end gap-2 px-5 pb-5`}>
          <button
            onClick={() => close(false)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold ${cancelCls}`}
            data-testid="confirm-dialog-cancel"
          >
            {q.cancelText || 'Cancel'}
          </button>
          <button
            onClick={() => close(true)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold shadow ${confirmCls}`}
            data-testid="confirm-dialog-confirm"
            autoFocus
          >
            {q.confirmText || 'Confirm'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialogHost;
