"""Command-line interface for running drawing status sync directly on the company PC."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .excel_adapter import read_workbook, write_workbook
from .exporter import execute_export, plan_export
from .models import ExportConflictMode, SyncSnapshot
from .service import run_update


def main() -> None:
    parser = argparse.ArgumentParser(
        description="EI Automation Suite — Drawing Status Sync CLI (MAX_PATH-safe)"
    )
    parser.add_argument("--excel", help="Đường dẫn file Excel chuẩn đầu vào (.xlsx)")
    parser.add_argument("--snapshot", help="Đường dẫn file JSON snapshot đầu vào/đầu ra")
    parser.add_argument("--out-excel", help="Đường dẫn file Excel đầu ra sau khi cập nhật")
    parser.add_argument(
        "--mode",
        choices=["scan", "analyze", "export"],
        default="scan",
        help="Chế độ chạy: scan (quét + phát hiện folder mới), analyze (chỉ gợi ý luật), export (xuất bản vẽ mới nhất)",
    )
    parser.add_argument(
        "--conflict-mode",
        choices=["safe_rename", "report_only", "overwrite"],
        default="safe_rename",
        help="Cách xử lý trùng tên file khi Export",
    )
    parser.add_argument("--dry-run", action="store_true", help="Chạy thử Export, không copy file thật")
    args = parser.parse_args()

    if args.snapshot and Path(args.snapshot).exists():
        snapshot = SyncSnapshot.from_dict(json.loads(Path(args.snapshot).read_text(encoding="utf-8-sig")))
    elif args.excel:
        snapshot = read_workbook(args.excel)
    else:
        raise SystemExit("Cần truyền ít nhất --excel hoặc --snapshot.")

    export_report = None
    if args.mode in {"scan", "analyze"}:
        snapshot, summaries = run_update(snapshot, auto_analyze=True)
        for s in summaries:
            print(
                f"[{s.discipline}] Folders={s.total_folders} Files={s.total_files} "
                f"Updated={s.updated_cells} NewPending={s.new_pending_rows} "
                f"Missing={s.missing_folders} LongPaths={s.long_paths_handled} ({s.elapsed_ms}ms)"
            )
    elif args.mode == "export":
        mode: ExportConflictMode = args.conflict_mode
        plan = plan_export(snapshot.rows, snapshot.disciplines, conflict_mode=mode)
        export_report = execute_export(plan, dry_run=args.dry_run)
        print(json.dumps(export_report.to_dict(), ensure_ascii=False, indent=2))

    if args.snapshot:
        Path(args.snapshot).write_text(
            json.dumps(snapshot.to_dict(), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
    if args.out_excel:
        write_workbook(args.out_excel, snapshot, source_xlsx_path=args.excel, export_report=export_report)
        print(f"Đã xuất Excel: {args.out_excel}")


if __name__ == "__main__":
    main()
