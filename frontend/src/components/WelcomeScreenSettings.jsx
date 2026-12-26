// Settings → Welcome Screen (desktop app only).
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';

// Any picture becomes a PNG; optionally the plain white around it is removed.
export const toPng = (file, removeWhite) => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, 1100 / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    if (removeWhite) {
      const { width: w, height: h } = canvas;
      const data = ctx.getImageData(0, 0, w, h);
      const px = data.data;
      const pale = (i) => px[i * 4 + 3] < 30 || Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) > 235;
      // start at the edges, so white details inside the drawing are kept
      const todo = [];
      for (let x = 0; x < w; x += 1) todo.push(x, (h - 1) * w + x);
      for (let y = 0; y < h; y += 1) todo.push(y * w, y * w + w - 1);
      const seen = new Uint8Array(w * h);
      while (todo.length) {
        const i = todo.pop();
        if (seen[i] || !pale(i)) continue;
        seen[i] = 1;
        px[i * 4 + 3] = 0;
        if (i % w) todo.push(i - 1);
        if (i % w < w - 1) todo.push(i + 1);
        if (i >= w) todo.push(i - w);
        if (i < w * (h - 1)) todo.push(i + w);
      }
      ctx.putImageData(data, 0, 0);
    }
    URL.revokeObjectURL(img.src);
    resolve(canvas.toDataURL('image/png'));
  };
  img.onerror = reject;
  img.src = URL.createObjectURL(file);
});

const WelcomeScreenSettings = ({ isDarkMode }) => {
  const api = window.rsoln?.welcome;
  const [form, setForm] = useState(null);
  const [picked, setPicked] = useState(null); // new, unsaved picture
  const [removeWhite, setRemoveWhite] = useState(true);

  useEffect(() => { api?.get().then(setForm); }, [api]);
  useEffect(() => { setPicked(null); }, [removeWhite]);

  const card = `rounded-2xl border p-4 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`;
  if (!api) return <div className={card}>The welcome screen can be changed in the installed desktop app.</div>;
  if (!form) return <div className={card}>Loading…</div>;

  const choose = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { setPicked(await toPng(file, removeWhite)); } catch { toast.error('Could not read that picture'); }
  };
  const save = async () => {
    setForm(await api.save({ image: picked, enabled: form.enabled, seconds: form.seconds }));
    setPicked(null);
    toast.success('Saved. You will see it the next time the app opens.');
  };
  const reset = async () => { setForm(await api.reset()); setPicked(null); toast.success('Original picture restored'); };
  const btn = 'px-5 py-2.5 rounded-lg font-bold';
  // chequered backdrop shows which parts are see-through
  const chequer = { backgroundImage: 'repeating-conic-gradient(#cbd5e1 0 25%, #f8fafc 0 50%)', backgroundSize: '24px 24px' };

  return (
    <div className={`${card} grid grid-cols-1 lg:grid-cols-2 gap-5`} data-testid="welcome-settings">
      <div className="space-y-4">
        <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Show a welcome screen when the app opens</label>
        <label className="block font-semibold">Show for (seconds)
          <input type="number" min="1" max="15" value={form.seconds} onChange={(e) => setForm({ ...form, seconds: e.target.value })}
            className="block w-32 px-3 py-2 rounded-lg border border-slate-300 text-slate-900" data-testid="welcome-seconds" />
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={removeWhite} onChange={(e) => setRemoveWhite(e.target.checked)} /> Remove the white background from a new picture</label>
        <label className={`${btn} inline-block bg-slate-700 text-white cursor-pointer`}>Choose picture
          <input type="file" accept="image/*" onChange={choose} className="hidden" data-testid="welcome-file" />
        </label>
        <div className="flex gap-3">
          <button type="button" onClick={save} className={`${btn} bg-indigo-600 text-white`} data-testid="welcome-save">Save welcome screen</button>
          <button type="button" onClick={reset} disabled={!form.custom} className={`${btn} border border-slate-300 disabled:opacity-40`}>Use original picture</button>
        </div>
      </div>
      <div className="rounded-xl border border-slate-300 flex items-center justify-center p-2" style={chequer}>
        <img src={picked || form.image} alt="Welcome screen preview" className="max-h-[60vh] max-w-full" data-testid="welcome-preview" />
      </div>
    </div>
  );
};

export default WelcomeScreenSettings;
