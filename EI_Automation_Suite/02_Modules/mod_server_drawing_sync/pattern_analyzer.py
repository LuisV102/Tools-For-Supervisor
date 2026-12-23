"""Automatic designer folder/file naming pattern analyzer generating reviewable suggestions."""

from __future__ import annotations

import hashlib
import re
from collections import defaultdict

from datetime import datetime, timezone
from .indexer import IndexedRoot
from .matcher import parse_rlm_slot_evidence
from .models import DisciplineConfig, DrawingRow, PatternSuggestion, RuleGroup
from .path_utils import normalize_alnum

_REV_STYLE_RE = re.compile(r"(?:^|[\s._-])((?:\d+\.?\s*)?REV[\s._-]*\d+)(?=$|[\s._-])", re.IGNORECASE)
_RLM_STYLE_RE = re.compile(
    r"(?:^|[\s._-])((?:0?\d+\.?\s*)?(?:RLMK|RLMU|RLM)(?:[\s._-]*(?:UP[\s._-]*REV|\d{1,2}))?)(?=$|[\s._-])",
    re.IGNORECASE,
)
_UPREV_STYLE_RE = re.compile(r"(UP[\s._-]*REV)", re.IGNORECASE)
_PREFIX_TOKEN_RE = re.compile(r"([A-Z0-9]{2,}(?:-[A-Z0-9]{2,})+)", re.IGNORECASE)

_EXCLUSION_HINTS = [
    ("Check List", "Thường là bảng kiểm nội bộ, không phải bản vẽ phát hành."),
    ("Checklist", "Thường là tệp checklist cần loại trừ khỏi danh sách bản vẽ."),
    ("Transmittal", "Thường là phiếu giao nhận hồ sơ."),
    ("Comment Sheet", "Thường là bảng phản hồi nhận xét, không phải bản vẽ."),
    ("Superseded", "Thư mục lưu trữ phiên bản cũ đã bị thay thế."),
    ("Backup", "Thư mục sao lưu tạm."),
]


def _make_id(discipline: str, group: RuleGroup, pattern: str) -> str:
    digest = hashlib.sha1(f"{discipline}|{group}|{pattern.lower()}".encode("utf-8")).hexdigest()[:10]
    return f"sug_{discipline.lower()}_{digest}"


def _normalize_rev_template(raw: str) -> str:
    """Turn concrete tokens like ``02. Rev.03`` into reusable templates like ``0?. Rev.0?``."""
    return re.sub(r"\d", "?", raw.strip())


def _normalize_rlm_template(raw: str) -> str:
    token = raw.strip()
    token = re.sub(r"\d+", "*", token)
    return token


def analyze_naming_patterns(
    roots: list[IndexedRoot],
    discipline: DisciplineConfig,
) -> list[PatternSuggestion]:
    """Inspect indexed folder and file names and propose candidate rules for review."""
    existing_norms = {
        (rule.group, normalize_alnum(rule.value))
        for rule in discipline.rules
        if rule.value.strip()
    }
    existing_raws = {
        (rule.group, rule.value.strip().lower())
        for rule in discipline.rules
        if rule.value.strip()
    }

    buckets: dict[tuple[RuleGroup, str, bool, str], dict[str, object]] = defaultdict(
        lambda: {"count": 0, "samples": []}
    )

    def add_candidate(group: RuleGroup, pattern: str, sample: str, reason: str, is_regex: bool = False) -> None:
        cleaned = pattern.strip()
        if not cleaned:
            return
        if (group, cleaned.lower()) in existing_raws or (group, normalize_alnum(cleaned)) in existing_norms:
            return
        key = (group, cleaned, is_regex, reason)
        bucket = buckets[key]
        bucket["count"] = int(bucket["count"]) + 1  # type: ignore[arg-type]
        samples = bucket["samples"]
        assert isinstance(samples, list)
        if sample not in samples and len(samples) < 3:
            samples.append(sample)

    for root in roots:
        if not root.reachable:
            continue

        all_names: list[tuple[str, str]] = []
        for folder in root.folder_names_seen:
            all_names.append((folder, folder))
        for fl in root.files:
            all_names.append((fl.name, fl.relative_path))

        for name, sample in all_names:
            for match in _REV_STYLE_RE.finditer(name):
                template = _normalize_rev_template(match.group(1))
                add_candidate(
                    "include",
                    template,
                    sample,
                    "Phát hiện cấu trúc thư mục/file Revision lặp lại từ dữ liệu thiết kế.",
                )

            for match in _RLM_STYLE_RE.finditer(name):
                raw_rlm = match.group(1)
                if "UP" in raw_rlm.upper() and "REV" in raw_rlm.upper():
                    add_candidate(
                        "uprev",
                        raw_rlm.strip(),
                        sample,
                        "Phát hiện biến thể Up-Rev (sẽ tự đè tem vào vị trí RLMU3 *).",
                    )
                else:
                    ev = parse_rlm_slot_evidence(sample, name)
                    if ev["date_format"]:
                        add_candidate(
                            "include",
                            re.sub(r"\d+.*$", "", raw_rlm.strip()),
                            sample,
                            f"Phát hiện file gắn ngày ({ev['date_format']}) sau RLM/RLMK/RLMU — đã bỏ qua số ngày khi xếp RLMU 1, 2, 3.",
                        )
                    else:
                        add_candidate(
                            "include",
                            _normalize_rlm_template(raw_rlm),
                            sample,
                            "Phát hiện nhánh đánh dấu RLM/RLMK/RLMU trong hồ sơ thiết kế.",
                        )

            for match in _UPREV_STYLE_RE.finditer(name):
                add_candidate(
                    "uprev",
                    match.group(1).strip(),
                    sample,
                    "Từ khóa bản nâng cấp Up-Rev được phát hiện trong tên file/thư mục.",
                )

            norm_name = normalize_alnum(name)
            for keyword, reason in _EXCLUSION_HINTS:
                if normalize_alnum(keyword) in norm_name:
                    add_candidate("exclude", keyword, sample, reason)

        # Prefix candidates from indexed files (must_have candidates)
        prefix_counts: dict[str, list[str]] = defaultdict(list)
        for fl in root.files:
            for match in _PREFIX_TOKEN_RE.finditer(fl.name):
                raw_tok = match.group(1).upper()
                # Collapse trailing drawing digits: F4-PTSC-ELE-DWG-00001 -> F4-PTSC-ELE-DWG
                stem_tok = re.sub(r"-\d+$", "", raw_tok)
                if len(stem_tok) >= 8 and "DWG" in stem_tok:
                    samples = prefix_counts[stem_tok]
                    if fl.name not in samples and len(samples) < 3:
                        samples.append(fl.name)

        for prefix_tok, samples in prefix_counts.items():
            for sample in samples:
                add_candidate(
                    "must_have",
                    prefix_tok,
                    sample,
                    "Tiền tố mã bản vẽ xuất hiện nhất quán trong nhóm tệp hợp lệ.",
                )

    suggestions: list[PatternSuggestion] = []
    for (group, pattern, is_regex, reason), info in buckets.items():
        count = int(info["count"])  # type: ignore[arg-type]
        if group == "include" and count < 1:
            continue
        suggestions.append(
            PatternSuggestion(
                id=_make_id(discipline.code, group, pattern),
                discipline=discipline.code,
                group=group,
                pattern=pattern,
                is_regex=is_regex,
                frequency=count,
                samples=list(info["samples"]),  # type: ignore[arg-type]
                reason=reason,
                status="pending",
            )
        )

    suggestions.sort(key=lambda s: (-s.frequency, s.group, s.pattern.lower()))
    return suggestions


