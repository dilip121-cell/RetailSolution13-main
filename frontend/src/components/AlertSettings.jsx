// Settings → Alerts.
import React from 'react';
import { alertSettings } from '../utils/alerts';

const SNOOZE = [5, 15, 30, 60, 120, 240, 480];
const KINDS = [
  ['birthday', 'Customer birthdays', [['days', 'Days before']]],
  ['payment', 'Supplier payment due', [['days', 'Days before due date'], ['credit', 'Credit period (days after bill date)']]],
  ['reminder', 'Reminders (from the Reminders app)', []],
];

const AlertSettings = ({ draft, onChange, isDarkMode }) => {
  const value = alertSettings(draft.alerts);
  const set = (kind, key, v) => onChange({ ...value, [kind]: { ...value[kind], [key]: v } });
  const card = `rounded-2xl border p-4 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`;
  const input = 'block w-40 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900';

  return (
    <div className="space-y-3" data-testid="alert-settings">
      {KINDS.map(([kind, title, fields]) => (
        <div key={kind} className={`${card} flex flex-wrap items-end gap-5`}>
          <label className="flex items-center gap-2 font-bold text-lg w-80"><input type="checkbox" checked={value[kind].on} onChange={(e) => set(kind, 'on', e.target.checked)} /> {title}</label>
          {fields.map(([key, label]) => (
            <label key={key} className="text-sm font-semibold">{label}
              <input type="number" min="0" max="365" className={input} value={value[kind][key]} onChange={(e) => set(kind, key, Number(e.target.value))} data-testid={`alert-${kind}-${key}`} />
            </label>
          ))}
          <label className="text-sm font-semibold">Snooze time
            <select className={input} value={value[kind].snooze} onChange={(e) => set(kind, 'snooze', Number(e.target.value))} data-testid={`alert-${kind}-snooze`}>
              {SNOOZE.map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} hour(s)`}</option>)}
            </select>
          </label>
        </div>
      ))}
      <label className={`${card} flex items-center gap-2 font-semibold`}><input type="checkbox" checked={value.sound} onChange={(e) => onChange({ ...value, sound: e.target.checked })} /> Play an alarm tone with alerts</label>
    </div>
  );
};

export default AlertSettings;
