# Retail Solutions — Windows Desktop App

Turn the Retail Solutions web app into a **standalone `.exe` installer** for
Windows PCs. Runs fully offline, auto-saves your data, and updates itself
when you publish a new version.

---

## What you get after building

1. One installer file — `Retail Solutions Setup 1.0.0.exe` (~200 MB) you can
   copy to any Windows PC by USB / email / download link.
2. **Runs 100 % offline** — the FastAPI backend and MongoDB are both bundled
   inside; the PC never needs internet to use the app.
3. **Auto-save (configurable)** — a full JSON snapshot of your database is
   written to `%APPDATA%\Retail Solutions\snapshots\` on the schedule you
   pick in **Settings → System → Desktop App**. Defaults to every 12 h, the
   last 10 files are kept. Change the schedule any time — new interval
   takes effect immediately and survives restarts / updates.
4. **Open Data Folder button** — from the same panel, one click opens the
   folder in Windows Explorer.
5. **Auto-update** — when you publish a new version to GitHub, every
   installed copy silently downloads it in the background and prompts the
   user to restart. Data folder is **never** touched during upgrades.

---

## Step 1 — Prepare your Windows PC (one time only)

You need **Node.js 18+**, **Python 3.11+**, **Git**, and a copy of the
portable **MongoDB** binary.

1. **Node.js LTS** → <https://nodejs.org/en/download>
2. **Python 3.11** → <https://www.python.org/downloads/windows/>
   *(tick “Add Python to PATH” during install)*
3. **Git** → <https://git-scm.com/download/win>
4. Copy the project onto your PC (for example unzip the Emergent export to
   `C:\rsoln` — the folder must contain `backend\`, `frontend\`, `desktop\`).
5. **Portable MongoDB binary (one-time):**
   - Visit <https://www.mongodb.com/try/download/community>
   - Choose **Version 7.x · Windows x64 · Package: zip**, click Download.
   - Unzip it and copy **only `bin\mongod.exe`** into
     ```
     C:\rsoln\desktop\resources\mongodb\bin\mongod.exe
     ```
     (Create the folders if they don't exist.)

---

## Step 2 — Install dependencies (one time only)

Open **PowerShell** and run each block:

```powershell
# Python backend + PyInstaller
cd C:\rsoln\backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
pip install pyinstaller

# React frontend
npm install -g yarn
cd C:\rsoln\frontend
yarn install

