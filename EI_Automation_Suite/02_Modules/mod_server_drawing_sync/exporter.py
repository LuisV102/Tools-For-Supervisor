"""Safe latest-drawing exporter with duplicate detection and long-path copy support."""

from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import datetime, timezone

from .models import (
    DisciplineConfig,
    DrawingRow,
    ExportConflict,
    ExportConflictMode,
    ExportReport,
)
from .path_utils import join_display_path, safe_copy2, safe_exists


@dataclass
class ExportAction:
    discipline: str
    drawing_code: str
    source_path: str
    dest_folder: str
    original_file_name: str
    resolved_file_name: str
    is_conflict: bool
    skip: bool = False


@dataclass
class ExportPlan:
    mode: ExportConflictMode
    actions: list[ExportAction]
    conflicts: list[ExportConflict]
    missing_comments: list[dict[str, str]]
    per_discipline: dict[str, dict[str, int]]


def _build_safe_name(file_name: str, drawing_code: str, seen_names: set[str]) -> str:
    stem, ext = os.path.splitext(file_name)
    safe_tag = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in drawing_code) or "DWG"
    candidate = f"{stem}__{safe_tag}{ext}"
    counter = 2
    while candidate.lower() in seen_names:
        candidate = f"{stem}__{safe_tag}_{counter}{ext}"
        counter += 1
    return candidate


def plan_export(
    rows: list[DrawingRow],
    disciplines: list[DisciplineConfig],
    conflict_mode: ExportConflictMode = "safe_rename",
) -> ExportPlan:
    """Build a per-discipline export plan catching duplicates and missing comments."""
    disc_map = {d.code.upper(): d for d in disciplines}
    actions: list[ExportAction] = []
    conflicts: list[ExportConflict] = []
    missing_comments: list[dict[str, str]] = []
    per_discipline: dict[str, dict[str, int]] = {}
    seen_by_disc: dict[str, dict[str, str]] = {}
    used_dest_by_disc: dict[str, set[str]] = {}

    for row in rows:
        if row.status in {"ignored", "missing_folder"}:
            continue
        disc = disc_map.get(row.discipline.upper())
        if not disc or not disc.export_path.strip():
            continue

        code = disc.code.upper()
        stats = per_discipline.setdefault(
            code,
            {"unique_files": 0, "copied": 0, "renamed_conflicts": 0, "skipped_conflicts": 0, "missing_comment": 0, "failed": 0},
        )
        seen = seen_by_disc.setdefault(code, {})
        used_dest = used_dest_by_disc.setdefault(code, set())

        latest = row.latest_cell()
        if latest is None:
            continue

        if not latest.full_path.strip():
            stats["missing_comment"] += 1
            missing_comments.append(
                {
                    "discipline": code,
                    "drawing_code": row.dwg_code,
                    "folder_name": row.folder_name,
                    "slot_label": latest.slot_label,
                }
            )
            continue

        file_name = latest.file_name or os.path.basename(latest.full_path.replace("\\", "/"))
        key_lower = file_name.lower()
        is_conflict = key_lower in seen
        resolved_name = file_name
        skip = False

        if is_conflict:
            collides_with = seen[key_lower]
            if conflict_mode == "safe_rename":
                resolved_name = _build_safe_name(file_name, row.dwg_code or row.id, used_dest)
                stats["renamed_conflicts"] += 1
            elif conflict_mode == "report_only":
                skip = True
                stats["skipped_conflicts"] += 1
            conflicts.append(
                ExportConflict(
                    discipline=code,
                    file_name=file_name,
                    source_path=latest.full_path,
                    drawing_code=row.dwg_code or row.folder_name,
                    collides_with_drawing=collides_with,
                    resolved_file_name="(skipped)" if skip else resolved_name,
                )
            )
        else:
            seen[key_lower] = row.dwg_code or row.folder_name

        if not skip:
            used_dest.add(resolved_name.lower())
            stats["unique_files"] += 1

        actions.append(
            ExportAction(
                discipline=code,
                drawing_code=row.dwg_code or row.folder_name,
                source_path=latest.full_path,
                dest_folder=disc.export_path.strip(),
                original_file_name=file_name,
                resolved_file_name=resolved_name,
                is_conflict=is_conflict,
                skip=skip,
            )
        )

    return ExportPlan(
        mode=conflict_mode,
        actions=actions,
        conflicts=conflicts,
        missing_comments=missing_comments,
        per_discipline=per_discipline,
    )


def execute_export(plan: ExportPlan, dry_run: bool = True) -> ExportReport:
    errors: list[dict[str, str]] = []
    per_disc = {k: dict(v) for k, v in plan.per_discipline.items()}

    for action in plan.actions:
        if action.skip:
            continue
        stats = per_disc[action.discipline]
        if dry_run:
            stats["copied"] += 1
            continue

        if not safe_exists(action.source_path):
            stats["failed"] += 1
            errors.append(
                {
                    "discipline": action.discipline,
                    "drawing_code": action.drawing_code,
                    "source_path": action.source_path,
                    "error": "Không tìm thấy tệp gốc trên server (đã xóa hoặc đổi tên).",
                }
            )
            continue

        dest_path = join_display_path(action.dest_folder, action.resolved_file_name)
        try:
            safe_copy2(action.source_path, dest_path)
            stats["copied"] += 1
        except OSError as exc:
            stats["failed"] += 1
            errors.append(
                {
                    "discipline": action.discipline,
                    "drawing_code": action.drawing_code,
                    "source_path": action.source_path,
                    "error": str(exc),
                }
            )

    return ExportReport(
        timestamp=datetime.now(timezone.utc).isoformat(),
        mode=plan.mode,
        dry_run=dry_run,
        per_discipline=per_disc,
        conflicts=plan.conflicts,
        missing_comments=plan.missing_comments,
        errors=errors,
    )
