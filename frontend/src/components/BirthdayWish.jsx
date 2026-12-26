// Settings → Birthday Wish: a short video from the shop with the customer's
// own name and message, on the firm's picture, GIF or video (optional).
import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { toast } from 'sonner';
import { API } from '../App';

const DEFAULT_MESSAGE = 'Wishing you a very happy birthday and a year full of joy!';
const SIZE = 720;
const SECONDS = 6;
const THEMES = { Festive: ['#be185d', '#f97316'], Royal: ['#312e81', '#7c3aed'], Fresh: ['#065f46', '#0ea5e9'] };

// The firm's background is large, so it stays on this computer (IndexedDB).
const store = (mode, run) => new Promise((resolve, reject) => {
  const open = indexedDB.open('rs-birthday', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('files');
  open.onsuccess = () => {
    const req = run(open.result.transaction('files', mode).objectStore('files'));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  };
  open.onerror = () => reject(open.error);
});

// Returns a function giving the background frame at time t (seconds).
async function loadBackground(blob) {
  if (!blob) return null;
  if (blob.type === 'image/gif' && window.ImageDecoder) {
    const decoder = new window.ImageDecoder({ data: await blob.arrayBuffer(), type: blob.type });
    await decoder.completed;
    const frames = [];
    let total = 0;
    for (let i = 0; i < Math.min(decoder.tracks.selectedTrack.frameCount, 150); i += 1) {
      const { image } = await decoder.decode({ frameIndex: i });
      total += (image.duration || 100000) / 1e6;
      frames.push({ image: await createImageBitmap(image), until: total });
      image.close();
    }
    return (t) => (frames.find((f) => t % total < f.until) || frames[0]).image;
  }
  const url = URL.createObjectURL(blob);
  if (blob.type.startsWith('video/')) {
    const video = Object.assign(document.createElement('video'), { src: url, muted: true, loop: true });
    await video.play();
    return () => video;
  }
  const img = new Image();
  img.src = url;
  await img.decode();
  return () => img;
}

const wrap = (ctx, text, width) => {
  const lines = [''];
  text.split(/\s+/).forEach((word) => {
    const next = `${lines[lines.length - 1]} ${word}`.trim();
    if (ctx.measureText(next).width > width && lines[lines.length - 1]) lines.push(word);
    else lines[lines.length - 1] = next;
  });
  return lines.slice(0, 4);
};

function draw(ctx, t, { name, message, firm, colours, background }) {
  const grad = ctx.createLinearGradient(0, 0, SIZE, SIZE);
  grad.addColorStop(0, colours[0]); grad.addColorStop(1, colours[1]);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, SIZE, SIZE);
  const frame = background?.(t);
  if (frame) {
    const w = frame.videoWidth || frame.width;
    const h = frame.videoHeight || frame.height;
    const scale = Math.max(SIZE / w, SIZE / h);
    ctx.drawImage(frame, (SIZE - w * scale) / 2, (SIZE - h * scale) / 2, w * scale, h * scale);
    ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.fillRect(0, 0, SIZE, SIZE);
  }
  // falling confetti
  for (let i = 0; i < 90; i += 1) {
    ctx.fillStyle = ['#fde047', '#f9a8d4', '#7dd3fc', '#86efac', '#ffffff'][i % 5];
    const x = (i * 137) % SIZE + Math.sin(t * 2 + i) * 18;
    const y = ((i * 89) + t * (60 + (i % 7) * 18)) % (SIZE + 40) - 20;
    ctx.save(); ctx.translate(x, y); ctx.rotate(t * 2 + i); ctx.fillRect(-6, -3, 12, 6); ctx.restore();
  }
  const line = (text, y, size, weight = 800, delay = 0, max = SIZE - 60) => {
    const shown = Math.min(1, Math.max(0, (t - delay) / 0.7));
    ctx.globalAlpha = shown;
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 12;
    ctx.font = `${weight} ${size}px "Segoe UI", "Nirmala UI", sans-serif`;
    ctx.fillText(text, SIZE / 2, y + (1 - shown) * 30, max);
    ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  };
  line('🎂', 150, 90 + Math.sin(t * 4) * 6);
  line('Happy Birthday', 260, 74);
  line(name, 360, 68, 800, 0.6);
  ctx.font = '600 32px "Segoe UI", "Nirmala UI", sans-serif';
  wrap(ctx, message, SIZE - 120).forEach((text, i) => line(text, 440 + i * 44, 32, 600, 1.2));
  line('With warm wishes from', 635, 24, 600, 1.8);
  line(firm, 682, 40, 800, 1.8);
}

