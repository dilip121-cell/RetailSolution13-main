/**
 * Electron main process.
 *
 * Responsibilities:
 *   1. Start the bundled MongoDB (mongod.exe) as a child process,
 *      pointing --dbpath at %APPDATA%/RetailSolutions/mongodb-data.
 *   2. Start the bundled FastAPI backend (rsoln-backend.exe) as a child
 *      process on 127.0.0.1:<PORT>. PORT is chosen dynamically so we never
 *      collide with another app.
 *   3. Open a BrowserWindow that loads the built React app (renderer/).
 *      The renderer reads window.APP_CONFIG.backendUrl (injected via
 *      preload.js) to hit the local backend instead of the cloud one.
 *   4. Start the auto-updater (electron-updater → GitHub Releases).
 *   5. Start the auto-save scheduler: every 5 min it hits the backend's
 *      /api/export-all and writes a JSON snapshot to
 *      %APPDATA%/RetailSolutions/snapshots. Keeps the last 10 snapshots
 *      (rolling: oldest is deleted when the 11th is written).
 *   6. Cleanly stop backend + mongod when the app quits.
 */

const { screen, app, BrowserWindow, Menu, dialog, shell, ipcMain } = require('electron');
const path = require('path');
const { execFile } = require('child_process');
const { clipboard, nativeImage } = require('electron');
const welcome = require('./welcome');
const { pathToFileURL } = require('url');
const crypto = require('crypto');
const fs = require('fs');
const log = require('electron-log');

const services = require('./services');
const { initAutoUpdater } = require('./updater');
const {
  startSnapshotScheduler,
  stopSnapshotScheduler,
  takeSnapshotNow,
  getConfig: getSnapshotConfig,
  saveConfig: saveSnapshotConfig,
} = require('./snapshot');

// New random secret on every launch; the backend inherits it from the environment.
process.env.RSOLN_API_TOKEN = crypto.randomBytes(32).toString('hex');

// Force the human-friendly product name for app.getPath('userData'), so all
// user data lives in %APPDATA%\Retail Solutions instead of the internal
// package name (rsoln-desktop). MUST be called before any app.getPath() /
// app.whenReady() so the first call to app.getPath('userData') picks it up.
app.setName('Retail Solutions');

log.transports.file.level = 'info';
log.info('==== Retail Solutions starting ====');

// Single instance lock — if the user double-clicks the shortcut twice, focus
// the existing window instead of spawning a second backend + mongodb.
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
  return;
}

let mainWindow = null;
let backendPort = null;

