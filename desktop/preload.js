/**
 * Preload script — runs in an isolated context but has access to a subset of
 * Node APIs, then exposes safe helpers to the React renderer via
 * `window.rsoln`.
 *
 * The critical bit: the renderer needs to know the port the local backend
 * was assigned so that `REACT_APP_BACKEND_URL` (baked in at build time as
 * `http://127.0.0.1:8001`) can be overridden at runtime if a different port
 * was chosen. We patch `window.APP_CONFIG` here.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rsoln', {
  isDesktop: true,
  shareFile: (name, bytes) => ipcRenderer.invoke('rsoln:share-file', name, bytes),
  copyImage: (dataUrl) => ipcRenderer.invoke('rsoln:copy-image', dataUrl),
  welcome: {
    get: () => ipcRenderer.invoke('rsoln:welcome-get'),
    save: (data) => ipcRenderer.invoke('rsoln:welcome-save', data),
    reset: () => ipcRenderer.invoke('rsoln:welcome-reset'),
  },
  printHtml: (html) => ipcRenderer.invoke('rsoln:print-html', html),
  minimize: () => ipcRenderer.send('rsoln:minimize'),
  quit: () => ipcRenderer.send('rsoln:quit'),
  refocus: () => ipcRenderer.send('rsoln:refocus'),
  getBackendPort: () => ipcRenderer.invoke('rsoln:get-backend-port'),
  getAppVersion: () => ipcRenderer.invoke('rsoln:get-app-version'),
  snapshotNow: () => ipcRenderer.invoke('rsoln:snapshot-now'),
  getSnapshotDir: () => ipcRenderer.invoke('rsoln:get-snapshot-dir'),
  openSnapshotDir: () => ipcRenderer.invoke('rsoln:open-snapshot-dir'),
  getDataDir: () => ipcRenderer.invoke('rsoln:get-data-dir'),
  openDataDir: () => ipcRenderer.invoke('rsoln:open-data-dir'),
  getSnapshotConfig: () => ipcRenderer.invoke('rsoln:get-snapshot-config'),
  setSnapshotConfig: (cfg) => ipcRenderer.invoke('rsoln:set-snapshot-config', cfg),
});

// Inject the backend URL synchronously into window.APP_CONFIG so the
// existing React code, which reads process.env.REACT_APP_BACKEND_URL at
// module load time, can be shimmed by a tiny bootstrap in index.html.
(async () => {
  try {
    const port = await ipcRenderer.invoke('rsoln:get-backend-port');
    window.APP_CONFIG = window.APP_CONFIG || {};
    window.APP_CONFIG.backendUrl = `http://127.0.0.1:${port}`;
  } catch (e) {
    // No-op — renderer will fall back to REACT_APP_BACKEND_URL.
  }
})();
