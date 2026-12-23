/**
 * Auto-save (JSON snapshot) scheduler.
 *
 * Every `intervalMs` (configurable — default 12 hours) the app hits its own
 * backend's GET /api/export-all endpoint and writes the result to
 *   %APPDATA%/Retail Solutions/snapshots/rsoln-YYYYMMDD-HHMMSS.json
 *
 * The interval is stored in a tiny JSON config file:
 *   %APPDATA%/Retail Solutions/snapshot-config.json
 *      { "intervalMinutes": 720, "maxSnapshots": 10 }
 * so the shopkeeper's choice survives app restarts and updates.
 *
 * A snapshot is also taken:
 *   • Right after boot (10 s in, so we always have a fresh copy).
 *   • Just before quit (from main.js → before-quit).
 *   • On demand from Settings → System → "Take Snapshot Now".
 *
 * At most `maxSnapshots` files are kept — older snapshots are pruned in place.
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const log = require('electron-log');
const { getSnapshotDir, userDataDir } = require('./services');

// Defaults — used the first time the app starts (no config file yet).
const DEFAULT_INTERVAL_MINUTES = 12 * 60; // 12 h
const DEFAULT_MAX_SNAPSHOTS = 10;
// Absolute floor so the shopkeeper can't accidentally hammer the backend
// once every second. The UI dropdown never offers anything smaller than 5 min.
const MIN_INTERVAL_MINUTES = 1;
const MAX_INTERVAL_MINUTES = 60 * 24 * 7; // 1 week upper bound

let timer = null;
let currentPort = null;
let currentConfig = {
  intervalMinutes: DEFAULT_INTERVAL_MINUTES,
  maxSnapshots: DEFAULT_MAX_SNAPSHOTS,
};

function configPath() {
  return path.join(userDataDir(), 'snapshot-config.json');
}

function loadConfig() {
  try {
    const p = configPath();
    if (fs.existsSync(p)) {
      const raw = fs.readFileSync(p, 'utf8');
      const parsed = JSON.parse(raw);
      const im = Number(parsed.intervalMinutes);
      const mx = Number(parsed.maxSnapshots);
      currentConfig = {
        intervalMinutes:
          Number.isFinite(im) && im >= MIN_INTERVAL_MINUTES && im <= MAX_INTERVAL_MINUTES
            ? im
            : DEFAULT_INTERVAL_MINUTES,
        maxSnapshots:
          Number.isFinite(mx) && mx >= 1 && mx <= 100 ? Math.round(mx) : DEFAULT_MAX_SNAPSHOTS,
      };
    }
  } catch (e) {
    log.warn('[snapshot] loadConfig failed, using defaults', e);
    currentConfig = {
      intervalMinutes: DEFAULT_INTERVAL_MINUTES,
      maxSnapshots: DEFAULT_MAX_SNAPSHOTS,
    };
  }
  return currentConfig;
}

function saveConfig(next) {
  const im = Number(next && next.intervalMinutes);
  const mx = Number(next && next.maxSnapshots);
  const merged = {
    intervalMinutes:
      Number.isFinite(im) && im >= MIN_INTERVAL_MINUTES && im <= MAX_INTERVAL_MINUTES
        ? im
        : currentConfig.intervalMinutes,
    maxSnapshots:
      Number.isFinite(mx) && mx >= 1 && mx <= 100 ? Math.round(mx) : currentConfig.maxSnapshots,
  };
  try {
    fs.writeFileSync(configPath(), JSON.stringify(merged, null, 2), 'utf8');
  } catch (e) {
    log.warn('[snapshot] saveConfig failed', e);
  }
  currentConfig = merged;
  // Restart the timer so the new interval takes effect immediately.
  if (currentPort) {
    startSnapshotScheduler(currentPort);
  }
  return merged;
}

function getConfig() {
  return { ...currentConfig };
}

function fetchExportAll(port) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: '/api/export-all', headers: { 'X-RS-Token': process.env.RSOLN_API_TOKEN || '' },
        timeout: 60000 },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error('export-all HTTP ' + res.statusCode));
        }
        let raw = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (raw += c));
        res.on('end', () => resolve(raw));
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('export-all timed out'));
    });
  });
}

function timestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return (
    d.getFullYear() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    '-' +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds())
  );
}

function prune(dir) {
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith('rsoln-') && f.endsWith('.json'))
    .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t); // newest first
  const toDelete = files.slice(currentConfig.maxSnapshots);
  toDelete.forEach(({ f }) => {
    try {
      fs.unlinkSync(path.join(dir, f));
      log.info('[snapshot] pruned', f);
    } catch (e) {
      log.warn('[snapshot] prune failed', f, e);
    }
  });
}

async function takeSnapshotNow(port) {
  const dir = getSnapshotDir();
  try {
    const raw = await fetchExportAll(port);
    const file = path.join(dir, `rsoln-${timestamp()}.json`);
    fs.writeFileSync(file, raw, 'utf8');
    log.info('[snapshot] wrote', file, `(${(raw.length / 1024).toFixed(1)} KB)`);
    prune(dir);
    return file;
  } catch (err) {
    log.error('[snapshot] failed', err);
    throw err;
  }
}

function startSnapshotScheduler(port) {
  stopSnapshotScheduler();
  currentPort = port;
  loadConfig(); // pick up any change on disk
  const intervalMs = Math.max(MIN_INTERVAL_MINUTES, currentConfig.intervalMinutes) * 60 * 1000;

  // First snapshot 10 s after boot so we always have a fresh copy on today's disk.
  setTimeout(() => {
    takeSnapshotNow(port).catch(() => {});
  }, 10000);
  timer = setInterval(() => {
    takeSnapshotNow(port).catch(() => {});
  }, intervalMs);
  log.info('[snapshot] scheduler started, interval', currentConfig.intervalMinutes, 'min');
}

function stopSnapshotScheduler() {
  if (timer) {
    clearInterval(timer);
    timer = null;
    log.info('[snapshot] scheduler stopped');
  }
}

module.exports = {
  startSnapshotScheduler,
  stopSnapshotScheduler,
  takeSnapshotNow,
  getConfig,
  loadConfig,
  saveConfig,
  MIN_INTERVAL_MINUTES,
  MAX_INTERVAL_MINUTES,
};
