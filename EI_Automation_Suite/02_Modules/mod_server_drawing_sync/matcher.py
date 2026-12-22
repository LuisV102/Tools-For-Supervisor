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
_RLM_VARIANT_RE = re.compile(
    r"(?<![A-Z0-9])(RLMK|RLMU|RLM)[\s._-]*0*(\d+)?(?![0-9])",
    re.IGNORECASE,
)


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


def route_revision_slot(
    rev_number: int,
    text: str,
    is_uprev: bool,
    existing_slot_style: str = "RLMK",
) -> tuple[str, int]:
    """Determine target column label and within-revision slot index.

    Handles both numbered headers (``Rev02_RLMK1..N``) and unnumbered headers
    (``Rev02_RLM``), plus ``RevXX_UpRev`` with no hard cap at 3 slots.
    """
    prefix = format_rev_prefix(rev_number)
    if is_uprev:
        return f"{prefix}_UpRev", 99

    matches = list(_RLM_VARIANT_RE.finditer(text))
    if not matches:
        return prefix, 0

    # Prefer the most specific match (with a numeric suffix) closest to the file name.
    numbered = [m for m in matches if m.group(2) is not None]
    chosen = numbered[-1] if numbered else matches[-1]
    base = chosen.group(1).upper()
    num_str = chosen.group(2)

    if num_str:
        slot_num = int(num_str)
        label_base = "RLMK" if existing_slot_style.upper() == "RLMK" and base in {"RLMK", "RLMU"} else base
        return f"{prefix}_{label_base}{slot_num}", slot_num

    label_base = "RLM" if existing_slot_style.upper() == "RLM" else base
    return f"{prefix}_{label_base}", 1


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
            1 if c.is_uprev else 0,
            c.slot_index,
            c.source_modified_iso or "",
        ),
    )
    best.is_latest = True
