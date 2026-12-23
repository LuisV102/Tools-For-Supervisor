"""Exact regex revision matcher, RLM/UpRev slot router, and anti-collision logic."""

from __future__ import annotations

import fnmatch
import re

from .indexer import IndexedFile
from .models import DrawingRow, RevisionCell, RulePattern
from .path_utils import normalize_alnum

# Fixes VBA bug where InStr("REV1") mistakenly matched "REV10".
_REV_TOKEN_RE = re.compile(r"(?<![A-Z0-9])REV[\s._-]*0*(\d+)(?![0-9])", re.IGNORECASE)
_DWG_CODE_RE = re.compile(r"([A-Z0-9]+(?:-[A-Z0-9]+)*-DWG-\d+|DWG[\s._-]*\d+)", re.IGNORECASE)
_DWG_SIMPLE_RE = re.compile(r"DWG[\s._-]*0*(\d+)", re.IGNORECASE)
_UPREV_RE = re.compile(r"(?:UP[\s._-]*REV)", re.IGNORECASE)
_RLM_PRESENT_RE = re.compile(r"(?<![A-Z0-9])(RLMK|RLMU|RLM)(?![A-Z0-9])", re.IGNORECASE)
_RLM_FOLDER_SLOT_RE = re.compile(
    r"^(?:0?\d+\.\s*)?(RLMK|RLMU|RLM)[\s._-]*0*([1-9]\d?)(?:[\s._-].*)?$",
    re.IGNORECASE,
)
_RLM_FOLDER_PREFIX_NUM_RE = re.compile(
    r"^0?([1-9]\d?)[\s._-]+(RLMK|RLMU|RLM)(?:[\s._-].*)?$",
    re.IGNORECASE,
)
_RLM_AFTER_RE = re.compile(
    r"(?<![A-Z0-9])(RLMK|RLMU|RLM)([\s._-]*[A-Za-z0-9./-]{0,24})",
    re.IGNORECASE,
)
_RLM_VARIANT_RE = re.compile(
    r"(?<![A-Z0-9])(RLMK|RLMU|RLM)[\s._-]*0*(\d+)?(?![0-9])",
    re.IGNORECASE,
)
_DATE_YYYYMMDD_RE = re.compile(r"^(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?![0-9])")
_DATE_YYYY_MM_DD_RE = re.compile(r"^(?:19|20)\d{2}[-_./](?:0?[1-9]|1[0-2])[-_./](?:0?[1-9]|[12]\d|3[01])(?![0-9])")
_DATE_DDMMMYY_RE = re.compile(
    r"^(?:0?[1-9]|[12]\d|3[01])(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\d{2}(?:\d{2})?(?![A-Z0-9])",
    re.IGNORECASE,
)
_DATE_DD_MM_YY_RE = re.compile(r"^(?:0?[1-9]|[12]\d|3[01])[-_./](?:0?[1-9]|1[0-2])[-_./](?:\d{2}|\d{4})(?![0-9])")
_DATE_DD_MM_RE = re.compile(r"^(?:0?[1-9]|[12]\d|3[01])[-_./](?:0?[1-9]|1[0-2])(?![0-9])")


def extract_drawing_code(full_name: str, discipline: str = "", prefix: str = "") -> str:
    """Extract a discipline-scoped drawing code to prevent ELE/INS collisions.

    Examples:
        "01. F4-PTSC-ELE-DWG-00001-SD_Typical Drawing" -> "ELE-DWG-00001"
        "22. F4-PTSC-SCA-DWG-10009-SD - Instrument"    -> "INS-DWG-10009"
    """
    dept = discipline.strip().upper()
    if prefix:
        norm_prefix = normalize_alnum(prefix)
        if norm_prefix and norm_prefix in normalize_alnum(full_name):
            match_simple = _DWG_SIMPLE_RE.search(full_name)
            if match_simple:
                digits = match_simple.group(0)
                num = re.search(r"\d+", digits)
                if num:
                    return f"{dept}-DWG-{num.group(0)}" if dept else f"DWG-{num.group(0)}"

    match = _DWG_SIMPLE_RE.search(full_name)
    if match:
        raw_digits = re.search(r"\d+", match.group(0))
        if raw_digits:
            code = f"DWG-{raw_digits.group(0)}"
            return f"{dept}-{code}" if dept else code
    return ""


