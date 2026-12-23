"""Two-way Excel (.xlsx) adapter preserving fills, comments, and Summary formulas."""

from __future__ import annotations

import os
import re
from typing import Any

from .matcher import extract_drawing_code, parse_revision_number, recompute_latest_flags, resolve_drawing_row_cells
from .models import (
    DisciplineConfig,
    DrawingRow,
    ExportReport,
    RevisionCell,
    RulePattern,
    SyncSnapshot,
)

# Color palette matching the existing Excel workbook conventions
FILL_YELLOW = "FFFF00"     # Latest revision
FILL_GREEN = "92D050"      # Older revision
FILL_RED = "FF0000"        # Missing drawing folder
FILL_PENDING = "DBEAFE"    # Auto-detected new folder awaiting review
FILL_HEADER_REV = "C4BD97"
FILL_HEADER_RLM = "7030A0"


def _require_openpyxl() -> Any:
    try:
        import openpyxl  # type: ignore[import-not-found]
        return openpyxl
    except ImportError as exc:
        raise RuntimeError(
            "Thiếu thư viện openpyxl. Vui lòng cài đặt: pip install openpyxl>=3.1.2"
        ) from exc


def _parse_rule_value(raw: str) -> tuple[str, str]:
    text = raw.strip()
    if text.startswith("<>"):
        return "exclude", text[2:].strip()
    return "include", text


def _read_config_block(ws: Any, link_col: int, pat_start_col: int, name_col: int, ext_col: int, code: str, export_path: str) -> DisciplineConfig:
    source_paths: list[str] = []
    rules: list[RulePattern] = []
    seq = 1

    for row_idx in range(3, max(ws.max_row + 1, 51)):
        link_val = ws.cell(row=row_idx, column=link_col).value
        if link_val and str(link_val).strip():
            source_paths.append(str(link_val).strip())

        for col_idx in range(pat_start_col, name_col):
            val = ws.cell(row=row_idx, column=col_idx).value
            if val and str(val).strip():
                group, cleaned = _parse_rule_value(str(val))
                if cleaned:
                    rules.append(RulePattern(id=f"{code.lower()}_r{seq}", group=group, value=cleaned))  # type: ignore[arg-type]
                    seq += 1

        must_val = ws.cell(row=row_idx, column=name_col).value
        if must_val and str(must_val).strip():
            raw_must = str(must_val).strip()
            if raw_must.startswith("<>"):
                rules.append(RulePattern(id=f"{code.lower()}_r{seq}", group="exclude", value=raw_must[2:].strip()))
            else:
                rules.append(RulePattern(id=f"{code.lower()}_r{seq}", group="must_have", value=raw_must))
            seq += 1

    ext_raw = ws.cell(row=3, column=ext_col).value
    ext_list = [e.strip().lower().lstrip(".") for e in str(ext_raw or "pdf").split(",") if e.strip()] or ["pdf"]
    prefix_candidates = [r.value for r in rules if r.group == "must_have" and "DWG" in r.value.upper()]

    return DisciplineConfig(
        code=code,
        label="Electrical (ELE)" if code == "ELE" else ("Instrumentation (INS)" if code == "INS" else code),
        source_paths=source_paths,
        export_path=export_path,
        extensions=ext_list,
        drawing_code_prefix=prefix_candidates[0] if prefix_candidates else "",
        sheet_name=f"Files_{code}_Updating",
        rules=rules,
    )


def _header_to_slot(header: str, occ_index: int) -> tuple[int, str, int, bool]:
    text = header.strip()
    rev_num = parse_revision_number(text) or 1
    upper = text.upper()
    is_uprev = "UPREV" in upper or "UP-REV" in upper or "UP_REV" in upper
    if is_uprev:
        return rev_num, f"Rev{rev_num:02d}_RLMU3", 3, True
    if "_" in text:
        suffix = text.split("_")[-1].strip()
        num_match = re.search(r"([1-9])$", suffix)
        slot_index = max(1, min(3, int(num_match.group(1)) if num_match else occ_index))
        return rev_num, f"Rev{rev_num:02d}_RLMU{slot_index}", slot_index, False
    return rev_num, f"Rev{rev_num:02d}", 0, False


