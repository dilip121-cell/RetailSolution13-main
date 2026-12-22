// Last / Previous / Next browser for saved bills and sale returns of one date.
// The chosen entry is shown read-only on the bill page; the bill being typed is kept.
import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Printer } from 'lucide-react';
import { API } from '../../App';
import { printReceipt } from './shared';

// Local (not UTC) day, so early-morning bills stay on the right date.
const localDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dayOf = (r) => (r.created_at ? localDay(new Date(r.created_at)) : (r.date || '').slice(0, 10));

const RecordNav = ({ type, isDarkMode, onView }) => {
  const isSale = type === 'sale';
  const [date, setDate] = useState(() => localDay(new Date()));
  const [view, setView] = useState(null); // { rows, index }

  const load = async () => {
    try {
      const res = await axios.get(`${API}/${isSale ? 'sales' : 'sale-returns'}`);
      return (res.data || []).filter((r) => dayOf(r) === date)
        .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''));
    } catch { toast.error('Could not load entries'); return null; }
  };

  const showLast = async () => {
    const rows = await load();
    if (!rows) return;
    if (!rows.length) { setView(null); toast.message('No entries for this date'); return; }
    setView({ rows, index: rows.length - 1 });
  };

  // Previous from a blank entry opens the last one; Next past the last returns to it.
  const step = (by) => {
    if (!view) { if (by < 0) showLast(); return; }
    const index = view.index + by;
    if (index >= view.rows.length) { setView(null); return; }
    if (index >= 0) setView({ ...view, index });
  };

  const rec = view ? view.rows[view.index] : null;
  useEffect(() => { onView(rec); }, [rec]); // eslint-disable-line react-hooks/exhaustive-deps

  // While an entry is shown, keep billing hotkeys from saving the bill being typed.
  useEffect(() => {
    if (!view) return undefined;
    const onKey = (e) => {
      if (/^F[1-5]$/.test(e.key)) { e.preventDefault(); e.stopPropagation(); }
      else if (e.key === 'Escape') setView(null);
      else if (e.target.type === 'date') return;
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowRight') step(1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  const btn = `px-3 py-1 rounded text-xs font-semibold disabled:opacity-40 ${isDarkMode ? 'bg-slate-700 text-white hover:bg-slate-600' : 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-100'}`;
  const buttons = (
    <>
      <button type="button" className={btn} onClick={showLast} data-testid={`${type}-nav-last`}>Last</button>
      <button type="button" className={btn} onClick={() => step(-1)} disabled={view && view.index === 0} title="Previous" data-testid={`${type}-nav-prev`}><ChevronLeft className="w-4 h-4" /></button>
      <button type="button" className={btn} onClick={() => step(1)} disabled={!view} title="Next" data-testid={`${type}-nav-next`}><ChevronRight className="w-4 h-4" /></button>
    </>
  );

  return (
    <div className={`flex items-center gap-2 px-2 py-1 ${isDarkMode ? 'bg-slate-800 text-slate-200' : 'bg-slate-100 text-slate-700'}`}>
      <span className="text-[11px] uppercase tracking-wider">Entries of</span>
      <input type="date" value={date} max={localDay(new Date())} onChange={(e) => { setDate(e.target.value); setView(null); }}
        className={`px-2 py-0.5 rounded text-xs border ${isDarkMode ? 'bg-slate-900 border-slate-600' : 'bg-white border-slate-300'}`} data-testid={`${type}-nav-date`} />
      {buttons}
      {rec && (
        <>
          <span className="text-xs font-bold text-amber-600" data-testid={`${type}-nav-view`}>Viewing saved entry {view.index + 1} of {view.rows.length}</span>
          {isSale && !rec.is_exchange && (
            <button type="button" className={`${btn} flex items-center gap-1`} onClick={() => printReceipt(rec)}><Printer className="w-4 h-4" /> Reprint</button>
          )}
          <button type="button" className={`${btn} ml-auto`} onClick={() => setView(null)} data-testid={`${type}-nav-close`}>Back to new (Esc)</button>
        </>
      )}
    </div>
  );
};

export default RecordNav;