def extract_numeric_dwg_token(dwg_code: str) -> str:
    """Return normalized numeric key like ``DWG00021`` for matching file names."""
    match = _DWG_SIMPLE_RE.search(dwg_code)
    if not match:
        return ""
    raw_digits = re.search(r"\d+", match.group(0))
    return f"DWG{raw_digits.group(0)}" if raw_digits else ""


def parse_revision_number(text: str) -> int | None:
    """Return the highest exact revision number found in ``text`` (unlimited past Rev10)."""
    matches = [int(m.group(1)) for m in _REV_TOKEN_RE.finditer(text)]
    if not matches:
        return None
    return max(matches)


def is_uprev_marker(text: str, rules: list[RulePattern] | None = None) -> bool:
    if _UPREV_RE.search(text):
        return True
    if rules:
        for rule in rules:
            if not rule.enabled or rule.group != "uprev":
                continue
            if rule.is_regex:
                try:
                    if re.search(rule.value, text, re.IGNORECASE):
                        return True
                except re.error:
                    continue
            elif normalize_alnum(rule.value) in normalize_alnum(text):
                return True
    return False


def format_rev_prefix(rev_number: int) -> str:
    return f"Rev{rev_number:02d}"


def detect_date_format_token(after_rlm_raw: str) -> str | None:
    cleaned = re.sub(r"^[\s._-]+", "", after_rlm_raw or "")
    if not cleaned:
        return None
    if _DATE_YYYYMMDD_RE.match(cleaned):
        return "YYYYMMDD"
    if _DATE_YYYY_MM_DD_RE.match(cleaned):
        return "YYYY-MM-DD"
    if _DATE_DDMMMYY_RE.match(cleaned):
        return "DDMMMYY"
    if _DATE_DD_MM_YY_RE.match(cleaned):
        return "DD-MM-YY"
    if _DATE_DD_MM_RE.match(cleaned):
        return "DD-MM"
    return None


def parse_rlm_slot_evidence(full_path_or_rel: str, file_name_input: str | None = None) -> dict[str, object]:
    """Inspect folder segments first, then date-masked filename tokens."""
    norm = (full_path_or_rel or "").replace("\\", "/")
    parts = [p for p in norm.split("/") if p]
    file_name = file_name_input or (parts[-1] if parts else "")
    dir_segments = parts if file_name_input else (parts[:-1] if len(parts) > 1 else [])

    folder_slot: int | None = None
    folder_prefix: str | None = None
    has_rlm = False

    for seg in reversed(dir_segments):
        s = seg.strip()
        if not s:
            continue
        m1 = _RLM_FOLDER_SLOT_RE.match(s)
        if m1:
            has_rlm = True
            n = int(m1.group(2))
            if folder_slot is None and 1 <= n <= 9:
                folder_slot = n
                folder_prefix = m1.group(1).upper()
            continue
        m2 = _RLM_FOLDER_PREFIX_NUM_RE.match(s)
        if m2:
            has_rlm = True
            n = int(m2.group(1))
            if folder_slot is None and 1 <= n <= 9:
                folder_slot = n
                folder_prefix = m2.group(2).upper()
            continue
        pm = _RLM_PRESENT_RE.search(s)
        if pm:
            has_rlm = True
            if folder_prefix is None:
                folder_prefix = pm.group(1).upper()

    file_slot: int | None = None
    file_prefix: str | None = None
    date_format: str | None = None

    fn_stem = re.sub(r"\.[A-Za-z0-9]{2,5}$", "", file_name)
    for match in _RLM_AFTER_RE.finditer(fn_stem):
        has_rlm = True
        pref = match.group(1).upper()
        if file_prefix is None:
            file_prefix = pref
        after = match.group(2) or ""
        det_date = detect_date_format_token(after)
        if det_date:
            date_format = det_date
            continue
        cleaned_after = re.sub(r"^[\s._-]+", "", after)
        slot_match = re.match(r"^0*([1-9]\d?)(?![0-9A-Za-z])", cleaned_after)
        if slot_match:
            n = int(slot_match.group(1))
            if 1 <= n <= 9:
                file_slot = n
                file_prefix = pref

    return {
        "has_rlm": has_rlm,
        "folder_slot": folder_slot,
        "file_slot": file_slot,
        "date_format": date_format,
        "prefix": file_prefix or folder_prefix,
    }


