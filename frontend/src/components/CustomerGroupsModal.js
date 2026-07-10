import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { Users, Plus, Trash2, Send, Edit3, X, Check } from 'lucide-react';
import { API } from '../App';
import WhatsAppQuickSendModal from './WhatsAppQuickSendModal';

// Customer Groups modal — used from Customer Data tab. Lets the shopkeeper:
//   • Browse all saved customer lists ("VIP", "Regulars" etc.)
//   • Create a new group from a pre-selected set of phones
//   • Edit a group's name / member list
//   • Send a WhatsApp blast to every member of a group (one tab per phone)
const CustomerGroupsModal = ({ open, onClose, isDarkMode, customers = [], preselectedPhones = [] }) => {
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null); // group object | 'new' | null
  const [draftName, setDraftName] = useState('');
  const [draftMembers, setDraftMembers] = useState([]); // list of phone strings
  const [memberQuery, setMemberQuery] = useState('');
  // Recipients passed to the quick WhatsApp modal when "Send" is clicked on a group.
  const [waState, setWaState] = useState(null); // { recipients, groupName }

  const card = isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-gray-200 text-slate-900';
  const sub = isDarkMode ? 'text-slate-400' : 'text-slate-500';
  const input = isDarkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-gray-300 text-slate-900';

  const load = async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/customer-groups`);
      setGroups(res.data || []);
    } catch { toast.error('Failed to load groups'); }
    setLoading(false);
  };

  useEffect(() => { if (open) load(); }, [open]);

  // When the modal is opened with `preselectedPhones`, jump straight into
  // "create new group" mode so the shopkeeper can name & save the selection.
  useEffect(() => {
    if (open && preselectedPhones.length > 0) {
      setEditing('new');
      setDraftName('');
      setDraftMembers(preselectedPhones);
    }
  }, [open, preselectedPhones]);

  if (!open) return null;

  const startNew = () => {
    setEditing('new');
    setDraftName('');
    setDraftMembers(preselectedPhones || []);
  };

  const startEdit = (g) => {
    setEditing(g);
    setDraftName(g.name || '');
    setDraftMembers(g.phones || []);
  };

  const saveDraft = async () => {
    if (!draftName.trim()) { toast.error('Group name required'); return; }
    if (!draftMembers.length) { toast.error('Pick at least one customer'); return; }
    try {
      if (editing === 'new') {
        await axios.post(`${API}/customer-groups`, { name: draftName.trim(), phones: draftMembers });
        toast.success(`Group "${draftName}" created`);
      } else {
        await axios.put(`${API}/customer-groups/${editing.id}`, { ...editing, name: draftName.trim(), phones: draftMembers });
        toast.success('Group updated');
      }
      setEditing(null);
      load();
    } catch { toast.error('Save failed'); }
  };

  const removeGroup = async (g) => {
    if (!window.confirm(`Delete group "${g.name}"?`)) return;
    try {
      await axios.delete(`${API}/customer-groups/${g.id}`);
      toast.success('Deleted');
      load();
    } catch { toast.error('Delete failed'); }
  };

  const sendGroup = (g) => {
    const members = customers.filter(c => (g.phones || []).includes(c.phone));
    if (!members.length) { toast.error('No matching customers in this group'); return; }
    setWaState({ recipients: members, groupName: g.name });
  };

  // Member picker filter
  const visibleCustomers = (() => {
    const q = memberQuery.trim().toLowerCase();
    let arr = customers;
    if (q) arr = arr.filter(c =>
      (c.name || '').toLowerCase().includes(q)
      || (c.phone || '').includes(q)
      || (c.code || '').toLowerCase().includes(q)
    );
    return arr.slice(0, 200); // safety cap
  })();

  const toggleMember = (phone) => {
    setDraftMembers(prev => prev.includes(phone)
      ? prev.filter(p => p !== phone)
      : [...prev, phone]);
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" data-testid="customer-groups-modal">
      <div className={`w-full max-w-3xl max-h-[88vh] overflow-y-auto rounded-xl border ${card} shadow-2xl`}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-current/10">
          <h3 className="text-lg font-semibold flex items-center gap-2"><Users className="w-5 h-5" /> Customer Groups</h3>
          <button onClick={onClose} className="p-1 rounded hover:bg-current/10" data-testid="groups-close"><X className="w-5 h-5" /></button>
        </div>

        {!editing && (
          <div className="p-5 space-y-3">
            <div className="flex items-center justify-between">
              <p className={`text-sm ${sub}`}>Saved lists for quick WhatsApp blasts. Tabs open one per member — press Send in each.</p>
              <button onClick={startNew} data-testid="groups-new-btn" className="px-3 py-1.5 rounded-lg bg-pink-500 text-white hover:bg-pink-600 flex items-center gap-1 text-sm">
                <Plus className="w-4 h-4" /> New Group
              </button>
            </div>
            {loading ? <div className={`text-center py-6 ${sub}`}>Loading…</div>
              : groups.length === 0 ? <div className={`text-center py-10 ${sub}`}>No groups yet — create one from selected customers.</div>
              : (
                <div className="space-y-2">
                  {groups.map(g => (
                    <div key={g.id} className={`px-4 py-3 rounded-lg border flex items-center justify-between ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`} data-testid={`group-row-${g.id}`}>
                      <div>
                        <div className="font-semibold">{g.name}</div>
                        <div className={`text-xs ${sub}`}>{(g.phones || []).length} member(s)</div>
                      </div>
                      <div className="flex gap-2">
                        <button onClick={() => sendGroup(g)} className="px-2.5 py-1.5 rounded bg-emerald-600 text-white hover:bg-emerald-700 text-xs flex items-center gap-1" title="Send WhatsApp to all"><Send className="w-3.5 h-3.5" /> Send</button>
                        <button onClick={() => startEdit(g)} className="px-2.5 py-1.5 rounded bg-blue-500 text-white hover:bg-blue-600 text-xs flex items-center gap-1"><Edit3 className="w-3.5 h-3.5" /> Edit</button>
                        <button onClick={() => removeGroup(g)} className="px-2.5 py-1.5 rounded bg-rose-500 text-white hover:bg-rose-600 text-xs flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" /> Delete</button>
                      </div>
                    </div>
                  ))}
                </div>
              )
            }
          </div>
        )}

        {editing && (
          <div className="p-5 space-y-4">            <div>
              <label className={`text-xs font-medium ${sub}`}>Group Name</label>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="e.g. VIP Customers / Regulars"
                data-testid="group-name-input"
                className={`mt-1 w-full px-3 py-2 rounded-lg border text-sm ${input} focus:outline-none focus:ring-2 focus:ring-pink-500/40`}
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className={`text-xs font-medium ${sub}`}>Members ({draftMembers.length})</label>
                <input
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                  placeholder="Search name / phone"
                  className={`px-2 py-1 rounded border text-xs ${input} w-56`}
                />
              </div>
              <div className={`max-h-72 overflow-y-auto rounded-lg border ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
                {visibleCustomers.length === 0
                  ? <div className={`text-center py-6 text-sm ${sub}`}>No matches.</div>
                  : visibleCustomers.map(c => {
                    const checked = draftMembers.includes(c.phone);
                    return (
                      <label key={c.id || c.phone} className={`flex items-center gap-3 px-3 py-1.5 cursor-pointer text-sm ${checked ? (isDarkMode ? 'bg-pink-500/10' : 'bg-pink-50') : ''}`}>
                        <input type="checkbox" checked={checked} onChange={() => toggleMember(c.phone)} />
                        <span className="flex-1">{c.name || '(unnamed)'}</span>
                        <span className={`font-mono text-xs ${sub}`}>{c.phone}</span>
                      </label>
                    );
                  })
                }
              </div>
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <button onClick={() => setEditing(null)} className="px-3 py-2 rounded-lg border text-sm">Cancel</button>
              <button onClick={saveDraft} data-testid="group-save-btn" className="px-4 py-2 rounded-lg bg-pink-500 text-white hover:bg-pink-600 text-sm flex items-center gap-1"><Check className="w-4 h-4" /> Save Group</button>
            </div>
          </div>
        )}
      </div>

      <WhatsAppQuickSendModal
        open={!!waState}
        onClose={() => setWaState(null)}
        recipients={waState?.recipients || []}
        isDarkMode={isDarkMode}
        title={waState ? `Send WhatsApp to "${waState.groupName}" (${waState.recipients.length})` : 'Send WhatsApp'}
      />
    </div>
  );
};

export default CustomerGroupsModal;
