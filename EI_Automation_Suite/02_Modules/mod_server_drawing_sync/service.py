"""High-level orchestration service for drawing status updates, new folders, and rules."""

from __future__ import annotations

from datetime import datetime, timezone

from .indexer import IndexedFile, IndexedRoot, index_discipline_root
from .matcher import (
    extract_drawing_code,
    file_belongs_to_row,
    is_file_eligible,
    is_uprev_marker,
    parse_revision_number,
    resolve_drawing_row_cells,
    route_revision_slot,
)
from .models import (
    DisciplineConfig,
    DrawingRow,
    PatternSuggestion,
    RevisionCell,
    RulePattern,
    ScanSummary,
    SyncSnapshot,
)
from .path_utils import normalize_alnum
from .pattern_analyzer import analyze_naming_patterns, build_discipline_naming_profile


def _default_slot_style(discipline_code: str, existing_rows: list[DrawingRow]) -> str:
    for row in existing_rows:
        for cell in row.cells:
            if "RLMK" in cell.slot_label.upper():
                return "RLMK"
            if "_RLM" in cell.slot_label.upper():
                return "RLM"
    return "RLMK" if discipline_code.upper() == "ELE" else "RLM"


def _match_folder_to_row(folder_name: str, row: DrawingRow, disc: DisciplineConfig) -> bool:
    if normalize_alnum(folder_name) == normalize_alnum(row.folder_name):
        return True
    if row.dwg_code:
        cand_code = extract_drawing_code(folder_name, disc.code, disc.drawing_code_prefix)
        if cand_code and cand_code == row.dwg_code:
            return True
    return False


def run_update(
    snapshot: SyncSnapshot,
    auto_analyze: bool = True,
) -> tuple[SyncSnapshot, list[ScanSummary]]:
    """Run single-pass scan across all active disciplines.

    - Discovers newly added top-level drawing folders (e.g. ELE #93) and appends
      them automatically with status ``pending_review``.
    - Marks previously tracked rows whose folder disappeared as ``missing_folder``.
    - Matches exact revisions (no REV01/REV10 collision), protects UpRev cells,
      and recomputes latest (Yellow) vs older (Green) flags.
    """
    now_iso = datetime.now(timezone.utc).isoformat()
    unc_cache: dict[str, str] = {}
    summaries: list[ScanSummary] = []
    new_suggestions: list[PatternSuggestion] = []

    for disc in snapshot.disciplines:
        if not disc.active:
            continue

        roots: list[IndexedRoot] = []
        unreachable: list[str] = []
        total_elapsed = 0
        total_skipped = 0
        total_long = 0
        all_files: list[IndexedFile] = []
        all_top_folders: list[str] = []

        for src_path in disc.source_paths:
            if not src_path.strip():
                continue
            indexed = index_discipline_root(
                root_path=src_path.strip(),
                extensions=disc.extensions,
                issue_keywords=disc.issue_folder_keywords,
                rules=disc.rules,
                unc_cache=unc_cache,
            )
            roots.append(indexed)
            total_elapsed += indexed.elapsed_ms
            total_skipped += indexed.skipped_excluded
            total_long += indexed.long_paths_handled
            if not indexed.reachable:
                unreachable.append(src_path)
            else:
                all_files.extend(indexed.files)
                all_top_folders.extend(indexed.top_folders)

        disc_rows = [r for r in snapshot.rows if r.discipline.upper() == disc.code.upper()]
        slot_style = _default_slot_style(disc.code, disc_rows)
        new_pending_count = 0
        updated_cells_count = 0
        missing_count = 0

        # 1. Auto-detect newly added drawing folders (e.g. ELE 92 -> 93)
        seen_top_unique = list(dict.fromkeys(all_top_folders))
        for folder_name in seen_top_unique:
            if any(_match_folder_to_row(folder_name, row, disc) for row in disc_rows):
                continue
            dwg_code = extract_drawing_code(folder_name, disc.code, disc.drawing_code_prefix)
            row_id = f"{disc.code.lower()}_new_{normalize_alnum(folder_name)[:20]}"
            new_row = DrawingRow(
                id=row_id,
                discipline=disc.code.upper(),
                row_type=f"{disc.code.upper()}_Drawing",
                dwg_code=dwg_code,
                folder_name=folder_name,
                display_name=folder_name,
                status="pending_review",
                last_scanned_at=now_iso,
                notes="Tự động phát hiện thư mục bản vẽ mới khi quét.",
            )
            snapshot.rows.append(new_row)
            disc_rows.append(new_row)
            new_pending_count += 1

        # Group indexed files by top folder for O(1) lookup per row
        files_by_folder: dict[str, list[IndexedFile]] = {}
        for fl in all_files:
            files_by_folder.setdefault(normalize_alnum(fl.top_folder), []).append(fl)

        # 2. Match files to rows and mark missing folders
        available_folder_map = {normalize_alnum(f): f for f in seen_top_unique}
        reachable_any = any(r.reachable for r in roots)

        for row in disc_rows:
            if row.status == "ignored":
                continue

            matched_folder_key = ""
            matched_folder_name = ""
            row_norm = normalize_alnum(row.folder_name)
            if row_norm in available_folder_map:
                matched_folder_key = row_norm
                matched_folder_name = available_folder_map[row_norm]
            else:
                for cand in seen_top_unique:
                    if _match_folder_to_row(cand, row, disc):
                        matched_folder_key = normalize_alnum(cand)
                        matched_folder_name = cand
                        break

            if reachable_any and not matched_folder_key:
                row.status = "missing_folder"
                missing_count += 1
                row.last_scanned_at = now_iso
                continue

            if matched_folder_name and matched_folder_name != row.folder_name:
                old_folder = row.folder_name
                row.folder_name = matched_folder_name
                if row.display_name == old_folder or len(matched_folder_name) > len(row.display_name):
                    row.display_name = matched_folder_name

            if row.status == "missing_folder" and matched_folder_key:
                row.status = "active"

            candidate_files = list(files_by_folder.get(matched_folder_key, []))
            candidate_cells: list[RevisionCell] = list(row.cells)
            seen_paths = {c.full_path.lower(): idx for idx, c in enumerate(candidate_cells) if c.full_path}

            for fl in candidate_files:
                if not file_belongs_to_row(fl, row):
                    continue
                if not is_file_eligible(fl, disc.rules):
                    continue

                rev_num = parse_revision_number(fl.relative_path) or parse_revision_number(fl.name)
                if rev_num is None:
                    continue

                is_uprev = is_uprev_marker(fl.relative_path, disc.rules) or is_uprev_marker(fl.name, disc.rules)
                slot_label, slot_idx = route_revision_slot(
                    rev_number=rev_num,
                    text=fl.relative_path,
                    is_uprev=is_uprev,
                    existing_slot_style=slot_style,
                    file_name=fl.name,
                )
                incoming = RevisionCell(
                    key=f"{rev_num:02d}:{slot_idx}:{slot_label}",
                    rev_number=rev_num,
                    slot_label=slot_label,
                    slot_index=slot_idx,
                    date=fl.date_ddmmyy,
                    full_path=fl.display_path,
                    file_name=fl.name,
                    is_uprev=is_uprev,
                    source_modified_iso=fl.mtime_iso,
                )
                p_key = fl.display_path.lower()
                if p_key in seen_paths:
                    idx_existing = seen_paths[p_key]
                    if (incoming.source_modified_iso or "") > (candidate_cells[idx_existing].source_modified_iso or ""):
                        candidate_cells[idx_existing] = incoming
                else:
                    seen_paths[p_key] = len(candidate_cells)
                    candidate_cells.append(incoming)

            prev_by_slot = {c.slot_label: c for c in row.cells}
            next_cells = resolve_drawing_row_cells(candidate_cells)
            for nc in next_cells:
                pc = prev_by_slot.get(nc.slot_label)
                if pc is None or pc.full_path != nc.full_path or pc.date != nc.date or pc.is_uprev != nc.is_uprev:
                    updated_cells_count += 1

            row.cells = next_cells
            row.last_scanned_at = now_iso

        disc.naming_profile = build_discipline_naming_profile(disc_rows)

        if auto_analyze and reachable_any:
            new_suggestions.extend(analyze_naming_patterns(roots, disc))

        summaries.append(
            ScanSummary(
                discipline=disc.code.upper(),
                scanned_at=now_iso,
                total_folders=len(seen_top_unique),
                total_files=len(all_files),
                updated_cells=updated_cells_count,
                new_pending_rows=new_pending_count,
                missing_folders=missing_count,
                skipped_excluded=total_skipped,
                long_paths_handled=total_long,
                elapsed_ms=total_elapsed,
                unreachable_roots=unreachable,
            )
        )

    if auto_analyze and new_suggestions:
        existing_ids = {s.id for s in snapshot.suggestions}
        for sug in new_suggestions:
            if sug.id not in existing_ids:
                snapshot.suggestions.append(sug)

    snapshot.generated_at = now_iso
    snapshot.last_scans = summaries
    return snapshot, summaries


