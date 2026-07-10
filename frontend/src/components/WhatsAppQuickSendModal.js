import React, { useEffect, useRef, useState } from 'react';
import { X, Send, Image as ImageIcon, Upload, MessageCircle, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

// Lightweight WhatsApp send modal used by:
//  - the per-customer WhatsApp action button in Customer Data
//  - the "Send" group blast in Customer Groups
//  - the bulk "Send WhatsApp to Selected" action
// Instead of the rich template/thank-you flow, this modal only asks for:
//   1) A free-text written message (optional)
//   2) An optional image upload to send along
// On Send:
//   - If exactly one recipient and the browser can natively share files,
//     open the system share sheet with the image + text (one tap to WhatsApp).
//   - Otherwise: auto-download the image (if any) so the shopkeeper can drop
//     it into WhatsApp, then open one wa.me tab per recipient with the text
//     pre-filled. A small stagger keeps the browser from squashing pop-ups.

const normalisePhone = (p) => {
  const digits = String(p || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
};

const WhatsAppQuickSendModal = ({
  open,
  onClose,
  recipients = [],   // [{ name, phone }, ...]
  isDarkMode = false,
  title = 'Send WhatsApp',
}) => {
  const [message, setMessage] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState('');
  const [sending, setSending] = useState(false);
  const scope = useRef(null);
  const fileRef = useRef(null);

  // Reset state every time the modal is re-opened.
  useEffect(() => {
    if (open) {
      setMessage('');
      setImageFile(null);
      setImagePreview('');
      setSending(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const validRecipients = (recipients || []).filter(r => normalisePhone(r.phone));

  const pickImage = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { toast.error('Please pick an image file'); return; }
    setImageFile(f);
    const reader = new FileReader();
    reader.onload = (ev) => setImagePreview(ev.target.result);
    reader.readAsDataURL(f);
  };

  const clearImage = () => {
    setImageFile(null);
    setImagePreview('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const downloadImageOnce = async () => {
    if (!imageFile) return;
    const url = URL.createObjectURL(imageFile);
    const link = document.createElement('a');
    link.href = url;
    link.download = imageFile.name || 'whatsapp-image.png';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const sendNow = async () => {
    if (!message.trim() && !imageFile) {
      toast.error('Type a message or upload an image first');
      return;
    }
    if (!validRecipients.length) {
      toast.error('No recipients with a valid phone number');
      return;
    }
    setSending(true);

    // Single-recipient native share path (mobile): one-tap share to WhatsApp.
    if (validRecipients.length === 1 && imageFile) {
      const navAny = typeof navigator !== 'undefined' ? navigator : null;
      const files = [imageFile];
      const canShareFiles = !!(navAny && navAny.canShare && navAny.canShare({ files }));
      if (canShareFiles && navAny.share) {
        try {
          await navAny.share({ files, text: message, title: 'Message' });
          toast.success('Shared via system share sheet');
          setSending(false);
          onClose?.();
          return;
        } catch (e) {
          if (e && e.name === 'AbortError') { setSending(false); return; }
          // fall through to desktop path
        }
      }
    }

    // Desktop / multi-recipient path: download image (once) then open wa.me tabs.
    if (imageFile) {
      await downloadImageOnce();
      toast.success('Image downloaded — drag it into each WhatsApp tab');
    }

    let opened = 0;
    for (let i = 0; i < validRecipients.length; i++) {
      const ph = normalisePhone(validRecipients[i].phone);
      const url = `https://wa.me/${ph}?text=${encodeURIComponent(message)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
      opened += 1;
      // stagger so browsers don't drop subsequent window.open calls
      await new Promise(r => setTimeout(r, 280));
    }
    toast.success(`Opened ${opened} WhatsApp tab(s)`);
    setSending(false);
    onClose?.();
  };

  const card = isDarkMode ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-gray-200 text-slate-900';
  const sub = isDarkMode ? 'text-slate-400' : 'text-gray-500';
  const inputCls = `w-full px-3 py-2 rounded-lg border text-sm ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-gray-300 text-slate-900'}`;

  const recipientLabel = validRecipients.length === 1
    ? `${validRecipients[0].name || '(no name)'} · ${normalisePhone(validRecipients[0].phone)}`
    : `${validRecipients.length} recipient(s)`;

  return (
    <div
      ref={scope}
      className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/60"
      data-testid="wa-quick-modal"
      onClick={(e) => { if (e.target === scope.current) onClose?.(); }}
    >
      <div className={`w-full max-w-lg rounded-2xl shadow-2xl border ${card}`} role="dialog" aria-modal="true">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700/40">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-emerald-500" />
            <h3 className="text-lg font-semibold">{title}</h3>
          </div>
          <button data-testid="wa-quick-close" onClick={onClose} className="p-1 rounded hover:bg-slate-500/20"><X className="w-4 h-4" /></button>
        </div>

        <div className="px-5 py-4 space-y-4">
          <div className={`text-sm ${sub}`}>
            <span className="font-medium">To:</span>{' '}
            <span data-testid="wa-quick-recipient">{recipientLabel}</span>
          </div>

          <div>
            <label className={`text-xs uppercase tracking-wide ${sub}`}>Message</label>
            <textarea
              data-testid="wa-quick-message"
              rows={5}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type your WhatsApp message here…"
              className={inputCls}
            />
          </div>

          <div>
            <label className={`text-xs uppercase tracking-wide ${sub}`}>Image (optional)</label>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              onChange={pickImage}
              className="hidden"
              data-testid="wa-quick-image-input"
            />
            {!imagePreview ? (
              <button
                onClick={() => fileRef.current?.click()}
                data-testid="wa-quick-upload-btn"
                className={`mt-1 w-full px-3 py-3 rounded-lg border-2 border-dashed flex items-center justify-center gap-2 text-sm ${isDarkMode ? 'border-slate-600 text-slate-300 hover:bg-slate-800' : 'border-gray-300 text-gray-600 hover:bg-gray-50'}`}
              >
                <Upload className="w-4 h-4" /> Click to upload an image
              </button>
            ) : (
              <div className={`mt-1 rounded-lg border overflow-hidden ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
                <img src={imagePreview} alt="preview" className="w-full max-h-56 object-contain bg-white" />
                <div className={`px-3 py-2 flex items-center justify-between text-xs ${sub}`}>
                  <span className="flex items-center gap-1"><ImageIcon className="w-3 h-3" /> {imageFile?.name}</span>
                  <button onClick={clearImage} data-testid="wa-quick-image-clear" className="flex items-center gap-1 text-rose-500 hover:text-rose-400">
                    <Trash2 className="w-3 h-3" /> Remove
                  </button>
                </div>
              </div>
            )}
            <div className={`mt-1 text-[11px] ${sub}`}>
              On desktop, the image will be downloaded so you can drag it into WhatsApp Web.
            </div>
          </div>
        </div>

        <div className={`flex items-center justify-end gap-2 px-5 py-3 border-t ${isDarkMode ? 'border-slate-700' : 'border-gray-200'}`}>
          <button
            data-testid="wa-quick-cancel"
            onClick={onClose}
            className={`px-3 py-2 rounded-lg text-sm ${isDarkMode ? 'bg-slate-700 hover:bg-slate-600' : 'bg-gray-200 hover:bg-gray-300'}`}
          >
            Cancel
          </button>
          <button
            data-testid="wa-quick-send"
            onClick={sendNow}
            disabled={sending}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1 text-sm disabled:opacity-50"
          >
            <Send className="w-4 h-4" /> {sending ? 'Sending…' : 'Send via WhatsApp'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default WhatsAppQuickSendModal;
