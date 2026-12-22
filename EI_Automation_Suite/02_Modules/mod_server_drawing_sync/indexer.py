"""Single-pass filesystem indexer replacing O(N * M) per-row VBA recursion."""

from __future__ import annotations

import os
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone

from .models import RulePattern
from .path_utils import (
    normalize_alnum,
    resolve_mapped_drive_unc,
    strip_long_path_prefix,
    to_long_path,
)

LONG_PATH_WARNING_LEN = 260


@dataclass
class IndexedFile:
    name: str
    full_path: str
    display_path: str
    relative_path: str
    top_folder: str
    mtime_iso: str
    date_ddmmyy: str
    size_bytes: int
    is_long_path: bool


@dataclass
class IndexedRoot:
    root_path: str
    reachable: bool
    top_folders: list[str] = field(default_factory=list)
    files: list[IndexedFile] = field(default_factory=list)
    folder_names_seen: list[str] = field(default_factory=list)
    skipped_excluded: int = 0
    long_paths_handled: int = 0
    elapsed_ms: int = 0
    error_message: str = ""


def _compile_exclusion_matchers(rules: list[RulePattern]) -> list[tuple[bool, re.Pattern[str] | str]]:
    matchers: list[tuple[bool, re.Pattern[str] | str]] = []
    for rule in rules:
        if not rule.enabled or rule.group != "exclude":
            continue
        raw = rule.value.strip()
        if not raw:
            continue
        if rule.is_regex:
            try:
                matchers.append((True, re.compile(raw, re.IGNORECASE)))
            except re.error:
                continue
        else:
            norm = normalize_alnum(raw)
            if norm:
                matchers.append((False, norm))
    return matchers


def _is_excluded(name: str, full_path: str, matchers: list[tuple[bool, re.Pattern[str] | str]]) -> bool:
    norm_name = normalize_alnum(name)
    norm_path = normalize_alnum(full_path)
    for is_regex, matcher in matchers:
        if is_regex:
            assert isinstance(matcher, re.Pattern)
            if matcher.search(name) or matcher.search(full_path):
                return True
        else:
            assert isinstance(matcher, str)
            if matcher in norm_name or matcher in norm_path:
                return True
    return False


def index_discipline_root(
    root_path: str,
    extensions: list[str],
    issue_keywords: list[str],
    rules: list[RulePattern],
    unc_cache: dict[str, str] | None = None,
) -> IndexedRoot:
    """Walk ``root_path`` exactly once using os.scandir with long-path support.

    Prunes excluded directories early and collects files located inside any
    ancestor folder matching ``issue_keywords`` (default: ``["IFC"]``).
    If ``issue_keywords`` is empty, indexes all matching files under the root.
    """
    started = time.perf_counter()
    cache = unc_cache if unc_cache is not None else {}
    long_root = to_long_path(root_path)
    if not os.path.isdir(long_root):
        return IndexedRoot(
            root_path=root_path,
            reachable=False,
            elapsed_ms=int((time.perf_counter() - started) * 1000),
            error_message=f"Không truy cập được đường dẫn: {root_path}",
        )

    ext_set = {f".{e.lower().lstrip('.')}" for e in extensions if e.strip()}
    issue_norms = [normalize_alnum(k) for k in issue_keywords if k.strip()]
    exc_matchers = _compile_exclusion_matchers(rules)

    result = IndexedRoot(root_path=root_path, reachable=True)
    # Resolve root UNC mapping once instead of per file.
    unc_root = resolve_mapped_drive_unc(root_path, cache).rstrip("\\/")

    try:
        with os.scandir(long_root) as top_iter:
            top_entries = sorted(top_iter, key=lambda e: e.name.lower())
    except OSError as exc:
        result.reachable = False
        result.error_message = str(exc)
        result.elapsed_ms = int((time.perf_counter() - started) * 1000)
        return result

    for top_entry in top_entries:
        if top_entry.name.startswith("~$"):
            continue
        try:
            is_dir = top_entry.is_dir(follow_symlinks=False)
        except OSError:
            continue
        if not is_dir:
            continue
        if _is_excluded(top_entry.name, top_entry.path, exc_matchers):
            result.skipped_excluded += 1
            continue

        top_name = top_entry.name
        result.top_folders.append(top_name)
        result.folder_names_seen.append(top_name)

        top_matches_issue = (not issue_norms) or any(
            k in normalize_alnum(top_name) for k in issue_norms
        )
        stack: list[tuple[str, bool, str]] = [(top_entry.path, top_matches_issue, top_name)]

        while stack:
            current_dir, in_issue_tree, rel_dir = stack.pop()
            try:
                with os.scandir(current_dir) as it:
                    entries = list(it)
            except OSError:
                continue

            for entry in entries:
                entry_name = entry.name
                if entry_name.startswith("~$"):
                    continue
                if _is_excluded(entry_name, entry.path, exc_matchers):
                    result.skipped_excluded += 1
                    continue

                rel_item = f"{rel_dir}/{entry_name}"
                try:
                    entry_is_dir = entry.is_dir(follow_symlinks=False)
                except OSError:
                    continue

                if entry_is_dir:
                    result.folder_names_seen.append(entry_name)
                    next_in_issue = in_issue_tree or any(
                        k in normalize_alnum(entry_name) for k in issue_norms
                    )
                    stack.append((entry.path, next_in_issue, rel_item))
                    continue

                if not in_issue_tree:
                    continue

                _, ext = os.path.splitext(entry_name)
                if ext_set and ext.lower() not in ext_set:
                    continue

                try:
                    stat = entry.stat(follow_symlinks=False)
                except OSError:
                    continue

                plain_path = strip_long_path_prefix(entry.path)
                is_long = len(plain_path) >= LONG_PATH_WARNING_LEN
                if is_long:
                    result.long_paths_handled += 1

                if unc_root and unc_root != strip_long_path_prefix(root_path).rstrip("\\/"):
                    display_path = unc_root + "\\" + rel_item.replace("/", "\\")
                else:
                    display_path = plain_path

                dt = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc)
                result.files.append(
                    IndexedFile(
                        name=entry_name,
                        full_path=plain_path,
                        display_path=display_path,
                        relative_path=rel_item,
                        top_folder=top_name,
                        mtime_iso=dt.isoformat(),
                        date_ddmmyy=dt.strftime("%d-%m-%y"),
                        size_bytes=stat.st_size,
                        is_long_path=is_long,
                    )
                )

    result.elapsed_ms = int((time.perf_counter() - started) * 1000)
    return result
