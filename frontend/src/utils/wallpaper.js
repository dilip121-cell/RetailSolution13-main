// Dark multicolour wallpaper behind the password screen, menu and every app,
// with an optional picture chosen in Settings (kept on this computer).
const KEY = 'picture';
const db = (mode, run) => new Promise((resolve, reject) => {
  const open = indexedDB.open('rs-wallpaper', 1);
  open.onupgradeneeded = () => open.result.createObjectStore('files');
  open.onsuccess = () => {
    const req = run(open.result.transaction('files', mode).objectStore('files'));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  };
  open.onerror = () => reject(open.error);
});

export const wallpaperOn = () => localStorage.getItem('rs_wallpaper') !== 'off';
export const getPicture = () => db('readonly', (s) => s.get(KEY)).catch(() => null);

export async function applyWallpaper() {
  const picture = await getPicture();
  const root = document.documentElement;
  root.classList.toggle('rs-wall', wallpaperOn());
  // without a chosen picture, show the bundled drawing of carry bags
  const art = picture || new URL('wallpaper-bags.svg', document.baseURI).href;
  root.style.setProperty('--rs-picture', `url("${art}")`);
}

export async function saveWallpaper({ picture, on }) {
  if (picture === null) await db('readwrite', (s) => s.delete(KEY));
  else if (picture) await db('readwrite', (s) => s.put(picture, KEY));
  localStorage.setItem('rs_wallpaper', on ? 'on' : 'off');
  await applyWallpaper();
}
