/**
 * ResolutionPicker — small dropdown that lets the user pick a target screen
 * resolution. We adapt the global root font-size (since the whole app uses
 * Tailwind's rem-based spacing) so every tab fits on one screen at the chosen
 * width. The selection is persisted to localStorage so it survives reloads
 * and applies before React paints.
 */
import React, { useState, useEffect, useRef } from 'react';
import { Monitor, Check, ChevronDown } from 'lucide-react';

// width × height  →  root font-size (px) chosen so the existing layout fits
// comfortably without horizontal scroll at that width.
export const RESOLUTIONS = [
  { id: '1280x768',  label: '1280 × 768',  width: 1280, height: 768,  fontPx: 12.5 },
  { id: '1344x768',  label: '1344 × 768',  width: 1344, height: 768,  fontPx: 13   },
  { id: '1366x768',  label: '1366 × 768',  width: 1366, height: 768,  fontPx: 13.5 },
  { id: '1440x900',  label: '1440 × 900',  width: 1440, height: 900,  fontPx: 14   },
  { id: '1600x900',  label: '1600 × 900',  width: 1600, height: 900,  fontPx: 14.5 },
  { id: '1920x1080', label: '1920 × 1080', width: 1920, height: 1080, fontPx: 16   },
];

const STORAGE_KEY = 'rsolns_resolution_id';
const DEFAULT_ID = '1344x768';

export const applyResolution = (id) => {
  const res = RESOLUTIONS.find((r) => r.id === id) || RESOLUTIONS.find((r) => r.id === DEFAULT_ID);
  if (!res) return;
  document.documentElement.style.fontSize = `${res.fontPx}px`;
  document.documentElement.setAttribute('data-resolution', res.id);
};

// Run as early as possible so the very first paint uses the saved scale.
if (typeof window !== 'undefined') {
  const saved = window.localStorage?.getItem(STORAGE_KEY) || DEFAULT_ID;
  applyResolution(saved);
}

const ResolutionPicker = ({ isDarkMode, compact = false }) => {
  const [currentId, setCurrentId] = useState(
    () => (typeof window !== 'undefined' && window.localStorage?.getItem(STORAGE_KEY)) || DEFAULT_ID
  );
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    applyResolution(currentId);
    window.localStorage?.setItem(STORAGE_KEY, currentId);
  }, [currentId]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  const current = RESOLUTIONS.find((r) => r.id === currentId) || RESOLUTIONS[1];

  const btnCls = isDarkMode
    ? 'bg-slate-700/50 text-slate-200 hover:bg-slate-700 border border-slate-600'
    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300';

  return (
    <div ref={wrapRef} className="relative" data-testid="resolution-picker">
      <button
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-2 px-3 py-2 rounded-lg transition-all text-sm font-medium ${btnCls}`}
        data-testid="resolution-picker-btn"
        title="Choose display size"
      >
        <Monitor className="w-4 h-4" />
        {compact ? current.id.replace('x', '×') : current.label}
        <ChevronDown className="w-3.5 h-3.5 opacity-70" />
      </button>
      {open && (
        <div
          className={`absolute right-0 top-full mt-1.5 z-50 rounded-lg overflow-hidden shadow-xl border min-w-[180px] ${
            isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-200'
          }`}
        >
          {RESOLUTIONS.map((r) => {
            const active = r.id === currentId;
            return (
              <button
                key={r.id}
                onClick={() => { setCurrentId(r.id); setOpen(false); }}
                data-testid={`resolution-opt-${r.id}`}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors ${
                  isDarkMode
                    ? `text-slate-200 ${active ? 'bg-blue-600/20' : 'hover:bg-slate-700/60'}`
                    : `text-slate-700 ${active ? 'bg-blue-50' : 'hover:bg-slate-50'}`
                }`}
              >
                <span>{r.label}</span>
                {active && <Check className="w-4 h-4 text-blue-500" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ResolutionPicker;
