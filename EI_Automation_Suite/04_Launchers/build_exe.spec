# -*- mode: python ; coding: utf-8 -*-
"""
Cấu hình PyInstaller để đóng gói riêng file .exe khi cần phân phối bản Desktop.
Chờ người dùng cung cấp danh sách hiddenimports / datas cụ thể từ các module.
"""

block_cipher = None

a = Analysis(
    ['run_desktop_app.py'],
    pathex=['..'],
    binaries=[],
    datas=[
        ('../03_UI_Frontend', '03_UI_Frontend'),
        ('../00_Docs_&_Config', '00_Docs_&_Config'),
    ],
    hiddenimports=[],
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    win_no_prefer_redirects=False,
    win_private_assemblies=False,
    cipher=block_cipher,
    noarchive=False,
)

pyz = PYZ(a.pure, a.zipped_data, cipher=block_cipher)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name='EI_Automation_Suite',
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=True,
    console=False,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.zipfiles,
    a.datas,
    strip=False,
    upx=True,
    upx_exclude=[],
    name='EI_Automation_Suite',
)