def read_workbook(xlsx_path: str) -> SyncSnapshot:
    """Read Config_Files_Updating_V2 and all Files_<DEPT>_Updating sheets."""
    openpyxl = _require_openpyxl()
    wb = openpyxl.load_workbook(xlsx_path, data_only=False)
    disciplines: list[DisciplineConfig] = []
    rows: list[DrawingRow] = []

    if "Config_Files_Updating_V2" in wb.sheetnames:
        ws_cfg = wb["Config_Files_Updating_V2"]
        export_ele = str(ws_cfg["P2"].value or "").strip()
        export_ins = str(ws_cfg["P3"].value or "").strip()
        disciplines.append(_read_config_block(ws_cfg, 1, 2, 5, 6, "ELE", export_ele))
        disciplines.append(_read_config_block(ws_cfg, 8, 9, 12, 13, "INS", export_ins))
    else:
        disciplines.append(DisciplineConfig(code="ELE", label="Electrical (ELE)", source_paths=[]))
        disciplines.append(DisciplineConfig(code="INS", label="Instrumentation (INS)", source_paths=[]))

    disc_codes = {d.code for d in disciplines}
    for sheet_name in wb.sheetnames:
        match = re.match(r"^Files_([A-Z0-9]+)_Updating$", sheet_name)
        if not match:
            continue
        code = match.group(1)
        if code not in disc_codes:
            disciplines.append(DisciplineConfig(code=code, label=code, source_paths=[], sheet_name=sheet_name))
            disc_codes.add(code)

        ws = wb[sheet_name]
        disc_cfg = next(d for d in disciplines if d.code == code)
        headers: list[tuple[int, int, str, int, bool]] = []
        seen_header_counts: dict[str, int] = {}

        for col_idx in range(3, ws.max_column + 1):
            raw_hdr = str(ws.cell(row=1, column=col_idx).value or "").strip()
            if not raw_hdr:
                continue
            occ = seen_header_counts.get(raw_hdr, 0) + 1
            seen_header_counts[raw_hdr] = occ
            rev_num, slot_label, slot_idx, is_uprev = _header_to_slot(raw_hdr, occ)
            headers.append((col_idx, rev_num, slot_label, slot_idx, is_uprev))

        for row_idx in range(2, ws.max_row + 1):
            folder_val = ws.cell(row=row_idx, column=2).value
            if not folder_val or not str(folder_val).strip():
                continue
            folder_name = str(folder_val).strip()
            row_type = str(ws.cell(row=row_idx, column=1).value or f"{code}_Drawing").strip()
            fill_rgb = str(getattr(ws.cell(row=row_idx, column=2).fill.start_color, "rgb", "") or "").upper()
            status = "missing_folder" if fill_rgb.endswith("FF0000") else (
                "pending_review" if fill_rgb.endswith(FILL_PENDING) else "active"
            )

            cells: list[RevisionCell] = []
            for col_idx, rev_num, slot_label, slot_idx, is_uprev in headers:
                cell_obj = ws.cell(row=row_idx, column=col_idx)
                val = cell_obj.value
                if val is None or str(val).strip() == "":
                    continue
                raw_date_str = val.strftime("%d-%m-%y") if hasattr(val, "strftime") else str(val).strip()
                has_star = "*" in raw_date_str
                date_str = re.sub(r"\s*\*\s*$", "", raw_date_str).strip()
                comment_text = cell_obj.comment.text.strip() if cell_obj.comment else ""
                file_name = os.path.basename(comment_text.replace("\\", "/")) if comment_text else ""
                cells.append(
                    RevisionCell(
                        key=f"{rev_num:02d}:{slot_idx}:{slot_label}",
                        rev_number=rev_num,
                        slot_label=slot_label,
                        slot_index=slot_idx,
                        date=date_str,
                        full_path=comment_text,
                        file_name=file_name,
                        is_uprev=is_uprev or has_star,
                        stamped_over=True if (is_uprev or has_star) else None,
                    )
                )

            cells = resolve_drawing_row_cells(cells)
            dwg_code = extract_drawing_code(folder_name, code, disc_cfg.drawing_code_prefix)
            rows.append(
                DrawingRow(
                    id=f"{code.lower()}_{row_idx - 1}",
                    discipline=code,
                    row_type=row_type,
                    dwg_code=dwg_code,
                    folder_name=folder_name,
                    display_name=folder_name,
                    status=status,  # type: ignore[arg-type]
                    cells=cells,
                )
            )

    return SyncSnapshot(version="2.0", generated_at="", disciplines=disciplines, rows=rows)