def route_revision_slot(
    rev_number: int,
    text: str,
    is_uprev: bool,
    existing_slot_style: str = "RLMU",
    file_name: str | None = None,
) -> tuple[str, int]:
    """Route any RLM/RLMK/RLMU token into standardized ``RevXX_RLMU1..3``.

    Up-Rev files always stamp directly into slot 3 (``RevXX_RLMU3``) with
    ``is_uprev=True`` so UI/Excel display ``*`` next to the date.
    """
    prefix = format_rev_prefix(rev_number)
    if is_uprev:
        return f"{prefix}_RLMU3", 3

    ev = parse_rlm_slot_evidence(text, file_name)
    if not ev["has_rlm"]:
        return prefix, 0

    raw_slot = ev["folder_slot"] if ev["folder_slot"] is not None else (ev["file_slot"] if ev["file_slot"] is not None else 1)
    clamped = max(1, min(3, int(raw_slot)))
    return f"{prefix}_RLMU{clamped}", clamped


def _cell_sort_key(cell: RevisionCell) -> tuple[str, str]:
    return (cell.source_modified_iso or "", cell.file_name or cell.full_path or "")


def _finalize_cell(
    cell: RevisionCell,
    rev_number: int,
    slot_index: int,
    is_uprev: bool,
    candidate_count: int | None = None,
    merged_from_count: int | None = None,
    stamped_over: bool | None = None,
    overwritten_file_name: str | None = None,
) -> RevisionCell:
    prefix = format_rev_prefix(rev_number)
    slot_label = prefix if slot_index == 0 else f"{prefix}_RLMU{slot_index}"
    origin_label = cell.origin_label or cell.slot_label
    return RevisionCell(
        key=f"{rev_number:02d}:{slot_index}:{slot_label}",
        rev_number=rev_number,
        slot_label=slot_label,
        slot_index=slot_index,
        date=cell.date,
        full_path=cell.full_path,
        file_name=cell.file_name,
        is_uprev=is_uprev,
        is_latest=False,
        source_modified_iso=cell.source_modified_iso,
        candidate_count=candidate_count,
        merged_from_count=merged_from_count,
        stamped_over=stamped_over if stamped_over is not None else cell.stamped_over,
        overwritten_file_name=overwritten_file_name if overwritten_file_name is not None else cell.overwritten_file_name,
        origin_label=origin_label if origin_label != slot_label else cell.origin_label,
    )