# Electron shell
cd C:\rsoln\desktop
yarn install
```

---

## Step 3 — Build the installer

```powershell
cd C:\rsoln\desktop
npm run dist
```

This one command:
1. Builds the React frontend (`yarn build`).
2. Freezes the Python backend into `rsoln-backend.exe` (PyInstaller).
3. Copies backend + MongoDB + frontend into `resources/`.
4. Strips any leftover Emergent branding from `index.html`.
5. Runs `electron-builder` to produce
   `C:\rsoln\desktop\release\Retail Solutions Setup 1.0.0.exe`.

Double-click that `.exe` — the installer runs, adds a Start-menu shortcut
and desktop icon, and finishes. Launch **Retail Solutions** and log in.

> If Windows shows "Windows protected your PC" on first install — that's
> normal for unsigned installers. Click **More info → Run anyway**. Buying
> a code-signing certificate (~$70/yr) removes the prompt but is optional.

---

## Step 4 — Where your data lives

Everything a shopkeeper types is stored under:

```
%APPDATA%\Retail Solutions\
├── mongodb-data\      ← the local database
├── snapshots\         ← rolling JSON auto-saves (latest 10 by default)
├── uploads\           ← logos, WhatsApp media
└── logs\              ← Electron log — useful for support
```

- **Uninstalling the app does NOT delete this folder.** Data stays put.
- Auto-updates **never touch** this folder. Every future release lands
  next to it, not inside it.
- To open it in Windows Explorer any time: launch the app → Settings →
  System → Desktop App → **“Open Data Folder”**.

**Tell the shopkeeper:** back up `%APPDATA%\Retail Solutions\snapshots\`
to a pen-drive weekly. If the PC ever dies, restoring is 3 steps on the
new PC:

1. Install the app.
2. Open Settings → System → **Recall from File**.
3. Pick the newest `rsoln-YYYYMMDD-HHMMSS.json` from the pen-drive.

---

## Step 5 — Auto-update setup (needed only once, and only if you want
auto-updates)

Auto-update needs a public URL that every installed copy can check for a
new version. GitHub Releases is free and works out of the box.

### 5a. Create the GitHub repo
1. Go to <https://github.com/new>, create a **public** repo (private also
   works but public is simpler).
2. Note its `owner/repo` (e.g. `MJCollection/rsoln-desktop`).

### 5b. Point the app at your repo

Open `desktop\package.json`, find:

```json
"publish": [
  {
    "provider": "github",
    "owner": "REPLACE_WITH_YOUR_GITHUB_USER",
    "repo":  "REPLACE_WITH_YOUR_REPO_NAME",
    "releaseType": "release"
  }
]
```

Replace with your real GitHub `owner` and `repo`. Save.

### 5c. Push your code + create an access token

```powershell
cd C:\rsoln
git init
git remote add origin https://github.com/YOUR_USER/YOUR_REPO.git
git add .
git commit -m "initial commit"
git push -u origin main
```

Then at <https://github.com/settings/tokens/new>:
- Choose **Tokens (classic) → Generate new token**
- Scope: **`repo`** (full)
- Click **Generate**, copy the `your GitHub token` value.

In PowerShell set it for the current session only:

```powershell
$env:GH_TOKEN="YOUR_GITHUB_TOKEN_HERE"
```

### 5d. Publish!

```powershell
cd C:\rsoln\desktop
npm run publish
```

That builds the installer **and** uploads the `.exe` + `latest.yml` to a
new GitHub Release. Every installed copy will pick it up automatically
the next time it starts (or within 4 hours of running).

---

## Step 6 — Releasing a new version later

Whenever you change code and want everyone to receive the new version:

1. Make your code changes.
2. Bump the version in `desktop\package.json` (e.g. `1.0.0` → `1.0.1`).
3. In PowerShell:
   ```powershell
   $env:GH_TOKEN="YOUR_GITHUB_TOKEN_HERE"   # again if new terminal
   cd C:\rsoln\desktop
   npm run publish
   ```

That's it. Existing installs check GitHub Releases every 4 hours; when
they see `1.0.1 > 1.0.0` they download it in the background and show:

> **Retail Solutions 1.0.1 is ready to install.**  
> Your data is safe. The app will restart to finish installing.  
> `[Install now]`  `[Later]`

Clicking Install now restarts into the new build — the shopkeeper's data
(mongodb-data + snapshots + uploads) is untouched.

---

## Auto-save schedule — how the shopkeeper changes it

Inside the running app:

1. Login → click **Settings** app tile.
2. Click the **System** tab.
3. Scroll to the **Desktop App** section.
4. Under **Auto-save Schedule**:
   - Choose a preset — `1 min`, `5 min`, `15 min`, `30 min`, `1 hour`,
     `6 hours`, `12 hours`, `24 hours` — or type a custom value in minutes
     (1 – 10080).
   - Click **Apply**.
   - You can also change **How many snapshots to keep** (default 10).

The chosen interval is written to
`%APPDATA%\Retail Solutions\snapshot-config.json` so it survives restarts
and updates.

Other buttons in the same panel:
- **Take Snapshot Now** — writes a JSON snapshot immediately (useful
  before risky operations).
- **Open Data Folder** — opens `%APPDATA%\Retail Solutions\` in Explorer.
- **Open Snapshots Folder** — opens just the snapshots sub-folder.

---

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Login screen is blank on first install | Fixed in v1.0.0 — the packaged React bundle now reads the local backend URL from `window.APP_CONFIG` injected by the Electron preload. If it still happens, delete `%APPDATA%\Retail Solutions` and reinstall. |
| `Bundled MongoDB binary not found` on launch | You forgot Step 1 #5. Put `mongod.exe` at `desktop\resources\mongodb\bin\mongod.exe`. |
| `Bundled backend binary not found` | Run `npm run build:backend` inside `desktop\` — verify `dist-backend\rsoln-backend\rsoln-backend.exe` exists. |
| App opens then closes immediately | Look at `%APPDATA%\Retail Solutions\logs\main.log` — the Electron log records the exact error. |
| Auto-update never fires | Confirm `desktop\package.json → build.publish.owner/repo` matches your GitHub repo and the release is **Published**, not a Draft. |
| "Windows protected your PC" popup on first install | Normal for unsigned installers. Click **More info → Run anyway**. |
| Snapshot files not appearing | Check `Settings → System → Desktop App` — the interval must be > 0. Also ensure `%APPDATA%\Retail Solutions\snapshots\` isn't marked read-only by antivirus software. |

---

## Security notes

- The app binds MongoDB to `127.0.0.1:27418` and the backend to
  `127.0.0.1:8001` — neither is reachable from the network. Even other
  users on the same PC would need to log in as the same Windows user to
  read the data.
- The desktop bundle **does not phone home** — no PostHog, no analytics,
  no "Made with Emergent" badge (all stripped at build time).
- All passwords (Admin / Cashier / Purchase) are stored in the local
  MongoDB and can be changed any time from Settings → System.
