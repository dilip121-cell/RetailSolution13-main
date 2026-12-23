/**
 * Child-process manager for the bundled MongoDB and FastAPI backend.
 *
 * All persistent user data (Mongo dbpath, JSON snapshots, logs) lives under
 * app.getPath('userData') which on Windows is
 *   %APPDATA%\Retail Solutions
 * — this is per-user, survives app upgrades and does NOT require admin.
 */

const { app } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const http = require('http');
const log = require('electron-log');

let mongoProc = null;
let backendProc = null;

function isPackaged() {
  return app.isPackaged;
}

function resourcesDir() {
  // In dev: /app/desktop/resources
  // Packaged: <install>/resources (electron-builder extraResources)
  return isPackaged()
    ? process.resourcesPath
    : path.join(__dirname, 'resources');
}

function userDataDir() {
  const p = app.getPath('userData');
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  return p;
}

function getSnapshotDir() {
  const p = path.join(userDataDir(), 'snapshots');
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  return p;
}

function getMongoDbPath() {
  const p = path.join(userDataDir(), 'mongodb-data');
  if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  return p;
}

function getMongoLogPath() {
  return path.join(userDataDir(), 'mongod.log');
}

const MONGO_PORT = 27418; // uncommon port so we don't clash with a shopkeeper's other MongoDB.

function startMongo() {
  return new Promise((resolve, reject) => {
    const mongoBin = path.join(resourcesDir(), 'mongodb', 'bin', 'mongod.exe');
    if (!fs.existsSync(mongoBin)) {
      return reject(new Error('Bundled MongoDB binary not found: ' + mongoBin));
    }
    const args = [
      '--dbpath', getMongoDbPath(),
      '--port', String(MONGO_PORT),
      '--bind_ip', '127.0.0.1',
      '--logpath', getMongoLogPath(),
      '--logappend',
      '--quiet',
    ];
    log.info('Spawning mongod:', mongoBin, args.join(' '));
    let mongoStdErr = '';
    let mongoStdOut = '';
    let earlyExitCode = null;
    mongoProc = spawn(mongoBin, args, { windowsHide: true });
    mongoProc.stdout && mongoProc.stdout.on('data', (d) => { mongoStdOut += d.toString(); });
    mongoProc.stderr && mongoProc.stderr.on('data', (d) => { mongoStdErr += d.toString(); });
    mongoProc.on('exit', (code) => {
      earlyExitCode = code;
      log.warn('mongod exited with code', code);
    });
    mongoProc.on('error', (err) => {
      log.error('mongod spawn error', err);
    });

    function tailLogFile() {
      try {
        const txt = fs.readFileSync(getMongoLogPath(), 'utf8');
        const lines = txt.trim().split(/\r?\n/);
        return lines.slice(-25).join('\n');
      } catch (e) {
        return '(mongod.log not readable — mongod may have failed before writing any log)';
      }
    }

    // Poll TCP until Mongo is listening.
    const started = Date.now();
    const net = require('net');
    (function tryConnect() {
      const s = new net.Socket();
      s.setTimeout(600);
      s.once('connect', () => { s.destroy(); resolve(); });
      s.once('error', () => {
        s.destroy();
        if (earlyExitCode !== null) {
          // Process already died — abort quickly with the reason.
          return reject(new Error(
            `MongoDB exited immediately (code ${earlyExitCode}).\n\n` +
            `Path: ${mongoBin}\n\n` +
            `stderr:\n${mongoStdErr.trim() || '(empty)'}\n\n` +
            `stdout:\n${mongoStdOut.trim() || '(empty)'}\n\n` +
            `Last lines of mongod.log:\n${tailLogFile()}`
          ));
        }
        if (Date.now() - started > 30000) {
          return reject(new Error(
            `MongoDB failed to start in 30 s.\n\n` +
            `Path: ${mongoBin}\n` +
            `DB path: ${getMongoDbPath()}\n` +
            `Port: ${MONGO_PORT}\n\n` +
            `stderr:\n${mongoStdErr.trim() || '(empty)'}\n\n` +
            `Last lines of mongod.log:\n${tailLogFile()}`
          ));
        }
        setTimeout(tryConnect, 400);
      });
      s.once('timeout', () => { s.destroy(); setTimeout(tryConnect, 400); });
      s.connect(MONGO_PORT, '127.0.0.1');
    })();
  });
}

function startBackend(port) {
  return new Promise((resolve, reject) => {
    const exe = path.join(resourcesDir(), 'backend', 'rsoln-backend.exe');
    if (!fs.existsSync(exe)) {
      return reject(new Error('Bundled backend binary not found: ' + exe));
    }
    const env = {
      ...process.env,
      MONGO_URL: `mongodb://127.0.0.1:${MONGO_PORT}`,
      DB_NAME: 'rsoln_db',
      CORS_ORIGINS: '*',
      RSOLN_HOST: '127.0.0.1',
      RSOLN_PORT: String(port),
      // Where uploaded files (bill assets, logos) live between updates:
      RSOLN_UPLOADS_DIR: path.join(userDataDir(), 'uploads'),
    };
    if (!fs.existsSync(env.RSOLN_UPLOADS_DIR)) {
      fs.mkdirSync(env.RSOLN_UPLOADS_DIR, { recursive: true });
    }
    log.info('Spawning backend:', exe, 'on port', port);
    backendProc = spawn(exe, [], { env, windowsHide: true });
    backendProc.stdout.on('data', (d) => log.info('[backend]', d.toString().trim()));
    backendProc.stderr.on('data', (d) => log.warn('[backend]', d.toString().trim()));
    backendProc.on('exit', (code) => log.warn('backend exited with code', code));
    backendProc.on('error', (err) => {
      log.error('backend spawn error', err);
      reject(err);
    });
    // Resolve immediately — waitForBackend does the actual health-check.
    setTimeout(resolve, 200);
  });
}

function waitForBackend(port, timeoutSec = 30) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    (function ping() {
      const req = http.get(
        { host: '127.0.0.1', port, path: '/api/app-settings', timeout: 1500,
          headers: { 'X-RS-Token': process.env.RSOLN_API_TOKEN || '' } },
        (res) => {
          if (res.statusCode && res.statusCode < 500) {
            res.resume();
            return resolve();
          }
          res.resume();
          retry();
        }
      );
      req.on('error', retry);
      req.on('timeout', () => { req.destroy(); retry(); });
      function retry() {
        if ((Date.now() - started) / 1000 > timeoutSec) {
          return reject(new Error(`Backend didn't respond within ${timeoutSec}s`));
        }
        setTimeout(ping, 500);
      }
    })();
  });
}

function stopAll() {
  try {
    if (backendProc && !backendProc.killed) {
      backendProc.kill();
      log.info('backend killed');
    }
  } catch (e) { log.warn(e); }
  try {
    if (mongoProc && !mongoProc.killed) {
      mongoProc.kill();
      log.info('mongod killed');
    }
  } catch (e) { log.warn(e); }
}

module.exports = {
  startMongo,
  startBackend,
  waitForBackend,
  stopAll,
  getSnapshotDir,
  userDataDir,
  resourcesDir,
};