def _write_config_sheet(wb: Any, disciplines: list[DisciplineConfig]) -> None:
    from openpyxl.styles import Font, PatternFill  # type: ignore[import-not-found]

    ws = wb["Config_Files_Updating_V2"] if "Config_Files_Updating_V2" in wb.sheetnames else wb.create_sheet("Config_Files_Updating_V2", 0)
    yellow_fill = PatternFill(start_color=FILL_YELLOW, end_color=FILL_YELLOW, fill_type="solid")
    bold_font = Font(bold=True)

    # ELE block (A–F) and INS block (H–M)
    for disc, link_col, must_col, ext_col, title in [
        (next((d for d in disciplines if d.code == "ELE"), None), 1, 5, 6, "Điều kiện ELE"),
        (next((d for d in disciplines if d.code == "INS"), None), 8, 12, 13, "Điều kiện INS"),
    ]:
        if disc is None:
            continue
        ws.cell(row=1, column=link_col, value=title).fill = yellow_fill
        ws.cell(row=1, column=link_col).font = bold_font
        ws.cell(row=2, column=link_col, value="Link Attached").font = bold_font
        ws.cell(row=2, column=link_col + 1, value="Include / Rev").font = bold_font
        ws.cell(row=2, column=link_col + 2, value="RLM / UpRev").font = bold_font
        ws.cell(row=2, column=link_col + 3, value="Exclude (<>)").font = bold_font
        ws.cell(row=2, column=must_col, value="Name Files").font = bold_font
        ws.cell(row=2, column=ext_col, value="File type").font = bold_font

        for r in range(3, 51):
            for c in range(link_col, ext_col + 1):
                ws.cell(row=r, column=c, value=None)

        for idx, path_str in enumerate(disc.source_paths[:48], start=3):
            ws.cell(row=idx, column=link_col, value=path_str)

        inc_rules = [r.value for r in disc.rules if r.enabled and r.group == "include"]
        uprev_rules = [r.value for r in disc.rules if r.enabled and r.group == "uprev"]
        exc_rules = [f"<>{r.value}" for r in disc.rules if r.enabled and r.group == "exclude"]
        must_rules = [r.value for r in disc.rules if r.enabled and r.group == "must_have"]

        for idx, val in enumerate(inc_rules[:48], start=3):
            ws.cell(row=idx, column=link_col + 1, value=val)
        for idx, val in enumerate(uprev_rules[:48], start=3):
            ws.cell(row=idx, column=link_col + 2, value=val)
        for idx, val in enumerate(exc_rules[:48], start=3):
            ws.cell(row=idx, column=link_col + 3, value=val)
        for idx, val in enumerate(must_rules[:48], start=3):
            ws.cell(row=idx, column=must_col, value=val)

        ws.cell(row=3, column=ext_col, value=",".join(disc.extensions))

        if disc.code == "ELE":
            ws["O1"] = "Export"
            ws["O2"] = "Location ELE"
            ws["P2"] = disc.export_path
        elif disc.code == "INS":
            ws["O3"] = "Location INS"
            ws["P3"] = disc.export_path


