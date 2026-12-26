// One pop-up for all alerts, with Snooze and "Done for today" per kind.
import React, { useEffect, useRef, useState } from 'react';
import { getSettings } from '../utils/settings';
import { SOURCES, alertSettings, todayIST } from '../utils/alerts';

const KEY = 'rs_alert_state'; // { kind: { until: ms, done: 'YYYY-MM-DD' } }
const state = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

function ring() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return () => {};
  const ctx = new Audio();
  let left = 8; // about 16 seconds
  const chime = () => {
    [0, 0.25, 0.5].forEach((at, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = [880, 1175, 1480][i];
      gain.gain.setValueAtTime(0.25, ctx.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + at + 0.22);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + 0.23);
    });
    left -= 1;
    if (left <= 0) clearInterval(timer);
  };
  const timer = setInterval(chime, 2000);
  chime();
  return () => { clearInterval(timer); ctx.close(); };
}

const AlertCenter = ({ api }) => {
  const [groups, setGroups] = useState([]);
  const box = useRef(null);
  const showing = useRef([]);
  showing.current = groups;

  useEffect(() => {
    let busy = false;
    const check = async () => {
      if (busy) return;
      busy = true;
      const options = alertSettings(getSettings().alerts);
      const seen = state();
      const found = [];
      for (const [kind, source] of Object.entries(SOURCES)) {
        const s = seen[kind] || {};
        if (!options[kind].on || s.done === todayIST() || (s.until || 0) > Date.now()) continue;
        try {
          const list = await source.load(api, options[kind]);
          if (list.length) found.push({ kind, label: source.label, snooze: options[kind].snooze, list: list.sort((a, b) => a.when.localeCompare(b.when)) });
        } catch { /* try again next minute */ }
      }
      busy = false;
      if (found.length && !showing.current.length) setGroups(found);
    };
    const first = setTimeout(check, 1500); // let the saved settings arrive
    const timer = setInterval(check, 60 * 1000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, [api]);

  const settle = (list, done) => {
    const seen = state();
    list.forEach((g) => { seen[g.kind] = done ? { done: todayIST() } : { until: Date.now() + g.snooze * 60000 }; });
    localStorage.setItem(KEY, JSON.stringify(seen));
    setGroups((all) => all.filter((g) => !list.includes(g)));
  };

  const open = groups.length > 0;
  useEffect(() => {
    if (!open) return undefined;
    const stop = alertSettings(getSettings().alerts).sound ? ring() : () => {};
    const before = document.activeElement;
    box.current?.focus();
    // Keep billing keys and scanner input away from the page underneath.
    const onKey = (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') settle(showing.current, false);
      else if (e.key !== 'Tab') e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => { stop(); window.removeEventListener('keydown', onKey, true); before?.focus?.(); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[9000] flex items-center justify-center p-4 bg-black/60">
      <div ref={box} tabIndex={-1} role="alertdialog" aria-label="Alerts" data-testid="alert-popup"
        className="w-full max-w-xl max-h-[90vh] overflow-auto rounded-3xl bg-white text-slate-900 shadow-2xl outline-none">
        {groups.map((g) => (
          <section key={g.kind} data-testid={`alert-${g.kind}`}>
            <h2 className="px-6 py-3 text-xl font-extrabold text-white bg-gradient-to-r from-pink-600 to-orange-500">{g.label}</h2>
            <div className="px-6">
              {g.list.map((a, i) => (
                <div key={i} className="py-2 border-b border-slate-200">
                  <div className="text-lg font-bold">{a.title}</div>
                  <div className="text-sm text-slate-600">{a.note}</div>
                </div>
              ))}
            </div>
            <div className="px-6 py-3 flex gap-3 justify-end">
              <button type="button" onClick={() => settle([g], false)} data-testid={`alert-snooze-${g.kind}`} className="px-4 py-2 rounded-xl border border-slate-300 font-bold">Snooze {g.snooze} min</button>
              <button type="button" onClick={() => settle([g], true)} data-testid={`alert-done-${g.kind}`} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold">Done for today</button>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};

export default AlertCenter;
