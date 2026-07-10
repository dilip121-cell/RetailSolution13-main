/**
 * Auto-updater via electron-updater → GitHub Releases.
 *
 * The publish target is configured in package.json → build.publish. When you
 * run `npm run publish` on a Windows dev machine, electron-builder pushes the
 * new .exe + latest.yml to a GitHub release; each installed copy of the app
 * checks that release feed at startup and every 4 hours after that.
 *
 * User experience:
 *   • App silently downloads new version in the background.
 *   • When ready, a native "Install & Restart" dialog appears.
 *   • On accept, Electron restarts into the new build. No data loss.
 */

const { autoUpdater } = require('electron-updater');
const { dialog } = require('electron');
const log = require('electron-log');

autoUpdater.logger = log;
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;

let mainWin = null;

function initAutoUpdater(win) {
  mainWin = win;
  autoUpdater.on('checking-for-update', () => log.info('[updater] checking'));
  autoUpdater.on('update-available', (info) => {
    log.info('[updater] update available', info && info.version);
  });
  autoUpdater.on('update-not-available', () => log.info('[updater] up-to-date'));
  autoUpdater.on('error', (err) => log.error('[updater] error', err));
  autoUpdater.on('download-progress', (p) => {
    log.info(`[updater] downloading ${Math.round(p.percent || 0)}%`);
  });
  autoUpdater.on('update-downloaded', async (info) => {
    log.info('[updater] downloaded', info && info.version);
    if (!mainWin) return;
    const { response } = await dialog.showMessageBox(mainWin, {
      type: 'info',
      title: 'Update ready',
      message: `Retail Solutions ${info.version} is ready to install.`,
      detail: 'Your data is safe. The app will restart to finish installing.',
      buttons: ['Install now', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (response === 0) {
      setImmediate(() => autoUpdater.quitAndInstall(false, true));
    }
  });

  // First check ~10 s after boot, then every 4 h.
  setTimeout(() => {
    try { autoUpdater.checkForUpdatesAndNotify(); } catch (e) { log.warn(e); }
  }, 10000);
  setInterval(() => {
    try { autoUpdater.checkForUpdates(); } catch (e) { log.warn(e); }
  }, 4 * 60 * 60 * 1000);
}

module.exports = { initAutoUpdater };
