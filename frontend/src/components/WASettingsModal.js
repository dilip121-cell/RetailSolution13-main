import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { X, Save, RefreshCw, Upload, Image as ImageIcon, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { API } from '../App';
import { assetUrl } from '../utils/assets';

const SLOT_META = {
  thank_you: { label: 'Thank-you card', fallback: '/whatsapp/thank-you.png' },
  scan: { label: 'Scan-to-Connect (Instagram QR)', fallback: '/whatsapp/scan-to-connect.png' },
};

const DEFAULT_TEMPLATE = `Hi {name},
Thank you for shopping at *M.J. Collection*! 🛍️
Your bill: ₹{total}{bill_line}{loyalty_block}
If you loved your visit, do tell others — and follow us on Instagram for the latest drops 💜

— M.J. Collection`;

const WASettingsModal = ({ open, onClose, isDarkMode, onLoyaltyChanged, inline = false }) => {
  const [settings, setSettings] = useState({ template: DEFAULT_TEMPLATE, thank_you_image: SLOT_META.thank_you.fallback, scan_image: SLOT_META.scan.fallback });
  const [loyalty, setLoyalty] = useState({ earn_threshold: 100, redeem_value: 1, min_redemption: 50 });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(null); // 'thank_you' | 'scan' | null
  const [recomputing, setRecomputing] = useState(false);
  const thankRef = useRef(null);
  const scanRef = useRef(null);
  const overlay = useRef(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const [waRes, lyRes] = await Promise.all([
        axios.get(`${API}/wa-settings`),
        axios.get(`${API}/loyalty-config`).catch(() => ({ data: null })),
      ]);
      setSettings(waRes.data || {});
      if (lyRes.data) setLoyalty(lyRes.data);
    } catch { toast.error('Failed to load settings'); }
    setLoading(false);
  };

  useEffect(() => {
    if (!open) return;
    refresh();
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const card = isDarkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-gray-200 text-slate-900';
  const sub = isDarkMode ? 'text-slate-400' : 'text-gray-500';
  const inputCls = `w-full px-3 py-2 rounded-lg border text-sm ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-gray-300 text-slate-900'}`;

  const uploadImage = async (slot, file) => {
    if (!file) return;
    if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) { toast.error('Use a PNG, JPEG or WEBP image'); return; }
    if (file.size > 5 * 1024 * 1024) { toast.error('Image too large (max 5MB)'); return; }
    setUploading(slot);
    try {
      const fd = new FormData();
      fd.append('slot', slot);
      fd.append('file', file);
      const res = await axios.post(`${API}/wa-settings/upload`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setSettings(res.data.settings);
      toast.success(`${SLOT_META[slot].label} updated`);
    } catch (e) {
      const msg = e?.response?.data?.detail || 'Upload failed';
      toast.error(typeof msg === 'string' ? msg : 'Upload failed');
    }
    setUploading(null);
  };

  const saveTemplate = async () => {
    setSaving(true);
    try {
      // Save WhatsApp template first, then loyalty rules. Saving them
      // sequentially (instead of Promise.all) means a failure in one
      // doesn't silently roll back the other on the UI.
      const waRes = await axios.put(`${API}/wa-settings`, settings);
      setSettings(waRes.data);
      const lyRes = await axios.put(`${API}/loyalty-config`, loyalty);
      setLoyalty(lyRes.data);
      // Iter 26: PUT /loyalty-config now auto-rebuilds every customer
      // balance + per-sale points_earned. Surface the recompute count so
      // the cashier knows it happened, and notify any parent (e.g.
      // CustomerDataTab) so its in-memory customers list gets refreshed
      // — otherwise the Loyalty Pts column + Purchase History modal
      // would keep showing the pre-save balance.
      const recomputed = Number(lyRes.data?.recomputed_customers || 0);
      if (recomputed > 0) {
        toast.success(`Settings saved — recomputed ${recomputed} customer${recomputed === 1 ? '' : 's'}`);
      } else {
        toast.success('Settings saved');
      }
      onLoyaltyChanged?.(lyRes.data);
    } catch (e) {
      const msg = e?.response?.data?.detail || e?.message || 'Save failed';
      toast.error(typeof msg === 'string' ? msg : 'Save failed');
    }
    setSaving(false);
  };

  const resetAll = async () => {
    if (!window.confirm('Reset both images and template to factory defaults?')) return;
    setSaving(true);
    try {
      const res = await axios.post(`${API}/wa-settings/reset`);
      setSettings(res.data);
      toast.success('Reset to defaults');
    } catch { toast.error('Reset failed'); }
    setSaving(false);
  };

  // Manual recompute — applies the CURRENTLY-SAVED loyalty rules to every
  // customer's sales history. Does not save form changes; the cashier must
  // click "Save" first if they want new rules applied here.
  const recomputeLoyalty = async () => {
    if (!window.confirm("This will recalculate the loyalty points balance for every customer using the SAVED rules and their sales history. Continue?")) return;
    setRecomputing(true);
    try {
      const res = await axios.post(`${API}/loyalty/recompute`);
      const n = res?.data?.updated ?? 0;
      if (n > 0) {
        toast.success(`Recomputed — ${n} customer${n === 1 ? '' : 's'} updated`);
      } else {
        toast.message("Recompute ran — 0 customers changed. This usually means your past bills were saved without a phone number, so they couldn't be linked to any customer. To credit points manually, open the customer (Customer Data → ✏️ Modify) and type the points value into the new 'Loyalty Points' field.");
      }
    } catch (e) {
      const msg = e?.response?.data?.detail || 'Recompute failed';
      toast.error(typeof msg === 'string' ? msg : 'Recompute failed');
    }
    setRecomputing(false);
  };

  return (
    <div
      ref={overlay}
      onClick={(e) => { if (e.target === overlay.current) onClose?.(); }}
      className={inline ? '' : 'fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60'}
      data-testid="wa-settings-modal"
    >
      <div className={`w-full rounded-2xl border ${card} ${inline ? '' : 'max-w-3xl shadow-2xl'}`} role={inline ? undefined : 'dialog'}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/40">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-violet-500" />
            <h3 className="text-lg font-semibold">After-sale WhatsApp Message</h3>
          </div>
          {!inline && <button data-testid="wa-settings-close" onClick={onClose} className="p-1 rounded hover:bg-slate-500/20"><X className="w-4 h-4" /></button>}
        </div>

        <div className={`px-5 py-4 space-y-5 ${inline ? '' : 'max-h-[75vh] overflow-y-auto'}`}>
          <p className={`text-xs ${sub}`}>The Instagram QR picture and the message below are used both for the post-sale prompt and the per-bill &ldquo;Send Thank-you&rdquo; button in Customer Data → Purchase History.</p>

          {/* Images */}
          <div className="grid grid-cols-2 gap-4" data-testid="wa-settings-images">
            {(['scan']).map(slot => {
              const stored = slot === 'thank_you' ? settings.thank_you_image : settings.scan_image;
              const url = String(stored || '').startsWith('/whatsapp/') ? '' : stored;
              const inputRef = slot === 'thank_you' ? thankRef : scanRef;
              return (
                <div key={slot} className={`rounded-lg border ${isDarkMode ? 'border-slate-700' : 'border-gray-200'} overflow-hidden`}>
                  <div className="bg-white h-48 flex items-center justify-center">
                    {url
                      ? <img src={assetUrl(url)} alt={SLOT_META[slot].label} className="max-h-full max-w-full object-contain" data-testid={`wa-settings-preview-${slot}`} />
                      : <ImageIcon className="w-10 h-10 text-gray-300" />
                    }
                  </div>
                  <div className="px-3 py-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-medium">{SLOT_META[slot].label}</div>
                      <div className={`text-[11px] truncate max-w-[180px] ${sub}`} title={url}>{url}</div>
                    </div>
                    <input
                      ref={inputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      data-testid={`wa-settings-file-${slot}`}
                      onChange={(e) => { const f = e.target.files?.[0]; uploadImage(slot, f); e.target.value = ''; }}
                    />
                    <button
                      onClick={() => inputRef.current?.click()}
                      disabled={uploading === slot}
                      data-testid={`wa-settings-upload-${slot}`}
                      className="px-2 py-1 rounded bg-violet-600 hover:bg-violet-700 text-white text-xs flex items-center gap-1 disabled:opacity-50"
                    >
                      <Upload className="w-3 h-3" /> {uploading === slot ? 'Uploading…' : 'Replace'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Template */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className={`text-xs uppercase tracking-wide ${sub}`}>Default message template</label>
              <button
                onClick={() => setSettings(s => ({ ...s, template: DEFAULT_TEMPLATE }))}
                className="text-xs text-amber-400 hover:text-amber-300"
                data-testid="wa-settings-template-default"
              >
                Use built-in default
              </button>
            </div>
            <textarea
              rows={8}
              value={settings.template || ''}
              onChange={(e) => setSettings(s => ({ ...s, template: e.target.value }))}
              className={inputCls + ' font-mono'}
              data-testid="wa-settings-template-input"
            />
            <div className={`mt-1 text-[11px] ${sub}`}>Placeholders: {'{name}'} {'{phone}'} {'{total}'} {'{bill_no}'} {'{bill_line}'} {'{points_earned}'} {'{points_total}'}</div>
          </div>

          {/* Loyalty Engine */}
          <div className={`p-3 rounded-lg border ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`} data-testid="loyalty-settings-section">
            <div className="flex items-center justify-between mb-2">
              <h4 className="text-sm font-semibold">Loyalty Engine</h4>
              <div className="flex items-center gap-2">
                <button
                  onClick={recomputeLoyalty}
                  disabled={recomputing || saving || loading}
                  data-testid="loyalty-recompute-btn"
                  className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-600 text-white text-xs flex items-center gap-1 disabled:opacity-50"
                  title="Rebuild every customer's points balance from their sales history using the rules above. Saved rules are NOT changed by this action."
                >
                  <RefreshCw className={`w-3 h-3 ${recomputing ? 'animate-spin' : ''}`} />
                  {recomputing ? 'Recomputing…' : 'Recompute points'}
                </button>
                <span className={`text-[11px] ${sub}`}>Earn rule + redemption value</span>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className={`text-[10px] uppercase tracking-wide ${sub}`}>₹ per 1 point</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={loyalty.earn_threshold}
                  onChange={(e) => setLoyalty(l => ({ ...l, earn_threshold: parseFloat(e.target.value) || 0 }))}
                  className={inputCls + ' mt-1'}
                  data-testid="loyalty-earn-threshold"
                />
                <div className={`text-[10px] mt-1 ${sub}`}>Earns 1 point for every ₹{loyalty.earn_threshold || 0} spent</div>
              </div>
              <div>
                <label className={`text-[10px] uppercase tracking-wide ${sub}`}>₹ value of 1 point</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  value={loyalty.redeem_value}
                  onChange={(e) => setLoyalty(l => ({ ...l, redeem_value: parseFloat(e.target.value) || 0 }))}
                  className={inputCls + ' mt-1'}
                  data-testid="loyalty-redeem-value"
                />
                <div className={`text-[10px] mt-1 ${sub}`}>Redeems at ₹{loyalty.redeem_value || 0} per point</div>
              </div>
              <div>
                <label className={`text-[10px] uppercase tracking-wide ${sub}`}>Min redemption (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="10"
                  value={loyalty.min_redemption}
                  onChange={(e) => setLoyalty(l => ({ ...l, min_redemption: parseFloat(e.target.value) || 0 }))}
                  className={inputCls + ' mt-1'}
                  data-testid="loyalty-min-redemption"
                />
                <div className={`text-[10px] mt-1 ${sub}`}>Minimum redemption per bill</div>
              </div>
            </div>
          </div>
        </div>

        <div className={`flex flex-wrap items-center justify-end gap-2 px-5 py-3 border-t ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
          <button
            onClick={resetAll}
            disabled={saving || loading}
            data-testid="wa-settings-reset"
            className="px-3 py-2 rounded-lg bg-rose-600/80 hover:bg-rose-700 text-white text-sm flex items-center gap-1 disabled:opacity-50"
          >
            <RefreshCw className="w-4 h-4" /> Reset to defaults
          </button>
          {!inline && <button
            onClick={onClose}
            data-testid="wa-settings-cancel"
            className="px-3 py-2 rounded-lg bg-slate-500/40 hover:bg-slate-500/60 text-sm"
          >
            Cancel
          </button>}
          <button
            onClick={saveTemplate}
            disabled={saving || loading}
            data-testid="wa-settings-save"
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm flex items-center gap-1 disabled:opacity-50"
          >
            <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default WASettingsModal;
