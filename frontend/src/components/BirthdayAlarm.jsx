// Pop-up with an alarm tone for customer birthdays: from 2 days before until
// the day itself, by English date and by tithi. Shown once a day after "OK".
import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';

const SEEN = 'rs_birthday_alarm_seen';
const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const WHEN = ['TODAY', 'Tomorrow', 'In 2 days'];

async function upcoming(api) {
  const [{ data }, p] = await Promise.all([axios.get(`${api}/customers`), import('../utils/panchang')]);
  const list = [];
  const today = todayIST();
  data.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.birthdate || '') && c.birthdate < today).forEach((c) => {
    const born = p.panchang(c.birthdate);
    [0, 1, 2].forEach((n) => {
      const day = p.addDays(today, n);
      const kinds = [];
      if (c.birthdate.slice(5) === day.slice(5)) kinds.push('Birthday');
      if (p.isTithiDay(day, born.month, born.tithi)) kinds.push('Tithi birthday');
      if (kinds.length) list.push({ name: c.name, phone: c.phone, day, n, kind: kinds.join(' + ') });
    });
  });
  return list.sort((a, b) => a.n - b.n);
}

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

const BirthdayAlarm = ({ api }) => {
  const [list, setList] = useState([]);
  const box = useRef(null);

  useEffect(() => {
    const check = () => {
      if (localStorage.getItem(SEEN) === todayIST()) return;
      upcoming(api).then((found) => { if (found.length) setList(found); }).catch(() => {});
    };
    check();
    const timer = setInterval(check, 30 * 60 * 1000); // app left open overnight
    return () => clearInterval(timer);
  }, [api]);

  const close = () => { localStorage.setItem(SEEN, todayIST()); setList([]); };

  const open = list.length > 0;
  useEffect(() => {
    if (!open) return undefined;
    const stop = ring();
    const before = document.activeElement;
    box.current?.focus();
    // Keep billing keys and scanner input away from the page underneath.
    const onKey = (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') close();
      else if (e.key !== 'Tab') e.preventDefault();
    };
    window.addEventListener('keydown', onKey, true);
    return () => { stop(); window.removeEventListener('keydown', onKey, true); before?.focus?.(); };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[9000] flex items-center justify-center p-4 bg-black/60">
      <div ref={box} tabIndex={-1} role="alertdialog" aria-label="Birthday reminder" data-testid="birthday-alarm"
        className="w-full max-w-lg rounded-3xl overflow-hidden bg-white text-slate-900 shadow-2xl outline-none">
        <div className="px-6 py-5 text-white text-2xl font-extrabold bg-gradient-to-r from-pink-600 to-orange-500">🎂 Customer birthdays</div>
        <div className="max-h-[50vh] overflow-auto px-6 py-2">
          {list.map((b, i) => (
            <div key={i} className="flex items-center gap-3 py-3 border-b border-slate-200">
              <span className={`text-xs font-bold px-2 py-1 rounded-full w-24 text-center ${b.n === 0 ? 'bg-rose-600 text-white' : 'bg-amber-100 text-amber-900'}`}>{WHEN[b.n]}</span>
              <span className="flex-1">
                <span className="block text-lg font-bold">{b.name}</span>
                <span className="block text-sm text-slate-600">{b.kind} · {b.day.split('-').reverse().join('-')}{b.phone ? ` · ${b.phone}` : ''}</span>
              </span>
            </div>
          ))}
        </div>
        <div className="p-4 text-right">
          <button type="button" onClick={close} data-testid="birthday-alarm-ok" className="px-8 py-3 rounded-xl bg-indigo-600 text-white font-bold text-lg">OK, noted</button>
        </div>
      </div>
    </div>
  );
};

export default BirthdayAlarm;
