import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { API } from '../App';
import { panchang, festivals, isTithiDay, iso, addDays } from '../utils/panchang';

const FIRST = 2025;
const LAST = 2100;
const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const CalendarApp = ({ isDarkMode }) => {
  const today = iso(Date.now() + 5.5 * 3600e3);
  const [year, setYear] = useState(Math.max(FIRST, Number(today.slice(0, 4))));
  const [month, setMonth] = useState(Number(today.slice(5, 7)) - 1);
  const [picked, setPicked] = useState(today);
  const [english, setEnglish] = useState(true);
  const [people, setPeople] = useState([]);
  const [reminders, setReminders] = useState([]);

  useEffect(() => {
    axios.get(`${API}/customers`).then((r) => setPeople(
      r.data.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.birthdate || '')).map((c) => ({ ...c, born: panchang(c.birthdate) })),
    )).catch(() => {});
    axios.get(`${API}/reminders`).then((r) => setReminders(r.data)).catch(() => {});
  }, []);

  const days = useMemo(() => {
    const first = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const list = [];
    for (let d = first; d.slice(5, 7) === first.slice(5, 7); d = addDays(d, 1)) {
      const marks = festivals(d).map((name) => ({ type: 'festival', text: name }));
      reminders.filter((r) => r.due_date === d && !r.is_done).forEach((r) => marks.push({ type: 'reminder', text: r.title }));
      people.forEach((c) => {
        const who = `${c.name}${c.phone ? ` (${c.phone})` : ''}`;
        if (c.birthdate >= d) return;
        if (isTithiDay(d, c.born.month, c.born.tithi)) marks.push({ type: 'tithi', text: `Tithi birthday: ${who}` });
        if (english && c.birthdate.slice(5) === d.slice(5)) marks.push({ type: 'birthday', text: `Birthday: ${who}` });
      });
      list.push({ date: d, ...panchang(d), marks });
    }
    return list;
  }, [year, month, people, reminders, english]);

  const move = (by) => {
    const next = year * 12 + month + by;
    if (next < FIRST * 12 || next > LAST * 12 + 11) return;
    setYear(Math.floor(next / 12)); setMonth(next % 12);
  };

  const card = `rounded-3xl shadow-sm border ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`;
  const pill = 'h-10 px-3 rounded-xl bg-white/20 hover:bg-white/30 text-white font-bold flex items-center';
  const tone = { festival: 'bg-orange-500 text-white', birthday: 'bg-pink-600 text-white', tithi: 'bg-purple-600 text-white', reminder: 'bg-blue-600 text-white' };
  const soft = { festival: 'bg-orange-50 text-orange-900 border-orange-500', birthday: 'bg-pink-50 text-pink-900 border-pink-600', tithi: 'bg-purple-50 text-purple-900 border-purple-600', reminder: 'bg-blue-50 text-blue-900 border-blue-600' };
  const blanks = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
  const selected = days.find((d) => d.date === picked);
  const marked = days.filter((d) => d.marks.length);
  const moonIcon = (t) => (t === 14 ? '🌕' : t === 29 ? '🌑' : '');
  const lunar = [...new Set(days.map((d) => d.label.replace(/ (Shukla|Krishna|Purnima|Amavasya).*/, '')))].join(' – ');
  const weekday = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' });

  return (
    <div className="flex gap-3 flex-1 min-h-0" data-testid="calendar-app">
      <div className={`${card} flex-1 min-w-0 overflow-hidden flex flex-col`}>
        <div className="flex items-center gap-2 px-5 py-4 flex-wrap bg-gradient-to-r from-indigo-600 via-fuchsia-600 to-orange-500 text-white">
          <div className="mr-auto">
            <div className="text-3xl font-extrabold leading-tight">{NAMES[month]} {year}</div>
            <div className="text-sm font-semibold">{lunar}</div>
          </div>
          <button className={pill} onClick={() => move(-1)} title="Previous month" data-testid="cal-prev"><ChevronLeft className="w-5 h-5" /></button>
          <select className={pill} value={month} onChange={(e) => setMonth(Number(e.target.value))} data-testid="cal-month">
            {NAMES.map((n, i) => <option key={n} value={i} className="text-black">{n}</option>)}
          </select>
          <select className={pill} value={year} onChange={(e) => setYear(Number(e.target.value))} data-testid="cal-year">
            {Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i).map((y) => <option key={y} value={y} className="text-black">{y}</option>)}
          </select>
          <button className={pill} onClick={() => move(1)} title="Next month" data-testid="cal-next"><ChevronRight className="w-5 h-5" /></button>
          <button className={pill} onClick={() => { setYear(Number(today.slice(0, 4))); setMonth(Number(today.slice(5, 7)) - 1); setPicked(today); }}>Today</button>
        </div>
        <div className="grid grid-cols-7 gap-1.5 p-3 flex-1 content-start overflow-auto">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d, i) => <div key={d} className={`text-center font-extrabold text-sm py-1 ${i === 0 ? 'text-rose-600' : ''}`}>{d}</div>)}
          {Array.from({ length: blanks }, (_, i) => <div key={`b${i}`} />)}
          {days.map((d, index) => {
            const sunday = (blanks + index) % 7 === 0;
            const look = d.date === picked ? 'ring-2 ring-indigo-600 bg-indigo-50 text-slate-900'
              : d.marks.some((m) => m.type === 'festival') ? 'bg-orange-50 text-slate-900'
                : isDarkMode ? 'bg-slate-700/40' : 'bg-slate-50';
            return (
              <button key={d.date} onClick={() => setPicked(d.date)} data-testid={`cal-day-${d.date}`}
                className={`min-h-[94px] p-1.5 rounded-2xl text-left flex flex-col gap-1 overflow-hidden transition hover:shadow-md ${look}`}>
                <span className="flex justify-between items-center">
                  <span className={`text-xl font-extrabold leading-none ${d.date === today ? 'bg-rose-600 text-white rounded-full w-8 h-8 flex items-center justify-center' : sunday ? 'text-rose-600' : ''}`}>{Number(d.date.slice(8))}</span>
                  <span className="text-base">{moonIcon(d.tithi)}</span>
                </span>
                <span className="text-xs font-semibold leading-tight opacity-75">{d.label.replace(/^(Adhik )?\w+ /, '')}</span>
                {d.marks.slice(0, 2).map((m, i) => <span key={i} className={`text-xs leading-tight rounded-md px-1.5 py-0.5 truncate w-full ${tone[m.type]}`}>{m.text}</span>)}
                {d.marks.length > 2 && <span className="text-xs font-bold">+{d.marks.length - 2} more</span>}
              </button>
            );
          })}
        </div>
      </div>
      <div className={`${card} p-4 w-80 shrink-0 overflow-auto`}>
        {selected && (
          <div className="mb-4 rounded-2xl p-4 text-white bg-gradient-to-br from-indigo-600 to-purple-700" data-testid="cal-selected">
            <div className="text-sm font-bold">{weekday(selected.date)}</div>
            <div className="text-4xl font-extrabold">{selected.date.split('-').reverse().join('-')}</div>
            <div className="mt-1 font-semibold">{moonIcon(selected.tithi)} {selected.label}</div>
            {selected.marks.map((m, i) => <div key={i} className="mt-2 rounded-lg px-3 py-2 text-sm font-semibold bg-white/20">{m.text}</div>)}
          </div>
        )}
        <div className="font-extrabold text-lg mb-2">Important dates</div>
        <div data-testid="cal-list" className="space-y-2">
          {marked.map((d) => d.marks.map((m, i) => (
            <button key={`${d.date}${i}`} onClick={() => setPicked(d.date)} className={`w-full text-left flex items-center gap-3 p-2 rounded-xl border-l-4 text-sm ${soft[m.type]}`}>
              <b className="text-lg w-7 text-center">{Number(d.date.slice(8))}</b>
              <span className="font-semibold">{m.text}</span>
            </button>
          )))}
          {!marked.length && <div className="text-sm opacity-70">Nothing marked this month.</div>}
        </div>
        <label className="mt-4 text-sm font-semibold flex items-center gap-2"><input type="checkbox" checked={english} onChange={(e) => setEnglish(e.target.checked)} /> Also show English-date birthdays</label>
      </div>
    </div>
  );
};

export default CalendarApp;
