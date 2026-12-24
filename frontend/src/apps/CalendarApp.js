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

  const card = `rounded-2xl border ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`;
  const btn = `px-4 py-2 rounded-lg border font-bold ${isDarkMode ? 'border-slate-600' : 'border-slate-300'}`;
  const tone = { festival: 'bg-orange-100 text-orange-900', birthday: 'bg-pink-100 text-pink-900', tithi: 'bg-purple-100 text-purple-900', reminder: 'bg-blue-100 text-blue-900' };
  const blanks = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();
  const selected = days.find((d) => d.date === picked);
  const marked = days.filter((d) => d.marks.length);

  return (
    <div className="flex gap-3 flex-1 min-h-0" data-testid="calendar-app">
      <div className={`${card} p-3 flex-1 min-w-0`}>
        <div className="flex items-center gap-2 mb-3 flex-wrap">
          <button className={btn} onClick={() => move(-1)} title="Previous month" data-testid="cal-prev"><ChevronLeft className="w-5 h-5" /></button>
          <select className={btn} value={month} onChange={(e) => setMonth(Number(e.target.value))} data-testid="cal-month">
            {NAMES.map((n, i) => <option key={n} value={i} className="text-black">{n}</option>)}
          </select>
          <select className={btn} value={year} onChange={(e) => setYear(Number(e.target.value))} data-testid="cal-year">
            {Array.from({ length: LAST - FIRST + 1 }, (_, i) => FIRST + i).map((y) => <option key={y} value={y} className="text-black">{y}</option>)}
          </select>
          <button className={btn} onClick={() => move(1)} title="Next month" data-testid="cal-next"><ChevronRight className="w-5 h-5" /></button>
          <button className={btn} onClick={() => { setYear(Number(today.slice(0, 4))); setMonth(Number(today.slice(5, 7)) - 1); setPicked(today); }}>Today</button>
          <label className="ml-auto text-sm font-semibold flex items-center gap-2"><input type="checkbox" checked={english} onChange={(e) => setEnglish(e.target.checked)} /> Also show English-date birthdays</label>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="text-center font-bold text-sm py-1">{d}</div>)}
          {Array.from({ length: blanks }, (_, i) => <div key={`b${i}`} />)}
          {days.map((d) => (
            <button key={d.date} onClick={() => setPicked(d.date)} data-testid={`cal-day-${d.date}`}
              className={`min-h-[92px] p-1 rounded-lg border text-left flex flex-col gap-0.5 overflow-hidden ${d.date === picked ? 'border-indigo-600 border-2' : isDarkMode ? 'border-slate-700' : 'border-slate-200'} ${d.date === today ? 'ring-2 ring-rose-500' : ''}`}>
              <span className="text-lg font-bold leading-none">{Number(d.date.slice(8))}</span>
              <span className="text-[13px] leading-tight opacity-80">{d.label}</span>
              {d.marks.slice(0, 2).map((m, i) => <span key={i} className={`text-[13px] leading-tight rounded px-1 truncate w-full ${tone[m.type]}`}>{m.text}</span>)}
              {d.marks.length > 2 && <span className="text-[13px] font-bold">+{d.marks.length - 2} more</span>}
            </button>
          ))}
        </div>
      </div>
      <div className={`${card} p-4 w-80 shrink-0 overflow-auto`}>
        {selected && (
          <div className="mb-4" data-testid="cal-selected">
            <div className="text-lg font-bold">{selected.date.split('-').reverse().join('-')}</div>
            <div className="text-sm">{selected.label}</div>
            {selected.marks.map((m, i) => <div key={i} className={`mt-1 rounded px-2 py-1 text-sm ${tone[m.type]}`}>{m.text}</div>)}
          </div>
        )}
        <div className="font-bold mb-1">Important dates in {NAMES[month]}</div>
        <div data-testid="cal-list">
          {marked.map((d) => (
            <button key={d.date} onClick={() => setPicked(d.date)} className="w-full text-left flex gap-3 py-1.5 border-b border-slate-300/50 text-sm">
              <b className="w-6">{Number(d.date.slice(8))}</b>
              <span>{d.marks.map((m) => m.text).join(', ')}</span>
            </button>
          ))}
          {!marked.length && <div className="text-sm opacity-70">Nothing marked this month.</div>}
        </div>
      </div>
    </div>
  );
};

export default CalendarApp;
