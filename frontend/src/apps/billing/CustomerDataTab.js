import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import {
  UserPlus, Cake, Upload, FileDown, Eye, RefreshCw, Edit3, Trash2, Search,
  MessageCircle, Settings, Plus, ShoppingBag, Download, Send, Users, Award,
} from 'lucide-react';
import { API } from '../../App';
import { cardBg, inputBg, textMain, textSub, fmt, Stat, Field, Modal } from './shared';
import WASettingsModal from '../../components/WASettingsModal';
import CustomerBillsModal from './CustomerBillsModal';
import CustomerForm from './CustomerForm';
import CustomerGroupsModal from '../../components/CustomerGroupsModal';
import WhatsAppQuickSendModal from '../../components/WhatsAppQuickSendModal';

const CustomerDataTab = ({ isDarkMode, initialAction }) => {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [showBdayOnly, setShowBdayOnly] = useState(false);
  const [editing, setEditing] = useState(null); // customer object or 'new'
  const [viewingBills, setViewingBills] = useState(null); // customer whose bills to show
  const [showSettings, setShowSettings] = useState(false);
  const [selected, setSelected] = useState(new Set()); // customer ids
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [groupsPreselect, setGroupsPreselect] = useState([]); // phones
  // Recipients for the quick WhatsApp modal (single customer or bulk list)
  const [waRecipients, setWaRecipients] = useState(null);
  const fileRef = useRef(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/customers`);
      setList(res.data || []);
    } catch { toast.error('Failed to load customers'); }
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  // Deep-link from Global Search (Ctrl+K jumping to a customer): pre-fill
  // the search box with the phone (or name) and, once the list arrives,
  // open the customer's edit sheet.
  useEffect(() => {
    if (!initialAction?.phone && !initialAction?.id) return;
    if (initialAction.phone) setSearch(initialAction.phone);
  }, [initialAction]);

  useEffect(() => {
    if (!initialAction || list.length === 0) return;
    const target = list.find((c) => c.id === initialAction.id) ||
                   (initialAction.phone && list.find((c) => (c.phone || '') === initialAction.phone));
    if (target) setEditing(target);
  }, [initialAction, list]);

  const today = new Date();
  const todayMMDD = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const isBirthdayToday = (bd) => {
    if (!bd) return false;
    // accept YYYY-MM-DD or DD-MM-YYYY etc.
    const m = String(bd).match(/(\d{2})[-/](\d{2})/g);
    if (!m) return false;
    // Try YYYY-MM-DD
    const parts = String(bd).split(/[-/]/);
    if (parts.length === 3) {
      // YYYY-MM-DD
      if (parts[0].length === 4) return `${parts[1]}-${parts[2]}` === todayMMDD;
      // DD-MM-YYYY
      if (parts[2].length === 4) return `${parts[1]}-${parts[0]}` === todayMMDD;
    }
    return false;
  };

  const filtered = useMemo(() => {
    let arr = list;
    if (showBdayOnly) arr = arr.filter(c => isBirthdayToday(c.birthdate));
    const q = search.trim().toLowerCase();
    if (q) {
      arr = arr.filter(c =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.code || '').toLowerCase().includes(q) ||
        (c.size || '').toLowerCase().includes(q)
      );
    }
    return arr;
  }, [list, search, showBdayOnly]);

  const bdayCount = list.filter(c => isBirthdayToday(c.birthdate)).length;

  const onDelete = async (c) => {
    if (!window.confirm(`Delete customer ${c.name || c.phone}?`)) return;
    try {
      await axios.delete(`${API}/customers/${c.id}`);
      toast.success('Deleted');
      load();
    } catch { toast.error('Delete failed'); }
  };

  const exportVCF = () => {
    const vcf = filtered.map(c => {
      const lines = [
        'BEGIN:VCARD', 'VERSION:3.0',
        `FN:${c.name || ''}`,
        `TEL;TYPE=CELL:${c.phone || ''}`,
        c.birthdate ? `BDAY:${c.birthdate}` : '',
        c.size ? `NOTE:Size ${c.size}${c.requirements ? '; ' + c.requirements : ''}` : (c.requirements ? `NOTE:${c.requirements}` : ''),
        'END:VCARD'
      ].filter(Boolean).join('\n');
      return lines;
    }).join('\n\n');
    const blob = new Blob([vcf], { type: 'text/vcard' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `customers_${Date.now()}.vcf`; a.click();
    URL.revokeObjectURL(url);
  };

  const exportCSV = () => {
    const header = ['Code', 'Name', 'Phone', 'Birthdate', 'Size', 'Requirements'];
    const rows = filtered.map(c => [c.code || '', c.name || '', c.phone || '', c.birthdate || '', c.size || '', (c.requirements || '').replace(/\n/g, ' ')]);
    const csv = [header, ...rows].map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `customers_${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  // Parses a multi-card .vcf payload into an array of customer objects.
  const parseVCF = (text) => {
    const cards = text.split(/END:VCARD/i).map(s => s.replace(/^.*?BEGIN:VCARD/is, '')).filter(s => s.trim());
    const out = [];
    for (const card of cards) {
      // Unfold RFC-2425 line continuations (lines starting with space/tab)
      const unfolded = card.replace(/\r?\n[ \t]/g, '');
      const lines = unfolded.split(/\r?\n/);
      const obj = { name: '', phone: '', birthdate: '', requirements: '' };
      const noteParts = [];
      for (const raw of lines) {
        const line = raw.trim();
        if (!line) continue;
        const colon = line.indexOf(':');
        if (colon < 0) continue;
        const head = line.slice(0, colon).toUpperCase();
        const value = line.slice(colon + 1).trim();
        if (head === 'FN' || head.startsWith('FN;')) {
          if (!obj.name) obj.name = value;
        } else if (head === 'N' || head.startsWith('N;')) {
          if (!obj.name) {
            // N:Last;First;Middle;Prefix;Suffix
            const parts = value.split(';');
            obj.name = [parts[1], parts[2], parts[0]].filter(Boolean).join(' ').trim();
          }
        } else if (head === 'TEL' || head.startsWith('TEL;') || head.startsWith('TEL:')) {
          if (!obj.phone) {
            obj.phone = value.replace(/[^\d+]/g, '');
          }
        } else if (head === 'BDAY' || head.startsWith('BDAY;')) {
          // Normalise to YYYY-MM-DD if it looks like YYYYMMDD
          const v = value.replace(/^--/, '');
          if (/^\d{8}$/.test(v)) obj.birthdate = `${v.slice(0,4)}-${v.slice(4,6)}-${v.slice(6,8)}`;
          else obj.birthdate = v;
        } else if (head === 'NOTE' || head.startsWith('NOTE;')) {
          noteParts.push(value);
        }
      }
      if (noteParts.length) obj.requirements = noteParts.join(' • ');
      if (obj.phone) out.push(obj);
    }
    return out;
  };

  const importFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const name = (file.name || '').toLowerCase();
    try {
      const text = await file.text();
      let rows = [];
      if (name.endsWith('.vcf') || /BEGIN:VCARD/i.test(text)) {
        rows = parseVCF(text);
        if (!rows.length) { toast.error('No valid VCARDs found'); e.target.value = ''; return; }
      } else if (name.endsWith('.json') || text.trim().startsWith('[') || text.trim().startsWith('{')) {
        const data = JSON.parse(text);
        rows = Array.isArray(data) ? data : (Array.isArray(data?.customers) ? data.customers : []);
        if (!rows.length) { toast.error('Expected JSON array of customers'); e.target.value = ''; return; }
      } else {
        toast.error('Unsupported file. Use .json or .vcf');
        e.target.value = '';
        return;
      }
      let ok = 0;
      for (const row of rows) {
        if (!row.phone) continue;
        try { await axios.post(`${API}/customers`, row); ok++; } catch { /* skip invalid row */ }
      }
      toast.success(`Imported ${ok} customer${ok === 1 ? '' : 's'}`);
      load();
    } catch { toast.error('Invalid file'); }
    e.target.value = '';
  };

  return (
    <div className={`p-5 rounded-xl border ${cardBg(isDarkMode)}`}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <h3 className={`text-lg font-semibold ${textMain(isDarkMode)} flex items-center gap-2`}>
          <UserPlus className="w-5 h-5" /> Customer Records
          <span className={`text-xs ${textSub(isDarkMode)}`}>({list.length} total)</span>
        </h3>
        <div className="flex items-center gap-2 flex-wrap">
          <input
            placeholder="Search name / phone / code / size"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="customers-search"
            className={`px-3 py-2 rounded-lg border ${inputBg(isDarkMode)} focus:outline-none focus:ring-2 focus:ring-pink-500 w-72`}
          />
          <button
            onClick={() => setShowBdayOnly(v => !v)}
            data-testid="customers-bday-toggle"
            className={`px-3 py-2 rounded-lg text-sm flex items-center gap-2 border ${showBdayOnly ? 'bg-amber-500 text-white border-transparent' : `${inputBg(isDarkMode)}`}`}
            title="Show only today's birthdays"
          >
            <Cake className="w-4 h-4" /> Birthdays {bdayCount > 0 && <span className="ml-1 px-1.5 py-0.5 bg-rose-500 text-white text-[10px] rounded-full">{bdayCount}</span>}
          </button>
          <button onClick={() => setEditing({})} data-testid="customers-add-btn" className="px-3 py-2 rounded-lg bg-pink-500 text-white hover:bg-pink-600 flex items-center gap-1">
            <Plus className="w-4 h-4" /> Add
          </button>
          <button
            onClick={async () => {
              try {
                const res = await axios.post(`${API}/loyalty/recompute`);
                toast.success(`Loyalty rebuilt — ${res.data?.updated ?? 0} customer(s) updated`);
                load();
              } catch { toast.error('Recompute failed'); }
            }}
            data-testid="customers-recompute-loyalty-btn"
            className="px-3 py-2 rounded-lg bg-amber-500 text-white hover:bg-amber-600 flex items-center gap-1"
            title="Recalculate every customer's loyalty-point balance from their full bill history (heals stale data after manual edits)."
          >
            <Award className="w-4 h-4" /> Rebuild Loyalty
          </button>
          <button onClick={exportVCF} className="px-3 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1" title="Export VCF">
            <FileDown className="w-4 h-4" /> VCF
          </button>
          <button onClick={exportCSV} className="px-3 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 flex items-center gap-1" title="Export CSV">
            <Download className="w-4 h-4" /> CSV
          </button>
          <button onClick={() => fileRef.current?.click()} data-testid="customers-import-btn" className="px-3 py-2 rounded-lg bg-slate-600 text-white hover:bg-slate-700 flex items-center gap-1" title="Import JSON or VCF">
            <Upload className="w-4 h-4" /> JSON / VCF
          </button>
          <input ref={fileRef} type="file" accept=".json,.vcf,application/json,text/vcard,text/x-vcard" onChange={importFile} className="hidden" data-testid="customers-import-input" />
          <button onClick={() => setShowSettings(true)} data-testid="wa-settings-open" className="px-3 py-2 rounded-lg bg-violet-600 text-white hover:bg-violet-700 flex items-center gap-1" title="WhatsApp Message Settings">
            <Settings className="w-4 h-4" /> WhatsApp
          </button>
          <button onClick={() => { setGroupsPreselect([]); setGroupsOpen(true); }} data-testid="customers-groups-btn" className="px-3 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 flex items-center gap-1" title="Manage Customer Groups">
            <Users className="w-4 h-4" /> Groups
          </button>
        </div>
      </div>

      {/* Bulk-action toolbar — only visible when something is ticked */}
      {selected.size > 0 && (
        <div className={`mb-3 flex items-center justify-between flex-wrap gap-2 px-3 py-2 rounded-lg ${isDarkMode ? 'bg-slate-700/40' : 'bg-pink-50'}`} data-testid="customers-bulk-bar">
          <div className={`text-sm ${textMain(isDarkMode)} font-medium`}>
            {selected.size} customer{selected.size > 1 ? 's' : ''} selected
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                const picked = list.filter(c => selected.has(c.id));
                if (!picked.length) return;
                setWaRecipients(picked);
              }}
              data-testid="customers-bulk-send-btn"
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 text-sm flex items-center gap-1"
            >
              <Send className="w-4 h-4" /> Send WhatsApp to Selected
            </button>
            <button
              onClick={() => {
                const phones = list.filter(c => selected.has(c.id)).map(c => c.phone).filter(Boolean);
                setGroupsPreselect(phones);
                setGroupsOpen(true);
              }}
              data-testid="customers-bulk-group-btn"
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 text-sm flex items-center gap-1"
            >
              <Users className="w-4 h-4" /> Save as Group
            </button>
            <button onClick={() => setSelected(new Set())} className={`px-3 py-1.5 rounded-lg text-sm ${inputBg(isDarkMode)}`}>Clear</button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-lg">
        <table className="w-full text-sm">
          <thead>
            <tr className={`${isDarkMode ? 'bg-slate-700/50 text-slate-300' : 'bg-gray-100 text-gray-700'}`}>
              <th className="px-2 py-2 text-center w-8">
                <input
                  type="checkbox"
                  data-testid="customers-select-all"
                  checked={filtered.length > 0 && filtered.every(c => selected.has(c.id))}
                  onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) filtered.forEach(c => next.add(c.id));
                    else filtered.forEach(c => next.delete(c.id));
                    setSelected(next);
                  }}
                />
              </th>
              <th className="px-3 py-2 text-left">Code</th>
              <th className="px-3 py-2 text-left">Name</th>
              <th className="px-3 py-2 text-left">Phone</th>
              <th className="px-3 py-2 text-left">Birthdate</th>
              <th className="px-3 py-2 text-left">Size</th>
              <th className="px-3 py-2 text-right">Loyalty Pts</th>
              <th className="px-3 py-2 text-left">Requirements</th>
              <th className="px-3 py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className={`text-center py-6 ${textSub(isDarkMode)}`}>Loading…</td></tr>
            ) : filtered.length === 0 ? (
              <tr><td colSpan={9} className={`text-center py-6 ${textSub(isDarkMode)}`}>No records.</td></tr>
            ) : filtered.map(c => {
              const isBday = isBirthdayToday(c.birthdate);
              const checked = selected.has(c.id);
              return (
                <tr key={c.id} className={`border-t ${isDarkMode ? 'border-slate-700' : 'border-gray-200'} ${textMain(isDarkMode)} ${isBday ? (isDarkMode ? 'bg-amber-500/10' : 'bg-amber-50') : ''} ${checked ? (isDarkMode ? '!bg-pink-500/10' : '!bg-pink-50') : ''}`} data-testid={`customer-row-${c.id}`}>
                  <td className="px-2 py-2 text-center">
                    <input
                      type="checkbox"
                      data-testid={`customer-select-${c.id}`}
                      checked={checked}
                      onChange={(e) => {
                        const next = new Set(selected);
                        if (e.target.checked) next.add(c.id); else next.delete(c.id);
                        setSelected(next);
                      }}
                    />
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{c.code || '-'}</td>
                  <td className="px-3 py-2">{c.name || '-'} {isBday && <Cake className="w-4 h-4 inline text-amber-500 ml-1" />}</td>
                  <td className="px-3 py-2 font-mono">{c.phone}</td>
                  <td className="px-3 py-2">{c.birthdate || '-'}</td>
                  <td className="px-3 py-2">{c.size || '-'}</td>
                  <td className="px-3 py-2 text-right">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${(Number(c.loyalty_points || 0) > 0) ? (isDarkMode ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-100 text-emerald-700') : (isDarkMode ? 'bg-slate-700/40 text-slate-400' : 'bg-gray-100 text-gray-500')}`}>
                      <Award className="w-3 h-3" />
                      {Math.round(Number(c.loyalty_points || 0))}
                    </span>
                  </td>
                  <td className={`px-3 py-2 max-w-xs truncate ${textSub(isDarkMode)}`} title={c.requirements || ''}>{c.requirements || '-'}</td>
                  <td className="px-3 py-2 text-right">
                    <div className="flex justify-end gap-2">
                      <button onClick={() => setWaRecipients([c])} data-testid={`customer-wa-btn-${c.id}`} className="text-emerald-500 hover:text-emerald-400" title="Send WhatsApp"><MessageCircle className="w-4 h-4" /></button>
                      <button onClick={() => setViewingBills(c)} data-testid={`customer-view-btn-${c.id}`} className="text-sky-500 hover:text-sky-400" title="View Bills"><Eye className="w-4 h-4" /></button>
                      <button onClick={() => setEditing(c)} className="text-blue-400 hover:text-blue-300" title="Modify"><Edit3 className="w-4 h-4" /></button>
                      <button onClick={() => onDelete(c)} className="text-rose-500 hover:text-rose-400" title="Delete"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editing && (
        <CustomerForm
          isDarkMode={isDarkMode}
          customer={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}

      {viewingBills && (
        <CustomerBillsModal
          isDarkMode={isDarkMode}
          customer={viewingBills}
          onClose={() => setViewingBills(null)}
        />
      )}

      <WASettingsModal
        open={showSettings}
        onClose={() => { setShowSettings(false); load(); }}
        isDarkMode={isDarkMode}
        onLoyaltyChanged={() => load()}
      />

      <CustomerGroupsModal
        open={groupsOpen}
        onClose={() => { setGroupsOpen(false); setGroupsPreselect([]); }}
        isDarkMode={isDarkMode}
        customers={list}
        preselectedPhones={groupsPreselect}
      />

      <WhatsAppQuickSendModal
        open={!!waRecipients}
        onClose={() => setWaRecipients(null)}
        recipients={waRecipients || []}
        isDarkMode={isDarkMode}
        title={
          (waRecipients?.length || 0) > 1
            ? `Send WhatsApp to ${waRecipients.length} customers`
            : 'Send WhatsApp'
        }
      />
    </div>
  );
};

export default CustomerDataTab;
