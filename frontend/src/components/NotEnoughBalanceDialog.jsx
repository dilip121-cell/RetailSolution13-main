// Reusable "NOT ENOUGH BALANCE" modal shown wherever a barcode scan finds
// no in-stock unit — Sale (POS), Sale Return, and Purchase Return (GR Entry).
// Auto-focuses the OK button so a quick Enter dismisses it and the cashier
// can keep scanning without breaking flow.
import React, { useEffect, useRef } from 'react';
import { AlertTriangle, X } from 'lucide-react';

const NotEnoughBalanceDialog = ({
  open,
  onClose,
  barcode,
  reason,        // optional sub-message ('Already sold', 'Returned', 'Unknown barcode'…)
  isDarkMode,
}) => {
  const okRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => okRef.current?.focus(), 50);
    const onKey = (e) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        onClose && onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      data-testid="not-enough-balance-dialog"
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md rounded-2xl shadow-2xl border-2 overflow-hidden ${
          isDarkMode
            ? 'bg-slate-900 border-rose-500/70 text-slate-100'
            : 'bg-white border-rose-500/80 text-slate-900'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-rose-600 to-rose-700 text-white">
          <div className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-5 h-5" />
            Stock Alert
          </div>
          <button onClick={onClose} className="hover:opacity-80" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="p-6 text-center">
          <div className="mx-auto w-16 h-16 rounded-full bg-rose-100 dark:bg-rose-500/15 flex items-center justify-center mb-4">
            <AlertTriangle className="w-9 h-9 text-rose-500" />
          </div>
          <div className="text-2xl font-extrabold tracking-wider text-rose-500 mb-2" data-testid="not-enough-balance-title">
            NOT ENOUGH BALANCE
          </div>
          {barcode && (
            <div className={`text-xs font-mono ${isDarkMode ? 'text-slate-400' : 'text-slate-500'} mb-1`}>
              Barcode: <span className="font-semibold">{barcode}</span>
            </div>
          )}
          {reason && (
            <div className={`text-sm ${isDarkMode ? 'text-slate-300' : 'text-slate-700'} mb-2`}>
              {reason}
            </div>
          )}
          <div className={`text-xs ${isDarkMode ? 'text-slate-400' : 'text-slate-600'}`}>
            This item is not available in stock. Please verify or scan a different barcode.
          </div>
        </div>
        <div className={`px-4 py-3 flex justify-end ${isDarkMode ? 'bg-slate-800/60' : 'bg-slate-50'}`}>
          <button
            ref={okRef}
            onClick={onClose}
            data-testid="not-enough-balance-ok"
            className="px-5 py-2 rounded-md bg-gradient-to-br from-rose-500 to-rose-700 hover:from-rose-400 hover:to-rose-600 text-white font-semibold shadow"
          >
            OK
          </button>
        </div>
      </div>
    </div>
  );
};

export default NotEnoughBalanceDialog;
