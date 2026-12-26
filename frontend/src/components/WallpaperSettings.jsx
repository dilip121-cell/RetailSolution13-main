import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { toPng } from './WelcomeScreenSettings';
import { getPicture, saveWallpaper, wallpaperOn } from '../utils/wallpaper';

const WallpaperSettings = ({ isDarkMode }) => {
  const [picture, setPicture] = useState(null);
  const [on, setOn] = useState(wallpaperOn());
  const [removeWhite, setRemoveWhite] = useState(true);
  useEffect(() => { getPicture().then((p) => setPicture(p || null)); }, []);

  const apply = async (change, message) => {
    const next = { picture, on, ...change };
    setPicture(next.picture); setOn(next.on);
    try { await saveWallpaper(next); toast.success(message); } catch { toast.error('Could not save the wallpaper'); }
  };
  const choose = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try { await apply({ picture: await toPng(file, removeWhite), on: true }, 'Wallpaper applied'); }
    catch { toast.error('Could not read that picture'); }
  };
  const card = `rounded-2xl border p-4 ${isDarkMode ? 'bg-slate-800 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-900'}`;

  return (
    <div className={`${card} mt-3 flex flex-wrap items-center gap-4`} data-testid="wallpaper-settings">
      <b className="text-lg w-full">Wallpaper (password screen, menu and apps)</b>
      <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={on} onChange={(e) => apply({ on: e.target.checked }, 'Saved')} /> Show wallpaper</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={removeWhite} onChange={(e) => setRemoveWhite(e.target.checked)} /> Remove white background from the picture</label>
      <label className="px-5 py-2.5 rounded-lg bg-slate-700 text-white font-bold cursor-pointer">Choose picture
        <input type="file" accept="image/*" className="hidden" onChange={choose} data-testid="wallpaper-file" />
      </label>
      {picture && <button type="button" onClick={() => apply({ picture: null }, 'Picture removed')} className="px-4 py-2 rounded-lg border border-slate-300 font-bold">Remove picture</button>}
      {picture && <img src={picture} alt="Wallpaper" className="h-24 rounded-lg bg-slate-800" />}
    </div>
  );
};

export default WallpaperSettings;
