# Desktop App Icons — R&S RETAIL SOLUTION

Pre-generated icon set from the RS monogram. Use whichever variant matches your packaging tool / target OS.

## Three visual variants

| Variant | When to use |
|---|---|
| `icon-transparent-*` | Monogram alone on a fully transparent background. Best when the OS / installer draws its own backdrop. |
| `icon-light-*`       | Rounded-square white-to-blue gradient backdrop with the monogram centred. Looks polished on macOS Dock + Windows desktop / Start menu. **Recommended default.** |
| `icon-dark-*`        | Deep-navy gradient backdrop with subtle inner glow. Great for dark dock / taskbar setups. |

All variants are pre-rendered at: **16 · 24 · 32 · 48 · 64 · 96 · 128 · 192 · 256 · 512 · 1024 px**.

## Windows installers (Electron / Tauri / Squirrel / Inno Setup / NSIS)
- `app-icon.ico`             — multi-resolution ICO (16/24/32/48/64/128/256) with the light backdrop
- `app-icon-transparent.ico` — same, transparent backdrop

Point the installer's `icon` field at `app-icon.ico`.

## macOS (Electron / Tauri)
The build tools want an `.icns` bundle. Generate it from the **1024 px** PNG on a macOS machine:

```sh
mkdir RSolution.iconset
sips -z 16 16     icon-light-1024.png --out RSolution.iconset/icon_16x16.png
sips -z 32 32     icon-light-1024.png --out RSolution.iconset/icon_16x16@2x.png
sips -z 32 32     icon-light-1024.png --out RSolution.iconset/icon_32x32.png
sips -z 64 64     icon-light-1024.png --out RSolution.iconset/icon_32x32@2x.png
sips -z 128 128   icon-light-1024.png --out RSolution.iconset/icon_128x128.png
sips -z 256 256   icon-light-1024.png --out RSolution.iconset/icon_128x128@2x.png
sips -z 256 256   icon-light-1024.png --out RSolution.iconset/icon_256x256.png
sips -z 512 512   icon-light-1024.png --out RSolution.iconset/icon_256x256@2x.png
sips -z 512 512   icon-light-1024.png --out RSolution.iconset/icon_512x512.png
cp                icon-light-1024.png      RSolution.iconset/icon_512x512@2x.png
iconutil -c icns RSolution.iconset
```

Result: `RSolution.icns`.

## Linux / Electron / Tauri / Snap / AppImage
Use `icon-light-512.png` (or `icon-transparent-512.png` if the system places its own backdrop).

## Browser favicon
The `/favicon.png` and `/favicon.ico` in `/app/frontend/public/` already use the light variant.

## Tauri `tauri.conf.json` snippet
```json
"bundle": {
  "icon": [
    "icons/icon-light-32.png",
    "icons/icon-light-128.png",
    "icons/icon-light-256.png",
    "icons/icon-light-512.png",
    "icons/app-icon.ico"
  ]
}
```

## Electron `package.json` snippet
```json
"build": {
  "appId": "com.rs.retailsolution",
  "productName": "Retail Solution",
  "win":   { "icon": "frontend/public/icons/app-icon.ico" },
  "mac":   { "icon": "frontend/public/icons/RSolution.icns" },
  "linux": { "icon": "frontend/public/icons/icon-light-512.png" }
}
```
