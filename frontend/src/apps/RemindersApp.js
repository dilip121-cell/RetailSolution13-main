import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Plus, Trash2, Check, Edit2, Bell, AlertTriangle, Calendar, RotateCcw, FileText, Shield, Building2, Briefcase, X } from 'lucide-react';

const BACKEND_URL =
  (typeof window !== 'undefined' && window.APP_CONFIG && window.APP_CONFIG.backendUrl) ||
  process.env.REACT_APP_BACKEND_URL;
const API = `${BACKEND_URL}/api`;

// ---- Static config ---------------------------------------------------
// Predefined categories — shopkeepers usually want a fixed set so
// reports group cleanly. Adding "Custom" is easy if the user asks.
const CATEGORIES = [
  { id: 'GST',         label: 'GST Filing',       icon: FileText,   color: 'from-emerald-500 to-teal-600',  ring: 'ring-emerald-400' },
  { id: 'Income Tax',  label: 'Income Tax',       icon: Briefcase,  color: 'from-blue-500 to-indigo-600',   ring: 'ring-blue-400' },
  { id: 'Insurance',   label: 'Insurance',        icon: Shield,     color: 'from-amber-500 to-orange-600',  ring: 'ring-amber-400' },
  { id: 'Licence',     label: 'Licence Renewal',  icon: Building2,  color: 'from-violet-500 to-purple-600', ring: 'ring-violet-400' },
  { id: 'Other',       label: 'Other',            icon: Bell,       color: 'from-slate-500 to-slate-700',   ring: 'ring-slate-400' },
];

const RECURRENCES = [
  { id: 'none',      label: 'One-time' },
  { id: 'monthly',   label: 'Monthly' },
  { id: 'quarterly', label: 'Quarterly' },
  { id: 'yearly',    label: 'Yearly' },
];