def resolve_drawing_row_cells(raw_candidates: list[RevisionCell]) -> list[RevisionCell]:
    """Resolve all files per ``(row, rev)`` into clean ``RevXX`` / ``RLMU1..3`` (with ``UpRev`` -> ``RLMU3 *``)."""
    if not raw_candidates:
        return []

    by_rev: dict[int, list[RevisionCell]] = {}
    for c in raw_candidates:
        by_rev.setdefault(c.rev_number, []).append(c)

    resolved: list[RevisionCell] = []
    for rev_num, rev_items in by_rev.items():
        base_items: list[RevisionCell] = []
        uprev_items: list[RevisionCell] = []
        rlm_items: list[tuple[RevisionCell, dict[str, object]]] = []

        for item in rev_items:
            hint = item.full_path or item.file_name or item.slot_label
            ev = parse_rlm_slot_evidence(hint, item.file_name or None)
            is_up = (
                item.is_uprev
                or bool(_UPREV_RE.search(item.slot_label or ""))
                or bool(_UPREV_RE.search(item.file_name or ""))
                or bool(_UPREV_RE.search(item.full_path or ""))
            )
            if is_up:
                uprev_items.append(item)
                continue

            legacy_rlm = "RLM" in (item.slot_label or "").upper()
            if ev["has_rlm"] or legacy_rlm:
                if ev["folder_slot"] is None and ev["file_slot"] is None and ev["date_format"] is None:
                    m_lbl = re.search(r"(?:RLMK|RLMU|RLM)0*([1-9])(?![0-9])", item.slot_label or "", re.IGNORECASE)
                    if m_lbl:
                        ev["file_slot"] = int(m_lbl.group(1))
                ev["has_rlm"] = True
                rlm_items.append((item, ev))
            else:
                base_items.append(item)

        if base_items:
            winner = max(base_items, key=_cell_sort_key)
            resolved.append(
                _finalize_cell(
                    winner,
                    rev_num,
                    0,
                    False,
                    candidate_count=len(base_items) if len(base_items) > 1 else None,
                )
            )

        reg_by_slot: dict[int, RevisionCell] = {}
        has_folder_num = any(ev["folder_slot"] is not None for _, ev in rlm_items)
        has_unnum = any(ev["folder_slot"] is None and ev["file_slot"] is None for _, ev in rlm_items)
        has_date = any(ev["date_format"] is not None for _, ev in rlm_items)
        has_gt3 = any(
            int(ev["folder_slot"] if ev["folder_slot"] is not None else (ev["file_slot"] if ev["file_slot"] is not None else 1)) > 3
            for _, ev in rlm_items
        )

        slot_groups: dict[int, list[RevisionCell]] = {}
        if has_folder_num:
            for item, ev in rlm_items:
                s = int(ev["folder_slot"] if ev["folder_slot"] is not None else (ev["file_slot"] if ev["file_slot"] is not None else 1))
                slot_groups.setdefault(s, []).append(item)
        elif not has_unnum and not has_date and not has_gt3:
            for item, ev in rlm_items:
                s = int(ev["file_slot"] if ev["file_slot"] is not None else 1)
                slot_groups.setdefault(s, []).append(item)

        use_explicit = (
            (has_folder_num or (not has_unnum and not has_date and not has_gt3))
            and bool(slot_groups)
            and all(1 <= k <= 3 for k in slot_groups.keys())
        )

        if use_explicit:
            for slot_idx, grp in slot_groups.items():
                winner = max(grp, key=_cell_sort_key)
                reg_by_slot[slot_idx] = _finalize_cell(
                    winner,
                    rev_num,
                    slot_idx,
                    False,
                    candidate_count=len(grp) if len(grp) > 1 else None,
                )
        elif rlm_items:
            sorted_asc = sorted((item for item, _ in rlm_items), key=_cell_sort_key)
            total_cnt = len(sorted_asc)
            kept = sorted_asc[-3:] if total_cnt > 3 else sorted_asc
            merged_from = total_cnt if total_cnt > 3 else None
            for idx, item in enumerate(kept, start=1):
                reg_by_slot[idx] = _finalize_cell(
                    item,
                    rev_num,
                    idx,
                    False,
                    candidate_count=total_cnt if total_cnt > 3 else None,
                    merged_from_count=merged_from,
                )

        if uprev_items:
            winner = max(uprev_items, key=_cell_sort_key)
            prev3 = reg_by_slot.get(3)
            prev_cnt = (prev3.candidate_count or 1) if prev3 else 0
            reg_by_slot[3] = _finalize_cell(
                winner,
                rev_num,
                3,
                True,
                candidate_count=(len(uprev_items) + prev_cnt) if (len(uprev_items) + prev_cnt > 1) else None,
                stamped_over=True,
                overwritten_file_name=prev3.file_name if prev3 else None,
            )

        resolved.extend(reg_by_slot.values())

    resolved.sort(key=lambda c: (c.rev_number, c.slot_index, c.slot_label))
    recompute_latest_flags(resolved)
    return resolved