def build_discipline_naming_profile(rows: list[DrawingRow]) -> dict[str, object]:
    """Summarize empirical folder/date naming habits for a discipline."""
    folder_numbered = 0
    flat_folder = 0
    uprev_stamped = 0
    mixed_unnum_revs = 0
    over_three_revs = 0
    date_formats: set[str] = set()
    prefixes: set[str] = set()

    for row in rows:
        by_rev: dict[int, list] = defaultdict(list)
        for cell in row.cells:
            by_rev[cell.rev_number].append(cell)
            if cell.is_uprev:
                uprev_stamped += 1
            ev = parse_rlm_slot_evidence(cell.full_path or cell.file_name or cell.slot_label, cell.file_name or None)
            if ev["prefix"]:
                prefixes.add(str(ev["prefix"]))
            if ev["date_format"]:
                date_formats.add(str(ev["date_format"]))
            if cell.slot_index > 0 and not cell.is_uprev:
                if ev["folder_slot"] is not None:
                    folder_numbered += 1
                elif ev["has_rlm"] or "RLM" in (cell.slot_label or "").upper():
                    flat_folder += 1

        for rev_cells in by_rev.values():
            reg = [c for c in rev_cells if c.slot_index > 0 and not c.is_uprev]
            if any((c.merged_from_count or 0) > 3 for c in reg):
                over_three_revs += 1
            has_unnum = any(
                parse_rlm_slot_evidence(c.full_path or c.file_name, c.file_name or None)["folder_slot"] is None
                and parse_rlm_slot_evidence(c.full_path or c.file_name, c.file_name or None)["file_slot"] is None
                and bool(parse_rlm_slot_evidence(c.full_path or c.file_name, c.file_name or None)["has_rlm"])
                for c in reg
            )
            has_num = any(
                parse_rlm_slot_evidence(c.full_path or c.file_name, c.file_name or None)["folder_slot"] is None
                and parse_rlm_slot_evidence(c.full_path or c.file_name, c.file_name or None)["file_slot"] is not None
                for c in reg
            )
            if has_unnum and has_num:
                mixed_unnum_revs += 1

    total = folder_numbered + flat_folder
    dominant = "unknown"
    if total > 0:
        ratio = folder_numbered / total
        if ratio >= 0.8:
            dominant = "folder_numbered"
        elif ratio <= 0.2:
            dominant = "flat_folder"
        else:
            dominant = "mixed"

    return {
        "dominant_mode": dominant,
        "folder_numbered_count": folder_numbered,
        "flat_folder_count": flat_folder,
        "date_patterns_detected": sorted(date_formats),
        "prefixes_detected": sorted(prefixes),
        "mixed_unnumbered_revs": mixed_unnum_revs,
        "over_three_revs": over_three_revs,
        "uprev_stamped_count": uprev_stamped,
        "analyzed_at": datetime.now(timezone.utc).isoformat(),
    }
