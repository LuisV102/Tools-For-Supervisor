"""Windows MAX_PATH (>260 chars) utilities, UNC caching, and text normalization."""

from __future__ import annotations

import os
import re
import shutil
import sys
from pathlib import Path

WINDOWS_MAX_PATH_THRESHOLD = 240
_ALNUM_STRIP_RE = re.compile(r"[^A-Z0-9]+")
_WIN_DRIVE_RE = re.compile(r"^[A-Za-z]:[\\/]")


def is_windows_path(path_str: str) -> bool:
    return bool(_WIN_DRIVE_RE.match(path_str)) or path_str.startswith("\\\\")


def to_long_path(path_str: str, force_windows_prefix: bool = False) -> str:
    """Convert a path to Windows extended-length format to bypass the 260-char limit.

    - ``C:\\a\\b`` -> ``\\\\?\\C:\\a\\b``
    - ``\\\\server\\share\\a`` -> ``\\\\?\\UNC\\server\\share\\a``
    Leaves POSIX paths unchanged unless ``force_windows_prefix`` is requested for a Windows path.
    """
    if not path_str:
        return path_str
    if path_str.startswith("\\\\?\\"):
        return path_str

    should_prefix = force_windows_prefix or (
        sys.platform == "win32" and (len(path_str) >= WINDOWS_MAX_PATH_THRESHOLD or is_windows_path(path_str))
    )
    if not should_prefix or not is_windows_path(path_str):
        return path_str

    normalized = path_str.replace("/", "\\")
    if normalized.startswith("\\\\"):
        return "\\\\?\\UNC\\" + normalized.lstrip("\\")
    return "\\\\?\\" + normalized


def strip_long_path_prefix(path_str: str) -> str:
    """Restore human-readable path string for UI display and Excel comments."""
    if path_str.startswith("\\\\?\\UNC\\"):
        return "\\\\" + path_str[len("\\\\?\\UNC\\") :]
    if path_str.startswith("\\\\?\\"):
        return path_str[len("\\\\?\\") :]
    return path_str


def normalize_alnum(text: str) -> str:
    """Fast replacement for VBA CleanText(): uppercase ASCII alphanumeric only."""
    return _ALNUM_STRIP_RE.sub("", text.upper())


def resolve_mapped_drive_unc(path_str: str, cache: dict[str, str]) -> str:
    """Resolve mapped Windows drive letters (e.g. U:\\) to UNC once per drive letter."""
    clean = strip_long_path_prefix(path_str)
    if not _WIN_DRIVE_RE.match(clean):
        return clean

    drive = clean[:2].upper()
    if drive in cache:
        unc_root = cache[drive]
        if unc_root:
            return unc_root.rstrip("\\") + clean[2:].replace("/", "\\")
        return clean

    unc_root = ""
    if sys.platform == "win32":
        try:
            import ctypes

            mpr = ctypes.windll.mpr
            buf_size = ctypes.c_uint(1024)
            buf = ctypes.create_unicode_buffer(buf_size.value)
            res = mpr.WNetGetConnectionW(drive, buf, ctypes.byref(buf_size))
            if res == 0 and buf.value:
                unc_root = buf.value.rstrip("\\")
        except OSError:
            unc_root = ""

    cache[drive] = unc_root
    if unc_root:
        return unc_root + clean[2:].replace("/", "\\")
    return clean


def safe_exists(path_str: str) -> bool:
    try:
        return os.path.exists(to_long_path(path_str))
    except OSError:
        return False


def safe_copy2(src: str, dst: str) -> None:
    """Copy a file while safely supporting Windows paths longer than 260 characters."""
    long_src = to_long_path(src)
    long_dst = to_long_path(dst)
    dst_parent = os.path.dirname(long_dst)
    if dst_parent:
        os.makedirs(dst_parent, exist_ok=True)
    shutil.copy2(long_src, long_dst)


def join_display_path(base: str, *parts: str) -> str:
    if is_windows_path(base):
        cleaned = [base.rstrip("\\/")] + [p.strip("\\/") for p in parts if p]
        return "\\".join(cleaned)
    return str(Path(base, *parts))
