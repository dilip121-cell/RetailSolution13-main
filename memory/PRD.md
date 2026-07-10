# Retail Solutions — Product Requirements Document

## Original problem statement
> HELP CONVERT THIS APP INTO A SECURE DESKTOP SOFTWARE, WITH A AUTO SAVE FEATURE,
> ADD A BUTTON IN SETTINGS FOLDER IN SYSTEM TAB WHICH OPENS THE FOLDER WHERE
> THE DATA IS AUTOSAVED. ALSO ADD TIMING SELECTION WHEN THE AUTO SAVE FILL
> HAPPEN. EXPLAIN ME STEP BY STEP, AND ALSO TELL ME HOW TO UPDATE THE INSTALLED
> SOFTWARE WITH LATER UPDATES IS ANY. when i installed earlier same file
> login screen was blank, and also i dont want "made by emergent" in the app
> anywhere

## Target
Windows desktop app (`.exe` NSIS installer, x64), 100 % offline, GitHub
Releases based auto-update.

## Architecture
- **Electron shell** (`desktop/main.js`) spawns two child processes:
  - PyInstaller-frozen FastAPI backend on `127.0.0.1:8001`.
  - Portable MongoDB on `127.0.0.1:27418`, dbpath under
    `%APPDATA%\Retail Solutions\mongodb-data`.
- **React renderer** loaded from `desktop/renderer/index.html`.
  `preload.js` injects `window.APP_CONFIG.backendUrl = "http://127.0.0.1:8001"`
  BEFORE the React bundle runs.
- **electron-updater** points at GitHub Releases; polls every 4 h.
- **snapshot.js** scheduler hits `GET /api/export-all` on the configured
  cadence, writes JSON files to
  `%APPDATA%\Retail Solutions\snapshots\`, prunes to newest N.
- Config file `%APPDATA%\Retail Solutions\snapshot-config.json` persists
  interval + retention across restarts.

## Changes made in this session (2026-01)
- **[FIX] Blank login screen on desktop**: React's `App.js`, `GSTFilingApp.js`,
  `RemindersApp.js`, `PerformanceApp.js`, and `utils/settings.js` all
  previously read `process.env.REACT_APP_BACKEND_URL` (baked in at build
  time as the cloud URL). Now they prefer `window.APP_CONFIG.backendUrl`
  (injected by Electron preload). The cloud fallback still works for the
  regular web preview.
- **[FEATURE] Removed all "Made with Emergent" branding**:
  - `frontend/public/index.html` rewritten — dropped the badge, the
    `assets.emergent.sh` script, the PostHog analytics block, and the
    `emergent.sh` meta description.
  - `desktop/scripts/prepare-resources.js` now defensively strips any
    Emergent artifacts from the built `index.html` before packaging.
- **[FEATURE] Added "1 minute" preset** to Auto-save Schedule dropdown
  (user requested list: 1 / 5 / 15 / 30 min + 1 h).
- **[FIX] Frontend dev server**: replaced `webpack-dev-server@5` with the
  correct `@4.15.2` and dropped the visual-edits craco wrap so the app
  actually serves in the preview.
- **[DOC] Rewrote `desktop/README-BUILD-WINDOWS.md`** with a clean 6-step
  build/publish/update guide covering:
  1. One-time Windows PC prep (Node + Python + Git + portable Mongo).
  2. `npm install` in backend / frontend / desktop.
  3. `npm run dist` → `.exe` installer.
  4. Data folder layout (what's saved where, what survives updates).
  5. Auto-update via GitHub Releases + Personal Access Token.
  6. Publishing new versions (bump `desktop/package.json` version →
     `npm run publish`).

## Features (already implemented before this session)
- ✅ Auto-save scheduler (configurable interval, rolling retention).
- ✅ Settings → System → Desktop App panel with:
  - Auto-save preset dropdown + custom-minutes input.
  - "Take Snapshot Now" button.
  - "Open Data Folder" button (opens `%APPDATA%\Retail Solutions\`).
  - "Open Snapshots Folder" button (opens the `snapshots\` sub-folder).
  - Displays installed version, data path, snapshot path.
- ✅ NSIS installer with desktop + Start-menu shortcuts.
- ✅ Cleanly stops mongod + backend on quit.
- ✅ Final snapshot on before-quit so today's work is never lost.

## Test credentials (as seeded by first launch)
- Admin: `ADMIN`
- Cashier: `CASHIER`
- Purchase: `PO`

Changeable from Settings → System → Login Passwords.

## Backlog / potential next steps
- **P1** — Code-sign the installer (removes the "Windows protected your PC"
  SmartScreen prompt on first install).
- **P2** — In-app "Check for updates now" button in Settings.
- **P2** — Backup to Google Drive / OneDrive from Settings.
- **P3** — Cross-platform build (macOS `.dmg` + Linux AppImage).
- **P3** — Encrypt the local `mongodb-data\` folder using Windows DPAPI.

## How to build the .exe (short version)
```powershell
cd C:\rsoln\desktop
npm run dist
# → release\Retail Solutions Setup 1.0.0.exe
```

## How to push an update to all installed copies
```powershell
# bump version in desktop\package.json (1.0.0 → 1.0.1)
$env:GH_TOKEN="YOUR_GITHUB_TOKEN_HERE"
cd C:\rsoln\desktop
npm run publish
```
Every installed PC picks it up within 4 hours automatically.
