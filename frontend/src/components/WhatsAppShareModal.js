import React, { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { X, Send, Copy, Image as ImageIcon, MessageCircle, Download } from 'lucide-react';
import { toast } from 'sonner';
import { API } from '../App';
import { getSettings } from '../utils/settings';
import { assetUrl } from '../utils/assets';

const DEFAULT_ASSETS = [
  { src: '/whatsapp/thank-you.png', name: 'thank-you.png', label: 'Thank-you card', slot: 'thank_you' },
  { src: '/whatsapp/scan-to-connect.png', name: 'scan-to-connect.png', label: 'Scan-to-Connect (Instagram QR)', slot: 'scan' },
];

const STORAGE_KEY = 'mj_wa_template_v1';
// Pull the active template — prefer the central Settings store, fall back to
// the legacy localStorage key so older deployments keep working.
const loadTemplate = () => {
  const fromSettings = getSettings().whatsapp?.thankYouTemplate;
  if (fromSettings) return fromSettings;
  try { return localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; }
};
const DEFAULT_TEMPLATE = `Hi {name},
Thank you for shopping at *M.J. Collection*! 🛍️
Your bill: ₹{total}{bill_line}{loyalty_block}
If you loved your visit, do tell others — and follow us on Instagram for the latest drops 💜

— M.J. Collection`;

const fillTemplate = (tpl, ctx) => {
  const hasLoyalty = (ctx.points_earned != null && ctx.points_earned > 0) || (ctx.points_total != null && ctx.points_total > 0);
  const loyaltyBlock = hasLoyalty
    ? `\nLoyalty: +${ctx.points_earned || 0} pts earned · Total balance: ${ctx.points_total || 0} pts 💚`
    : '';
  const firmName = (getSettings().branding?.firmName) || 'M.J. Collection';
  const today = ctx.date || new Date().toLocaleDateString('en-GB');
  let out = tpl
    .replaceAll('{name}', ctx.name || 'there')
    .replaceAll('{customer_name}', ctx.name || 'there')
    .replaceAll('{firm_name}', firmName)
    .replaceAll('{date}', today)
    .replaceAll('{phone}', ctx.phone || '')
    .replaceAll('{total}', ctx.total != null ? String(ctx.total) : '')
    .replaceAll('{bill_no}', ctx.bill_no || '')
    .replaceAll('{bill_line}', ctx.bill_no ? `\nBill: ${ctx.bill_no}` : '')
    .replaceAll('{points_earned}', ctx.points_earned != null ? String(ctx.points_earned) : '0')
    .replaceAll('{points_total}', ctx.points_total != null ? String(ctx.points_total) : '0')
    .replaceAll('{loyalty_block}', loyaltyBlock);
  // Failsafe — if the user has saved an older template that omits both
  // {loyalty_block} and the explicit {points_earned} / {points_total}
  // placeholders, still surface the loyalty info so the customer sees it.
  if (hasLoyalty && !tpl.includes('{loyalty_block}') && !tpl.includes('{points_earned}') && !tpl.includes('{points_total}')) {
    out = out.trimEnd() + loyaltyBlock;
  }
  return out;
};

const sanitizePhone = (p) => (p || '').toString().replace(/\D/g, '');

// Fetch an asset URL and turn it into a File so it can be shared via navigator.share / downloaded
const fetchAsFile = async (src, name) => {
  const res = await fetch(assetUrl(src));
  const blob = await res.blob();
  return new File([blob], name, { type: blob.type || 'image/png' });
};

const WhatsAppShareModal = ({
  open,
  onClose,
  customer = {},      // { name, phone }
  bill = null,        // { bill_no, total }
  isDarkMode = true,
  title = 'Send WhatsApp Thank-you',
}) => {
  const [tpl, setTpl] = useState(() => loadTemplate() || DEFAULT_TEMPLATE);
  const [assets, setAssets] = useState(DEFAULT_ASSETS);
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const scope = useRef(null);

  // Load server-side settings whenever the modal opens so the latest images +
  // template are used. Falls back to defaults on any failure.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await axios.get(`${API}/wa-settings`);
        const s = res.data || {};
        if (cancelled) return;
        if (s.template) setTpl(s.template);
        setAssets([
          { src: s.thank_you_image || DEFAULT_ASSETS[0].src, name: 'thank-you.png', label: 'Thank-you card', slot: 'thank_you' },
          { src: s.scan_image || DEFAULT_ASSETS[1].src, name: 'scan-to-connect.png', label: 'Scan-to-Connect (Instagram QR)', slot: 'scan' },
        ]);
      } catch { /* keep defaults */ }
    })();
    return () => { cancelled = true; };
  }, [open]);

  const ctx = useMemo(() => ({
    name: customer.name || '',
    phone: sanitizePhone(customer.phone),
    total: bill?.total,
    bill_no: bill?.bill_no || '',
    points_earned: bill?.points_earned ?? 0,
    points_total: bill?.points_total ?? 0,
  }), [customer, bill]);

  const message = useMemo(() => fillTemplate(tpl, ctx), [tpl, ctx]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const saveTemplate = () => {
    try { localStorage.setItem(STORAGE_KEY, tpl); } catch { /* ignore quota errors */ }
    setEditing(false);
    toast.success('Template saved');
  };

  const copyMessage = async () => {
    try { await navigator.clipboard.writeText(message); toast.success('Message copied'); }
    catch { toast.error('Copy failed'); }
  };

  const downloadImages = async () => {
    for (const a of assets) {
      const link = document.createElement('a');
      link.href = assetUrl(a.src);
      link.download = a.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // small gap so browsers don't drop the second download
      await new Promise(r => setTimeout(r, 250));
    }
    toast.success('Images downloaded — drag-drop into WhatsApp');
  };

  const sendNow = async () => {
    const ph = sanitizePhone(customer.phone);
    if (!ph) { toast.error('Customer phone missing'); return; }
    setSending(true);
    try {
      const files = await Promise.all(assets.map(a => fetchAsFile(a.src, a.name)));
      // Prefer native share with files (mobile path) — opens system share sheet which includes WhatsApp.
      const navAny = typeof navigator !== 'undefined' ? navigator : null;
      const canShareFiles = !!(navAny && navAny.canShare && navAny.canShare({ files }));
      if (canShareFiles && navAny.share) {
        try {
          await navAny.share({ files, text: message, title: 'M.J. Collection' });
          toast.success('Shared via system share sheet');
          onClose?.();
          return;
        } catch (e) {
          // user cancelled or share unsupported — fall through to desktop path
          if (e && e.name === 'AbortError') { setSending(false); return; }
        }
      }
      // Desktop path: auto-download both images, then open wa.me with prefilled caption.
      await downloadImages();
      const url = `https://wa.me/${ph}?text=${encodeURIComponent(message)}`;
      window.open(url, '_blank', 'noopener');
      toast.success('WhatsApp opened — drag the downloaded images into chat');
      onClose?.();
    } catch (e) {
      console.error(e);
      toast.error('Could not initiate WhatsApp send');
    }
    setSending(false);
  };

  const skip = () => onClose?.();

  const card = isDarkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-gray-200 text-slate-900';
  const sub = isDarkMode ? 'text-slate-400' : 'text-gray-500';
  const inputCls = `w-full px-3 py-2 rounded-lg border text-sm ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-gray-300 text-slate-900'}`;

  return (
    <div ref={scope} className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60" data-testid="wa-share-modal" onClick={(e) => { if (e.target === scope.current) onClose?.(); }}>
      <div className={`w-full max-w-2xl rounded-2xl shadow-2xl border ${card}`} role="dialog" aria-modal="true">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/40">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-emerald-500" />
            <h3 className="text-lg font-semibold">{title}</h3>
          </div>
          <button data-testid="wa-share-close" onClick={onClose} className={`p-1 rounded hover:bg-slate-500/20`}><X className="w-4 h-4" /></button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <div className={`text-sm ${sub}`}>
            <span className="font-medium">To:</span> <span data-testid="wa-share-customer">{customer.name || '(no name)'} · {sanitizePhone(customer.phone) || 'no phone'}</span>
            {bill?.bill_no && <span> · Bill <span className="font-mono">{bill.bill_no}</span></span>}
          </div>

          {/* Image previews */}
          <div className="grid grid-cols-2 gap-3" data-testid="wa-share-previews">
            {assets.map(a => (
              <div key={a.src} className={`rounded-lg overflow-hidden border ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
                <img src={assetUrl(a.src)} alt={a.label} className="w-full h-40 object-contain bg-white" />
                <div className={`px-2 py-1 text-xs flex items-center gap-1 ${sub}`}>
                  <ImageIcon className="w-3 h-3" /> {a.label}
                </div>
              </div>
            ))}
          </div>

          {/* Message */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className={`text-xs uppercase tracking-wide ${sub}`}>Message</label>
              <div className="flex items-center gap-2">
                {!editing ? (
                  <button data-testid="wa-share-edit" onClick={() => setEditing(true)} className="text-xs text-blue-400 hover:text-blue-300">Edit template</button>
                ) : (
                  <>
                    <button data-testid="wa-share-template-reset" onClick={() => { setTpl(DEFAULT_TEMPLATE); }} className="text-xs text-amber-400 hover:text-amber-300">Reset</button>
                    <button data-testid="wa-share-template-save" onClick={saveTemplate} className="text-xs text-emerald-400 hover:text-emerald-300">Save</button>
                  </>
                )}
              </div>
            </div>
            {editing ? (
              <textarea
                data-testid="wa-share-template-input"
                rows={6}
                value={tpl}
                onChange={(e) => setTpl(e.target.value)}
                className={inputCls + ' font-mono'}
              />
            ) : (
              <pre data-testid="wa-share-message" className={`whitespace-pre-wrap text-sm rounded-lg px-3 py-2 border ${isDarkMode ? 'bg-slate-800 border-slate-700' : 'bg-gray-50 border-gray-200'}`}>{message}</pre>
            )}
            <div className={`mt-1 text-[11px] ${sub}`}>Placeholders: {'{name}'} {'{phone}'} {'{total}'} {'{bill_no}'} {'{bill_line}'} {'{points_earned}'} {'{points_total}'}</div>
          </div>
        </div>

        <div className={`flex flex-wrap items-center justify-end gap-2 px-5 py-3 border-t ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
          <button data-testid="wa-share-copy" onClick={copyMessage} className="px-3 py-2 rounded-lg bg-slate-600 text-white hover:bg-slate-700 flex items-center gap-1 text-sm"><Copy className="w-4 h-4" /> Copy text</button>
          <button data-testid="wa-share-download" onClick={downloadImages} className="px-3 py-2 rounded-lg bg-slate-600 text-white hover:bg-slate-700 flex items-center gap-1 text-sm"><Download className="w-4 h-4" /> Save images</button>
          <button data-testid="wa-share-skip" onClick={skip} className="px-3 py-2 rounded-lg bg-slate-500/40 hover:bg-slate-500/60 text-sm">Skip</button>
          <button data-testid="wa-share-send" onClick={sendNow} disabled={sending} className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1 text-sm disabled:opacity-50">
            <Send className="w-4 h-4" /> {sending ? 'Sending…' : 'Send via WhatsApp'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default WhatsAppShareModal;