// Welcome screen: the artwork floats on the desktop (see-through window)
// while the database and server start.
let splash = null;
let splashShownAt = 0;
function showSplash() {
  if (!welcome.config().enabled) return;
  const size = Math.round(screen.getPrimaryDisplay().workAreaSize.height * 0.85);
  splash = new BrowserWindow({
    width: size, height: size, center: true, frame: false, transparent: true,
    resizable: false, hasShadow: false, backgroundColor: '#00000000',
  });
  splash.loadFile(path.join(__dirname, 'splash', 'splash.html'), {
    query: { img: pathToFileURL(welcome.imagePath()).href },
  });
  splashShownAt = Date.now();
}
function closeSplash() {
  if (splash && !splash.isDestroyed()) splash.destroy();
  splash = null;
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    fullscreen: true, // no title bar; F11 toggles, Alt+F4 closes
    backgroundColor: '#0f172a',
    title: 'Retail Solutions',
    icon: path.join(__dirname, 'build', 'icon.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  Menu.setApplicationMenu(null);

  // Only this app's window knows the secret the backend asks for.
  mainWindow.webContents.session.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders;
    if (details.url.startsWith(`http://127.0.0.1:${global.APP_BACKEND_PORT}/`)) {
      headers['X-RS-Token'] = process.env.RSOLN_API_TOKEN;
    }
    callback({ requestHeaders: headers });
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      event.preventDefault();
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
  });

  mainWindow.once('ready-to-show', () => {
    // keep the welcome screen for the time chosen in Settings
    setTimeout(() => { mainWindow.show(); closeSplash(); }, splash ? Math.max(0, welcome.config().seconds * 1000 - (Date.now() - splashShownAt)) : 0);
  });

  // Open external links in the system browser instead of a new Electron window.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  const indexHtml = path.join(__dirname, 'renderer', 'index.html');
  if (!fs.existsSync(indexHtml)) {
    log.error('renderer/index.html not found at', indexHtml);
    dialog.showErrorBox(
      'Retail Solutions — install error',
      'The application UI is missing. Please reinstall.\n\nExpected: ' + indexHtml
    );
    app.quit();
    return;
  }
  await mainWindow.loadFile(indexHtml);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  try {
    welcome.register();
    showSplash();
    // Always bind backend to a fixed local port so the built React bundle
    // (compiled with REACT_APP_BACKEND_URL=http://127.0.0.1:8001) can reach
    // it without any runtime config.
    backendPort = 8001;
    log.info('Backend port:', backendPort);

    // 2) Start MongoDB (bundled binary, portable, dbpath in %APPDATA%).
    await services.startMongo();

    // 3) Start the FastAPI backend .exe with the chosen port.
    await services.startBackend(backendPort);

    // 4) Wait until backend answers /api/app-settings (max ~60 s).
    await services.waitForBackend(backendPort, 60);

    // Make the port available to the renderer via preload.
    global.APP_BACKEND_PORT = backendPort;

    // 5) Open the window.
    await createWindow();

    // 6) Kick off auto-updater + auto-save scheduler.
    initAutoUpdater(mainWindow);
    startSnapshotScheduler(backendPort);

    // Manual snapshot IPC (called from Settings UI if needed).
    ipcMain.on('rsoln:minimize', () => mainWindow?.minimize());
    ipcMain.on('rsoln:quit', () => app.quit());
    ipcMain.on('rsoln:refocus', () => {
      if (!mainWindow) return;
      mainWindow.blur();
      mainWindow.focus();
      mainWindow.webContents.focus();
    });

    // Print a slip on the default printer without showing a dialog.
    ipcMain.handle('rsoln:print-html', async (_evt, html) => {
      const file = path.join(app.getPath('temp'), `rs-print-${Date.now()}.html`);
      const win = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
      try {
        fs.writeFileSync(file, html, 'utf8');
        await win.loadFile(file);
        return await new Promise((resolve) => {
          win.webContents.print(
            { silent: true, printBackground: true, pageSize: 'A4', margins: { marginType: 'none' } },
            (ok, reason) => resolve(ok ? '' : reason || 'print failed'),
          );
        });
      } catch (err) {
    closeSplash();
        log.error('print failed', err);
        return String(err.message || err);
      } finally {
        win.destroy();
        fs.rmSync(file, { force: true });
      }
    });

    // Put a birthday video (as a file) or picture on the clipboard, so it can
    // be pasted into the WhatsApp chat with Ctrl+V.
    ipcMain.handle('rsoln:share-file', async (_evt, name, bytes) => {
      try {
        const dir = path.join(app.getPath('downloads'), 'Birthday wishes');
        fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, path.basename(String(name)).replace(/[^\p{L}\p{N}\p{M}._-]/gu, '-'));
        fs.writeFileSync(file, Buffer.from(bytes));
        await new Promise((resolve, reject) => execFile(
          'powershell.exe', ['-NoProfile', '-Command', 'Set-Clipboard -LiteralPath $env:RS_SHARE_FILE'],
          { env: { ...process.env, RS_SHARE_FILE: file }, windowsHide: true },
          (err) => (err ? reject(err) : resolve()),
        ));
        return { file };
      } catch (err) {
        log.error('share failed', err);
        return { error: String(err.message || err) };
      }
    });
    ipcMain.handle('rsoln:copy-image', (_evt, dataUrl) => clipboard.writeImage(nativeImage.createFromDataURL(dataUrl)));

    ipcMain.handle('rsoln:snapshot-now', async () => {
      const p = await takeSnapshotNow(backendPort);
      return p;
    });
    ipcMain.handle('rsoln:get-backend-port', () => backendPort);
    ipcMain.handle('rsoln:get-app-version', () => app.getVersion());
    ipcMain.handle('rsoln:get-snapshot-dir', () => services.getSnapshotDir());
    ipcMain.handle('rsoln:open-snapshot-dir', async () => {
      const p = services.getSnapshotDir();
      await shell.openPath(p);
      return p;
    });
    ipcMain.handle('rsoln:get-data-dir', () => services.userDataDir());
    ipcMain.handle('rsoln:open-data-dir', async () => {
      const p = services.userDataDir();
      await shell.openPath(p);
      return p;
    });
    // Auto-save timing controls (Settings → System → Desktop App).
    ipcMain.handle('rsoln:get-snapshot-config', () => getSnapshotConfig());
    ipcMain.handle('rsoln:set-snapshot-config', (_evt, cfg) => saveSnapshotConfig(cfg || {}));
  } catch (err) {
    log.error('Fatal startup error', err);
    dialog.showErrorBox(
      'Retail Solutions — startup failed',
      String((err && err.stack) || err)
    );
    app.quit();
  }
});

app.on('window-all-closed', () => {
  // On Windows: quitting closes MongoDB + backend cleanly.
  app.quit();
});

app.on('before-quit', async (e) => {
  try {
    stopSnapshotScheduler();
    // Best-effort final snapshot so the shopkeeper never loses today's work.
    if (backendPort) {
      e.preventDefault();
      try { await takeSnapshotNow(backendPort); } catch (err) { log.warn('final snapshot failed', err); }
      services.stopAll();
      setTimeout(() => app.exit(0), 300);
    } else {
      services.stopAll();
    }
  } catch (err) {
    log.error('shutdown error', err);
  }
});
