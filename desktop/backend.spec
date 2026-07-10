# -*- mode: python ; coding: utf-8 -*-
# PyInstaller spec for the bundled Retail Solutions FastAPI backend.
#
# Run from Windows (inside a Python venv with backend deps installed):
#
#     cd desktop
#     pip install pyinstaller
#     pip install -r ..\backend\requirements.txt
#     pyinstaller --clean --noconfirm backend.spec
#
# Output: desktop\dist-backend\rsoln-backend\rsoln-backend.exe (one-folder
# build). The whole folder is copied into desktop/resources/backend by
# scripts/prepare-resources.js just before electron-builder packages it.

from PyInstaller.utils.hooks import collect_submodules, collect_data_files
import os

BACKEND_DIR = os.path.join(os.path.dirname(os.path.abspath(SPEC)), '..', 'backend')

hiddenimports = []
hiddenimports += collect_submodules('uvicorn')
hiddenimports += collect_submodules('fastapi')
hiddenimports += collect_submodules('motor')
hiddenimports += collect_submodules('pymongo')
hiddenimports += collect_submodules('pydantic')
hiddenimports += collect_submodules('email_validator')
hiddenimports += [
    'uvicorn.logging',
    'uvicorn.loops',
    'uvicorn.loops.auto',
    'uvicorn.loops.asyncio',
    'uvicorn.protocols',
    'uvicorn.protocols.http',
    'uvicorn.protocols.http.auto',
    'uvicorn.protocols.http.h11_impl',
    'uvicorn.protocols.websockets',
    'uvicorn.protocols.websockets.auto',
    'uvicorn.lifespan',
    'uvicorn.lifespan.on',
    'anyio._backends._asyncio',
    'passlib.handlers.bcrypt',
]

datas = []
datas += collect_data_files('pymongo')

a = Analysis(
    [os.path.join(BACKEND_DIR, 'server.py')],
    pathex=[BACKEND_DIR],
    binaries=[],
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=['tkinter', 'matplotlib', 'notebook', 'IPython', 'jupyter'],
    noarchive=False,
)
pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='rsoln-backend',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
    disable_windowed_traceback=False,
    argv_emulation=False,
    target_arch=None,
    codesign_identity=None,
    entitlements_file=None,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='rsoln-backend',
)