def approve_pending_row(snapshot: SyncSnapshot, row_id: str, new_display_name: str | None = None) -> DrawingRow | None:
    for row in snapshot.rows:
        if row.id == row_id:
            row.status = "active"
            if new_display_name and new_display_name.strip():
                row.display_name = new_display_name.strip()
            row.notes = "Đã duyệt đưa vào danh sách theo dõi chính thức."
            return row
    return None


def ignore_pending_row(snapshot: SyncSnapshot, row_id: str) -> DrawingRow | None:
    for row in snapshot.rows:
        if row.id == row_id:
            row.status = "ignored"
            row.notes = "Đã bỏ qua khỏi danh sách theo dõi."
            return row
    return None


def apply_suggestions(snapshot: SyncSnapshot, accepted_ids: list[str], rejected_ids: list[str] | None = None) -> int:
    accepted = set(accepted_ids)
    rejected = set(rejected_ids or [])
    disc_map = {d.code.upper(): d for d in snapshot.disciplines}
    applied = 0

    for sug in snapshot.suggestions:
        if sug.id in accepted:
            sug.status = "accepted"
            disc = disc_map.get(sug.discipline.upper())
            if disc:
                exists = any(
                    r.group == sug.group and normalize_alnum(r.value) == normalize_alnum(sug.pattern)
                    for r in disc.rules
                )
                if not exists:
                    disc.rules.append(
                        RulePattern(
                            id=f"rule_{sug.id}",
                            group=sug.group,
                            value=sug.pattern,
                            is_regex=sug.is_regex,
                            enabled=True,
                            source="auto_approved",
                            note=sug.reason,
                        )
                    )
                    applied += 1
        elif sug.id in rejected:
            sug.status = "rejected"
    return applied


def add_discipline(snapshot: SyncSnapshot, config: DisciplineConfig) -> DisciplineConfig:
    code = config.code.upper().strip()
    if any(d.code.upper() == code for d in snapshot.disciplines):
        raise ValueError(f"Bộ môn '{code}' đã tồn tại.")
    config.code = code
    config.sheet_name = config.resolved_sheet_name()
    snapshot.disciplines.append(config)
    return config