const BirthdayWish = ({ draft, onChange, isDarkMode }) => {
  const settings = draft.birthday || {};
  const [people, setPeople] = useState([]);
  const [id, setId] = useState('');
  const [file, setFile] = useState(null);
  const [background, setBackground] = useState(null);
  const [busy, setBusy] = useState(false);
  const canvas = useRef(null);
  const started = useRef(performance.now());

  useEffect(() => {
    const today = new Date().toISOString().slice(5, 10);
    const rank = (c) => `${c.birthdate.slice(5) >= today ? 0 : 1}${c.birthdate.slice(5)}`; // next birthday first
    axios.get(`${API}/customers`).then((r) => {
      const list = r.data.filter((c) => /^\d{4}-\d{2}-\d{2}$/.test(c.birthdate || '')).sort((a, b) => rank(a).localeCompare(rank(b)));
      setPeople(list);
      if (list[0]) setId(list[0].id);
    }).catch(() => toast.error('Could not load customers'));
    store('readonly', (s) => s.get('background')).then((f) => setFile(f || null)).catch(() => {});
  }, []);

  useEffect(() => {
    let current = true;
    loadBackground(file).then((b) => { if (current) setBackground(() => b); })
      .catch(() => { toast.error('Could not open that file'); if (current) setBackground(null); });
    return () => { current = false; };
  }, [file]);

  const person = people.find((c) => c.id === id);
  const own = settings.custom?.[id] || '';
  const name = person?.name || 'Customer Name';
  const message = (own || settings.message || DEFAULT_MESSAGE).split('{name}').join(name);
  const firm = draft.branding?.firmName || 'M. J. COLLECTION';
  const scene = useRef({});
  scene.current = { name, message, firm, colours: THEMES[settings.theme] || THEMES.Festive, background };

  useEffect(() => { started.current = performance.now(); }, [id, background]);
  useEffect(() => {
    const timer = setInterval(() => {
      const ctx = canvas.current?.getContext('2d');
      if (ctx) draw(ctx, ((performance.now() - started.current) / 1000) % SECONDS, scene.current);
    }, 33);
    return () => clearInterval(timer);
  }, []);

  const set = (key, value) => onChange({ ...settings, [key]: value });
  const pickFile = async (e) => {
    const chosen = e.target.files?.[0];
    e.target.value = '';
    if (!chosen) return;
    if (chosen.size > 30 * 1024 * 1024) { toast.error('Choose a file under 30 MB'); return; }
    setFile(chosen);
    await store('readwrite', (s) => s.put(chosen, 'background'));
  };
  const clearFile = async () => { setFile(null); await store('readwrite', (s) => s.delete('background')); };

  const makeVideo = () => {
    setBusy(true);
    started.current = performance.now();
    const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const recorder = new MediaRecorder(canvas.current.captureStream(30), { mimeType: type, videoBitsPerSecond: 2500000 });
    const parts = [];
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.onstop = async () => {
      const blob = new Blob(parts, { type: type.split(';')[0] });
      const fileName = `Birthday-${name.replace(/[^\p{L}\p{N}]+/gu, '-')}.${type.includes('mp4') ? 'mp4' : 'webm'}`;
      setBusy(false);
      if (window.rsoln?.shareFile) {
        const result = await window.rsoln.shareFile(fileName, new Uint8Array(await blob.arrayBuffer()));
        if (result.error) { toast.error(`Video saved but not copied: ${result.error}`); return; }
        openWhatsApp();
        toast.success('Video copied. In the WhatsApp chat press Ctrl+V, then Enter.', { duration: 15000 });
        return;
      }
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = fileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      toast.success('Video saved. Attach it in WhatsApp.');
    };
    recorder.start();
    setTimeout(() => recorder.stop(), SECONDS * 1000 - 100);
  };

  const sendCard = async () => {
    started.current = performance.now() - 4000; // all words visible
    draw(canvas.current.getContext('2d'), 4, scene.current);
    const png = canvas.current.toDataURL('image/png');
    if (window.rsoln?.copyImage) {
      await window.rsoln.copyImage(png);
      openWhatsApp();
      toast.success('Picture copied. In the WhatsApp chat press Ctrl+V, then Enter.', { duration: 15000 });
      return;
    }
    const link = Object.assign(document.createElement('a'), { href: png, download: 'Birthday-card.png' });
    link.click();
  };

  const openWhatsApp = () => {
    const digits = String(person?.phone || '').replace(/\D/g, '');
    if (digits.length < 10) { toast.error('This customer has no mobile number'); return; }
    const number = digits.length === 10 ? `91${digits}` : digits;
    window.open(`https://wa.me/${number}?text=${encodeURIComponent(`Happy Birthday ${name}! ${message}\n— ${firm}`)}`, '_blank');
  };

  const card = `rounded-2xl border p-4 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`;
  const input = 'w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900';
  const btn = 'px-5 py-2.5 rounded-lg font-bold disabled:opacity-40';

  return (
    <div className={`${card} grid grid-cols-1 lg:grid-cols-[1fr_440px] gap-5`} data-testid="birthday-wish">
      <div className="space-y-3">
        <label className="block font-semibold">Customer
          <select className={input} value={id} onChange={(e) => setId(e.target.value)} data-testid="wish-customer">
            {!people.length && <option value="">Add a birthdate to a customer first</option>}
            {people.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.birthdate.split('-').reverse().slice(0, 2).join('-')}{c.phone ? ` · ${c.phone}` : ''}</option>)}
          </select>
        </label>
        <label className="block font-semibold">Message for everyone
          <textarea className={input} rows={2} value={settings.message ?? DEFAULT_MESSAGE} onChange={(e) => set('message', e.target.value)} data-testid="wish-message" />
        </label>
        <label className="block font-semibold">Special message only for this customer (optional)
          <textarea className={input} rows={2} value={own} disabled={!id} onChange={(e) => set('custom', { ...(settings.custom || {}), [id]: e.target.value })} data-testid="wish-own" />
        </label>
        <label className="block font-semibold">Colours
          <select className={input} value={settings.theme || 'Festive'} onChange={(e) => set('theme', e.target.value)}>
            {Object.keys(THEMES).map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <div className="flex gap-3 items-center flex-wrap">
          <label className={`${btn} bg-slate-700 text-white cursor-pointer`}>Upload shop picture / GIF / video
            <input type="file" accept="image/*,video/mp4,video/webm" className="hidden" onChange={pickFile} data-testid="wish-file" />
          </label>
          {file && <button type="button" onClick={clearFile} className={`${btn} border border-slate-300`}>Remove background</button>}
        </div>
        <div className="flex gap-3 flex-wrap pt-2">
          <button type="button" onClick={makeVideo} disabled={!person || busy} className={`${btn} bg-rose-600 text-white`} data-testid="wish-make">{busy ? 'Making video…' : 'Send video on WhatsApp'}</button>
          <button type="button" onClick={sendCard} disabled={!person} className={`${btn} bg-emerald-600 text-white`} data-testid="wish-card">Send picture card</button>
        </div>
        <p className="text-sm opacity-75">The video or picture is copied for you: when the WhatsApp chat opens, press Ctrl+V and then Enter. Press Save Settings to keep your messages and colours.</p>
      </div>
      <canvas ref={canvas} width={SIZE} height={SIZE} className="w-full rounded-2xl" data-testid="wish-canvas" />
    </div>
  );
};

export default BirthdayWish;