def write_workbook(
    output_xlsx_path: str,
    snapshot: SyncSnapshot,
    source_xlsx_path: str | None = None,
    export_report: ExportReport | None = None,
) -> str:
    """Write snapshot to .xlsx preserving Summary formulas, highlights, and Comments."""
    openpyxl = _require_openpyxl()
    from openpyxl.comments import Comment  # type: ignore[import-not-found]
    from openpyxl.styles import Alignment, Font, PatternFill  # type: ignore[import-not-found]

    if source_xlsx_path and os.path.exists(source_xlsx_path):
        wb = openpyxl.load_workbook(source_xlsx_path)
    else:
        wb = openpyxl.Workbook()
        # Remove default empty Sheet
        if wb.active and wb.active.title == "Sheet":
            wb.remove(wb.active)

    _write_config_sheet(wb, snapshot.disciplines)

    fill_yellow = PatternFill(start_color=FILL_YELLOW, end_color=FILL_YELLOW, fill_type="solid")
    fill_green = PatternFill(start_color=FILL_GREEN, end_color=FILL_GREEN, fill_type="solid")
    fill_red = PatternFill(start_color=FILL_RED, end_color=FILL_RED, fill_type="solid")
    fill_pending = PatternFill(start_color=FILL_PENDING, end_color=FILL_PENDING, fill_type="solid")
    fill_rev_hdr = PatternFill(start_color=FILL_HEADER_REV, end_color=FILL_HEADER_REV, fill_type="solid")
    fill_rlm_hdr = PatternFill(start_color=FILL_HEADER_RLM, end_color=FILL_HEADER_RLM, fill_type="solid")
    white_bold = Font(bold=True, color="FFFFFF")
    dark_bold = Font(bold=True, color="000000")
    center = Alignment(horizontal="center", vertical="center")

    for disc in snapshot.disciplines:
        sheet_name = disc.resolved_sheet_name()
        ws = wb[sheet_name] if sheet_name in wb.sheetnames else wb.create_sheet(sheet_name)
        disc_rows = [r for r in snapshot.rows if r.discipline.upper() == disc.code.upper()]

        # Dynamically collect all revision columns (no hard cap at Rev10!)
        col_keys: dict[str, tuple[int, int, str]] = {}
        for r in disc_rows:
            for cell in r.cells:
                col_keys[cell.slot_label] = (cell.rev_number, cell.slot_index, cell.slot_label)

        ordered_cols = sorted(col_keys.values(), key=lambda item: (item[0], item[1], item[2]))
        if not ordered_cols:
            ordered_cols = [(1, 0, "Rev01")]

        ws.cell(row=1, column=1, value="Type").font = dark_bold
        ws.cell(row=1, column=2, value="Tên bve/Folder").font = dark_bold
        ws.cell(row=1, column=3 + len(ordered_cols), value="Trạng thái").font = dark_bold

        col_index_map: dict[str, int] = {}
        for offset, (_, slot_idx, label) in enumerate(ordered_cols):
            c_idx = 3 + offset
            col_index_map[label] = c_idx
            hdr_cell = ws.cell(row=1, column=c_idx, value=label)
            hdr_cell.alignment = center
            if slot_idx == 0:
                hdr_cell.fill = fill_rev_hdr
                hdr_cell.font = dark_bold
            else:
                hdr_cell.fill = fill_rlm_hdr
                hdr_cell.font = white_bold

        for r_offset, row_data in enumerate(disc_rows):
            r_idx = 2 + r_offset
            c_type = ws.cell(row=r_idx, column=1, value=row_data.row_type)
            c_name = ws.cell(row=r_idx, column=2, value=row_data.display_name)
            status_label = {
                "active": "Hoạt động",
                "pending_review": "Chờ duyệt (Mới)",
                "missing_folder": "Thiếu thư mục",
                "ignored": "Đã bỏ qua",
            }.get(row_data.status, row_data.status)
            ws.cell(row=r_idx, column=3 + len(ordered_cols), value=status_label)

            if row_data.status == "missing_folder":
                c_type.fill = fill_red
                c_name.fill = fill_red
                c_type.font = white_bold
                c_name.font = white_bold
            elif row_data.status == "pending_review":
                c_type.fill = fill_pending
                c_name.fill = fill_pending

            recompute_latest_flags(row_data.cells)
            for cell_data in row_data.cells:
                c_idx = col_index_map.get(cell_data.slot_label)
                if not c_idx:
                    continue
                cell_val = f"{cell_data.date} *" if cell_data.is_uprev else cell_data.date
                target = ws.cell(row=r_idx, column=c_idx, value=cell_val)
                target.alignment = center
                target.fill = fill_yellow if cell_data.is_latest else fill_green
                if cell_data.full_path:
                    note_suffix = ""
                    if cell_data.is_uprev:
                        if cell_data.overwritten_file_name:
                            note_suffix = f"\n[Up-Rev *] Đã đè tem lên: {cell_data.overwritten_file_name}"
                        else:
                            note_suffix = "\n[Up-Rev *] Bản nâng cấp tại RLMU3"
                    target.comment = Comment(f"{cell_data.full_path}{note_suffix}", "EI Automation Suite")

        ws.freeze_panes = "C2"
        ws.column_dimensions["A"].width = 16
        ws.column_dimensions["B"].width = 58

    # Ensure Summary sheet exists without overwriting existing formulas
    if "Summary" not in wb.sheetnames:
        ws_sum = wb.create_sheet("Summary")
        ws_sum.append(["Bộ môn", "Tổng số dòng", "Chờ duyệt", "Thiếu thư mục"])
        for idx, disc in enumerate(snapshot.disciplines, start=2):
            sn = disc.resolved_sheet_name()
            status_col_letter = openpyxl.utils.get_column_letter(3 + max(1, len({c.slot_label for r in snapshot.rows if r.discipline == disc.code for c in r.cells})))
            ws_sum.cell(row=idx, column=1, value=disc.code)
            ws_sum.cell(row=idx, column=2, value=f'=COUNTA(\'{sn}\'!B2:B5000)')
            ws_sum.cell(row=idx, column=3, value=f'=COUNTIF(\'{sn}\'!{status_col_letter}2:{status_col_letter}5000,"Chờ duyệt (Mới)")')
            ws_sum.cell(row=idx, column=4, value=f'=COUNTIF(\'{sn}\'!{status_col_letter}2:{status_col_letter}5000,"Thiếu thư mục")')

    if export_report and (export_report.conflicts or export_report.missing_comments or export_report.errors):
        if "Export_Diagnostic_Log" in wb.sheetnames:
            del wb["Export_Diagnostic_Log"]
        ws_log = wb.create_sheet("Export_Diagnostic_Log")
        ws_log.append(["Loại cảnh báo", "Bộ môn", "Mã bản vẽ", "Tên tệp / Slot", "Chi tiết / Đường dẫn"])
        for c in export_report.conflicts:
            ws_log.append(["Trùng tên", c.discipline, c.drawing_code, c.file_name, f"Trùng với {c.collides_with_drawing} -> {c.resolved_file_name}"])
        for m in export_report.missing_comments:
            ws_log.append(["Mất comment", m["discipline"], m["drawing_code"], m["slot_label"], m["folder_name"]])
        for e in export_report.errors:
            ws_log.append(["Lỗi copy", e["discipline"], e["drawing_code"], e["source_path"], e["error"]])

    wb.save(output_xlsx_path)
    return output_xlsx_path
