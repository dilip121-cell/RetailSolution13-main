/**
 * prepare-resources.js
 *
 * Called right before `electron-builder`. It:
 *   1. Copies the PyInstaller-built backend from  desktop/dist-backend/rsoln-backend/*
 *      to  desktop/resources/backend/.
 *   2. Verifies MongoDB portable binaries are present at
 *      desktop/resources/mongodb/bin/mongod.exe (the developer downloads
 *      these once from https://www.mongodb.com/try/download/community — see
 *      README-BUILD-WINDOWS.md).
 *   3. Copies the CRA production build from  frontend/build/*  to
 *      desktop/renderer/  and patches its index.html so that
 *      REACT_APP_BACKEND_URL is provided at runtime by preload.js.
 *
 * Failing any step aborts the script — that way electron-builder never
 * ships a broken installer.
 */

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const frontendBuild = path.resolve(root, '..', 'frontend', 'build');
const pyDist = path.resolve(root, 'dist-backend', 'rsoln-backend');
const resBackend = path.resolve(root, 'resources', 'backend');
const resMongo = path.resolve(root, 'resources', 'mongodb', 'bin', 'mongod.exe');
const rendererDir = path.resolve(root, 'renderer');

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function rmDir(p) {
  if (fs.existsSync(p)) fs.rmSync(p, { recursive: true, force: true });
}

// 1) Backend
if (!fs.existsSync(pyDist)) {
  console.error('❌ PyInstaller output not found:', pyDist);
  console.error('   Run:  npm run build:backend  first.');
  process.exit(1);
}
rmDir(resBackend);
copyDir(pyDist, resBackend);
console.log('✅ Copied backend →', resBackend);

// 2) MongoDB
if (!fs.existsSync(resMongo)) {
  console.error('❌ Portable MongoDB missing:', resMongo);
  console.error('   Download the ZIP from https://www.mongodb.com/try/download/community');
  console.error('   Extract  bin/mongod.exe  into  desktop/resources/mongodb/bin/');
  process.exit(1);
}
console.log('✅ MongoDB binary found at', resMongo);

// 3) Frontend renderer
if (!fs.existsSync(frontendBuild)) {
  console.error('❌ React build not found:', frontendBuild);
  console.error('   Run:  npm run build:frontend  first.');
  process.exit(1);
}
rmDir(rendererDir);
copyDir(frontendBuild, rendererDir);

// Patch index.html so the built React app knows to read window.APP_CONFIG.
const idx = path.join(rendererDir, 'index.html');
let html = fs.readFileSync(idx, 'utf8');

// Defensive de-branding — strip any Emergent artifacts that CRA might have
// injected or that a future template change might reintroduce. The desktop
// installer must NEVER show a "Made with Emergent" badge or phone home to
// emergent.sh / posthog on launch (the shopkeeper explicitly asked for a
// clean product).
html = html.replace(/<a[^>]*id=["']emergent-badge["'][\s\S]*?<\/a>/gi, '');
html = html.replace(/<script[^>]*src=["'][^"']*emergent[^"']*["'][^>]*><\/script>/gi, '');
html = html.replace(/<script[^>]*>[\s\S]*?posthog[\s\S]*?<\/script>/gi, '');
html = html.replace(/<meta[^>]*content=["'][^"']*emergent[^"']*["'][^>]*\/?>/gi,
  '<meta name="description" content="Retail Solutions — Business Management System" />');

const shim = `<script>window.APP_CONFIG=window.APP_CONFIG||{backendUrl:"http://127.0.0.1:8001"};</script>`;
if (!html.includes('window.APP_CONFIG')) {
  html = html.replace(/<head[^>]*>/i, (m) => `${m}\n    ${shim}`);
}
fs.writeFileSync(idx, html, 'utf8');
console.log('✅ Copied renderer + injected APP_CONFIG + stripped Emergent branding →', rendererDir);

console.log('🎉 Resources prepared. You can now run:  npm run dist');