// ---- Helpers --------------------------------------------------------
const todayISO = () => new Date().toISOString().slice(0, 10);
const fmtDate = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const daysUntil = (iso) => {
  if (!iso) return null;
  const due = new Date(iso + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((due - today) / (1000 * 60 * 60 * 24));
};

const statusOf = (rem) => {
  if (rem.is_done) return { id: 'done', label: 'Done', cls: 'bg-slate-200 text-slate-700 border-slate-300', priority: 4 };
  const d = daysUntil(rem.due_date);
  if (d === null)         return { id: 'unknown',  label: 'No Date', cls: 'bg-slate-100 text-slate-600 border-slate-200', priority: 3 };
  if (d < 0)              return { id: 'overdue',  label: `Overdue · ${Math.abs(d)}d`, cls: 'bg-rose-100 text-rose-800 border-rose-300', priority: 0 };
  if (d === 0)            return { id: 'due',      label: 'Due Today', cls: 'bg-orange-100 text-orange-800 border-orange-300', priority: 1 };
  if (d <= (rem.lead_time_days || 7))
                          return { id: 'upcoming', label: `In ${d}d`, cls: 'bg-amber-100 text-amber-800 border-amber-300', priority: 2 };
  return { id: 'later', label: `In ${d}d`, cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', priority: 3 };
};

// ---- Component -------------------------------------------------------
const RemindersApp = ({ isDarkMode }) => {
  const [reminders, setReminders] = useState([]);
  const [loading, setLoading]     = useState(true);
  const [filterCat, setFilterCat] = useState('all');
  const [showDone, setShowDone]   = useState(false);
  const [editing, setEditing]     = useState(null); // null | reminder | 'new'

  const load = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/reminders`);
      setReminders(res.data || []);
    } catch (e) {
      toast.error('Failed to load reminders');
    }
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  // Filter + sort: overdue → due-today → upcoming → later → done.
  const visible = useMemo(() => {
    let list = reminders;
    if (filterCat !== 'all') list = list.filter((r) => r.category === filterCat);
    if (!showDone) list = list.filter((r) => !r.is_done);
    return [...list].sort((a, b) => {
      const sa = statusOf(a), sb = statusOf(b);
      if (sa.priority !== sb.priority) return sa.priority - sb.priority;
      return (a.due_date || '').localeCompare(b.due_date || '');
    });
  }, [reminders, filterCat, showDone]);

  const counts = useMemo(() => {
    const c = { overdue: 0, due: 0, upcoming: 0, total: reminders.length, done: 0 };
    reminders.forEach((r) => {
      if (r.is_done) { c.done++; return; }
      const s = statusOf(r).id;
      if (s === 'overdue')  c.overdue++;
      if (s === 'due')      c.due++;
      if (s === 'upcoming') c.upcoming++;
    });
    return c;
  }, [reminders]);

  const completeRem = async (rem) => {
    try {
      await axios.post(`${API}/reminders/${rem.id}/complete`);
      toast.success(rem.recurrence === 'none' ? 'Marked done' : 'Rolled to next cycle');
      load();
    } catch { toast.error('Could not update'); }
  };
  const deleteRem = async (rem) => {
    if (!window.confirm(`Delete reminder "${rem.title}"?`)) return;
    try { await axios.delete(`${API}/reminders/${rem.id}`); toast.success('Deleted'); load(); }
    catch { toast.error('Delete failed'); }
  };

  // ---- Theme tokens ------------------------------------------------
  const cardCls   = isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-300';
  const subCard   = isDarkMode ? 'bg-slate-900 border-slate-700' : 'bg-slate-50 border-slate-200';
  const textMain  = isDarkMode ? 'text-white' : 'text-slate-900';
  const textSub   = isDarkMode ? 'text-slate-300' : 'text-slate-600';

  return (
    <div className={`min-h-[80vh] ${textMain}`} data-testid="reminders-app">
      {/* Summary tiles */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <SummaryTile color="rose" label="Overdue" value={counts.overdue} icon={AlertTriangle} subCard={subCard} testid="rem-tile-overdue" />
        <SummaryTile color="orange" label="Due Today" value={counts.due} icon={Bell} subCard={subCard} testid="rem-tile-due" />
        <SummaryTile color="amber" label="Upcoming" value={counts.upcoming} icon={Calendar} subCard={subCard} testid="rem-tile-upcoming" />
        <SummaryTile color="emerald" label="All Reminders" value={counts.total} icon={FileText} subCard={subCard} sub={`${counts.done} done`} testid="rem-tile-total" />
      </div>

      {/* Filter strip */}
      <div className={`rounded-xl border ${cardCls} p-3 mb-4 flex flex-wrap items-center gap-2`}>
        <button
          onClick={() => setFilterCat('all')}
          data-testid="rem-filter-all"
          className={`px-3 py-1.5 rounded-md text-sm font-semibold border ${filterCat === 'all' ? 'bg-gradient-to-br from-blue-600 to-indigo-700 text-white border-transparent shadow' : `${textSub} ${isDarkMode ? 'border-slate-600 hover:bg-slate-700' : 'border-slate-300 hover:bg-slate-100'}`}`}
        >
          All
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.id}
            onClick={() => setFilterCat(c.id)}
            data-testid={`rem-filter-${c.id}`}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-semibold border transition-all ${filterCat === c.id ? `bg-gradient-to-br ${c.color} text-white border-transparent shadow` : `${textSub} ${isDarkMode ? 'border-slate-600 hover:bg-slate-700' : 'border-slate-300 hover:bg-slate-100'}`}`}
          >
            <c.icon className="w-4 h-4" /> {c.label}
          </button>
        ))}
        <label className={`ml-auto flex items-center gap-1.5 text-sm font-medium ${textSub} cursor-pointer`}>
          <input
            type="checkbox"
            checked={showDone}
            onChange={(e) => setShowDone(e.target.checked)}
            data-testid="rem-toggle-done"
            className="w-4 h-4 accent-emerald-600"
          />
          Show completed
        </label>
        <button
          onClick={() => setEditing('new')}
          data-testid="rem-add-btn"
          className="px-3 py-1.5 rounded-md bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white text-sm font-semibold flex items-center gap-1.5 shadow"
        >
          <Plus className="w-4 h-4" /> Add Reminder
        </button>
      </div>

      {/* List */}
      {loading && <div className={`${textSub} text-center py-8`}>Loading…</div>}
      {!loading && visible.length === 0 && (
        <div className={`rounded-xl border ${cardCls} p-10 text-center ${textSub}`} data-testid="rem-empty">
          <Bell className="w-10 h-10 mx-auto mb-2 opacity-40" />
          <div className="text-sm">
            {reminders.length === 0
              ? 'No reminders yet — click “Add Reminder” to track your first GST / IT / insurance deadline.'
              : 'No reminders match the current filter.'}
          </div>
        </div>
      )}
      <div className="space-y-2">
        {visible.map((r) => {
          const cat = CATEGORIES.find((c) => c.id === r.category) || CATEGORIES[4];
          const status = statusOf(r);
          const CatIcon = cat.icon;
          return (
            <div
              key={r.id}
              data-testid={`rem-row-${r.id}`}
              className={`rounded-xl border ${cardCls} p-3 flex items-start gap-3 transition-all hover:shadow-md ${r.is_done ? 'opacity-60' : ''}`}
            >
              <div className={`p-2.5 rounded-lg bg-gradient-to-br ${cat.color} text-white flex-shrink-0`}>
                <CatIcon className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className={`text-base font-bold ${r.is_done ? 'line-through' : ''}`} data-testid={`rem-title-${r.id}`}>{r.title}</div>
                  <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded font-bold border ${status.cls}`} data-testid={`rem-status-${r.id}`}>{status.label}</span>
                  {r.recurrence !== 'none' && (
                    <span className={`text-[10px] uppercase tracking-wider px-2 py-0.5 rounded border ${isDarkMode ? 'bg-slate-700 text-slate-300 border-slate-600' : 'bg-slate-100 text-slate-700 border-slate-300'} flex items-center gap-1`}>
                      <RotateCcw className="w-3 h-3" /> {r.recurrence}
                    </span>
                  )}
                </div>
                <div className={`text-sm mt-0.5 ${textSub}`}>
                  <Calendar className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                  Due <b>{fmtDate(r.due_date)}</b>
                  {r.lead_time_days > 0 && <span className="ml-2 opacity-80">· alert {r.lead_time_days}d before</span>}
                </div>
                {r.notes && <div className={`text-xs mt-1 ${textSub} italic`}>{r.notes}</div>}
              </div>
              <div className="flex flex-col gap-1 flex-shrink-0">
                {!r.is_done && (
                  <button
                    onClick={() => completeRem(r)}
                    title={r.recurrence === 'none' ? 'Mark done' : 'Mark this cycle done & roll to next'}
                    data-testid={`rem-complete-${r.id}`}
                    className="p-2 rounded-md bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                )}
                <button
                  onClick={() => setEditing(r)}
                  data-testid={`rem-edit-${r.id}`}
                  className={`p-2 rounded-md ${isDarkMode ? 'bg-slate-700 hover:bg-slate-600' : 'bg-slate-100 hover:bg-slate-200'}`}
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => deleteRem(r)}
                  data-testid={`rem-delete-${r.id}`}
                  className="p-2 rounded-md bg-rose-500/15 text-rose-600 hover:bg-rose-500/25"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {editing && (
        <ReminderEditor
          initial={editing === 'new' ? null : editing}
          isDarkMode={isDarkMode}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
    </div>
  );
};

const SummaryTile = ({ color, label, value, icon: Icon, sub, subCard, testid }) => {
  const tones = {
    rose:    'text-rose-500',
    orange:  'text-orange-500',
    amber:   'text-amber-500',
    emerald: 'text-emerald-500',
  };
  return (
    <div className={`rounded-xl border ${subCard} p-3 flex items-center gap-3`} data-testid={testid}>
      <div className={`p-2 rounded-lg bg-current/10 ${tones[color]}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <div className="text-[10px] uppercase tracking-wider opacity-70">{label}</div>
        <div className={`text-2xl font-extrabold ${tones[color]}`}>{value}</div>
        {sub && <div className="text-[10px] opacity-70 mt-0.5">{sub}</div>}
      </div>
    </div>
  );
};

const ReminderEditor = ({ initial, isDarkMode, onClose, onSaved }) => {
  const [form, setForm] = useState(initial || {
    title: '', category: 'GST', due_date: todayISO(), lead_time_days: 7,
    recurrence: 'none', notes: '', is_done: false,
  });
  const [busy, setBusy] = useState(false);

  const cardCls   = isDarkMode ? 'bg-slate-800 border-slate-600' : 'bg-white border-slate-300';
  const inputCls  = isDarkMode
    ? 'bg-slate-900 text-slate-100 border-slate-500 focus:border-blue-400'
    : 'bg-white text-slate-900 border-slate-400 focus:border-blue-500';
  const labelCls  = isDarkMode ? 'text-slate-300' : 'text-slate-700';

  const save = async () => {
    if (!form.title.trim()) { toast.error('Title is required'); return; }
    if (!form.due_date)     { toast.error('Due date is required'); return; }
    setBusy(true);
    try {
      if (initial?.id) {
        await axios.put(`${API}/reminders/${initial.id}`, { ...form });
        toast.success('Updated');
      } else {
        await axios.post(`${API}/reminders`, { ...form });
        toast.success('Reminder added');
      }
      onSaved();
    } catch (e) {
      toast.error('Save failed: ' + (e?.message || ''));
    }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" data-testid="rem-editor">
      <div className={`relative w-full max-w-lg rounded-2xl border ${cardCls} shadow-2xl`}>
        <div className={`flex items-center justify-between p-4 border-b ${isDarkMode ? 'border-slate-700' : 'border-slate-200'}`}>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-md bg-gradient-to-br from-blue-600 to-indigo-700 text-white">
              <Bell className="w-4 h-4" />
            </div>
            <h2 className="text-base font-bold">{initial?.id ? 'Edit Reminder' : 'New Reminder'}</h2>
          </div>
          <button onClick={onClose} className={`p-2 rounded-lg ${isDarkMode ? 'hover:bg-slate-700' : 'hover:bg-slate-100'}`} data-testid="rem-editor-close">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div>
            <label className={`text-[11px] uppercase tracking-wider font-semibold ${labelCls}`}>Title</label>
            <input
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., CMP-08 Filing for Q1"
              data-testid="rem-input-title"
              className={`mt-1 w-full px-3 py-2 rounded-md border text-sm ${inputCls} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={`text-[11px] uppercase tracking-wider font-semibold ${labelCls}`}>Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                data-testid="rem-input-category"
                className={`mt-1 w-full px-3 py-2 rounded-md border text-sm ${inputCls} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
              >
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </div>
            <div>
              <label className={`text-[11px] uppercase tracking-wider font-semibold ${labelCls}`}>Recurrence</label>
              <select
                value={form.recurrence}
                onChange={(e) => setForm({ ...form, recurrence: e.target.value })}
                data-testid="rem-input-recurrence"
                className={`mt-1 w-full px-3 py-2 rounded-md border text-sm ${inputCls} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
              >
                {RECURRENCES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={`text-[11px] uppercase tracking-wider font-semibold ${labelCls}`}>Due Date</label>
              <input
                type="date"
                value={form.due_date}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                data-testid="rem-input-date"
                className={`mt-1 w-full px-3 py-2 rounded-md border text-sm ${inputCls} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
              />
            </div>
            <div>
              <label className={`text-[11px] uppercase tracking-wider font-semibold ${labelCls}`}>Alert Lead (days)</label>
              <input
                type="number" min="0" max="365"
                value={form.lead_time_days}
                onChange={(e) => setForm({ ...form, lead_time_days: parseInt(e.target.value) || 0 })}
                data-testid="rem-input-lead"
                className={`mt-1 w-full px-3 py-2 rounded-md border text-sm ${inputCls} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
              />
            </div>
          </div>

          <div>
            <label className={`text-[11px] uppercase tracking-wider font-semibold ${labelCls}`}>Notes (optional)</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Login details, amount, supporting docs path…"
              data-testid="rem-input-notes"
              className={`mt-1 w-full px-3 py-2 rounded-md border text-sm ${inputCls} focus:outline-none focus:ring-2 focus:ring-blue-500/40`}
            />
          </div>
        </div>

        <div className={`p-4 border-t ${isDarkMode ? 'border-slate-700' : 'border-slate-200'} flex justify-end gap-2`}>
          <button
            onClick={onClose}
            data-testid="rem-editor-cancel"
            className={`px-4 py-2 rounded-md text-sm font-semibold ${isDarkMode ? 'bg-slate-700 hover:bg-slate-600 text-slate-200' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'}`}
          >
            Cancel
          </button>
          <button
            onClick={save}
            disabled={busy}
            data-testid="rem-editor-save"
            className="px-4 py-2 rounded-md bg-gradient-to-br from-blue-600 to-indigo-700 hover:from-blue-500 hover:to-indigo-600 text-white text-sm font-semibold shadow disabled:opacity-50"
          >
            {busy ? 'Saving…' : (initial?.id ? 'Save Changes' : 'Add Reminder')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default RemindersApp;