def _matches_rule(rule: RulePattern, name: str, path_text: str) -> bool:
    raw = rule.value.strip()
    if not raw:
        return False
    if rule.is_regex:
        try:
            return bool(re.search(raw, name, re.IGNORECASE) or re.search(raw, path_text, re.IGNORECASE))
        except re.error:
            return False

    if "*" in raw or "?" in raw:
        pattern = f"*{raw.upper()}*"
        return fnmatch.fnmatch(name.upper(), pattern) or fnmatch.fnmatch(path_text.upper(), pattern)

    norm_rule = normalize_alnum(raw)
    return bool(norm_rule) and (
        norm_rule in normalize_alnum(name) or norm_rule in normalize_alnum(path_text)
    )


def file_belongs_to_row(file_entry: IndexedFile, row: DrawingRow) -> bool:
    """Guarantee a file inside a shared IFC folder belongs to the target drawing."""
    if row.dwg_code:
        token = extract_numeric_dwg_token(row.dwg_code)
        if token:
            norm_name = normalize_alnum(file_entry.name)
            norm_path = normalize_alnum(file_entry.relative_path)
            if token not in norm_name and token not in norm_path:
                return False
            # If the file explicitly mentions another discipline prefix, reject it.
            match_full = _DWG_CODE_RE.search(file_entry.name)
            if match_full and row.discipline:
                upper_full = match_full.group(0).upper()
                if row.discipline == "ELE" and ("-SCA-" in upper_full or "-INS-" in upper_full):
                    return False
                if row.discipline == "INS" and "-ELE-" in upper_full:
                    return False
            return True

    # Non-DWG drawing fallback (e.g. Cable Schedule): match top folder identity.
    return normalize_alnum(file_entry.top_folder) == normalize_alnum(row.folder_name)


def is_file_eligible(file_entry: IndexedFile, rules: list[RulePattern]) -> bool:
    """3-layer validation mirroring V31 rules with structured rule groups."""
    active_rules = [r for r in rules if r.enabled]
    must_rules = [r for r in active_rules if r.group == "must_have"]
    inc_rules = [r for r in active_rules if r.group == "include"]

    if must_rules and any(_matches_rule(r, file_entry.name, file_entry.relative_path) for r in must_rules):
        return True
    if not must_rules and not inc_rules:
        return True
    if inc_rules and any(_matches_rule(r, file_entry.name, file_entry.relative_path) for r in inc_rules):
        return True

    # Safe fallback: accept files that explicitly carry revision or RLM tokens.
    upper_name = file_entry.name.upper()
    return bool(
        _REV_TOKEN_RE.search(upper_name)
        or _RLM_VARIANT_RE.search(upper_name)
        or _DWG_SIMPLE_RE.search(upper_name)
    )


def should_replace_cell(existing: RevisionCell | None, incoming: RevisionCell) -> bool:
    """Preserve UpRev privilege: regular files must never overwrite an UpRev cell."""
    if existing is None:
        return True
    if existing.is_uprev and not incoming.is_uprev:
        return False
    return existing.full_path != incoming.full_path or existing.date != incoming.date


def recompute_latest_flags(cells: list[RevisionCell]) -> None:
    """Mark exactly one cell as latest (Yellow in Excel), all others older (Green)."""
    if not cells:
        return
    for cell in cells:
        cell.is_latest = False

    best = max(
        cells,
        key=lambda c: (
            c.rev_number,
            c.slot_index,
            1 if c.is_uprev else 0,
            c.source_modified_iso or "",
        ),
    )
    best.is_latest = True
