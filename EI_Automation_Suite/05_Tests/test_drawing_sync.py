"""Unit and integration tests for mod_server_drawing_sync."""

from __future__ import annotations

import os
import sys
import tempfile
import unittest
from pathlib import Path

MODULES_DIR = Path(__file__).resolve().parent.parent / "02_Modules"
if str(MODULES_DIR) not in sys.path:
    sys.path.insert(0, str(MODULES_DIR))

from mod_server_drawing_sync.exporter import execute_export, plan_export
from mod_server_drawing_sync.matcher import (
    extract_drawing_code,
    is_uprev_marker,
    parse_revision_number,
    recompute_latest_flags,
    resolve_drawing_row_cells,
    route_revision_slot,
    should_replace_cell,
)
from mod_server_drawing_sync.models import (
    DisciplineConfig,
    DrawingRow,
    RevisionCell,
    RulePattern,
    SyncSnapshot,
)
from mod_server_drawing_sync.path_utils import strip_long_path_prefix, to_long_path
from mod_server_drawing_sync.service import (
    add_discipline,
    apply_suggestions,
    approve_pending_row,
    run_update,
)


class TestPathUtils(unittest.TestCase):
    def test_windows_drive_long_path_conversion(self) -> None:
        raw = r"U:\02. ELE\22. F4-PTSC-ELE-DWG-20008\IFC\Rev.02\very_long_file_name.pdf"
        extended = to_long_path(raw, force_windows_prefix=True)
        self.assertTrue(extended.startswith(r"\\?\U:"))
        self.assertEqual(strip_long_path_prefix(extended), raw)

    def test_windows_unc_long_path_conversion(self) -> None:
        raw = r"\\FILESERVER\Engineering\02. ELE\01. DWG\Rev10\drawing.pdf"
        extended = to_long_path(raw, force_windows_prefix=True)
        self.assertTrue(extended.startswith(r"\\?\UNC\FILESERVER\Engineering"))
        self.assertEqual(strip_long_path_prefix(extended), raw)


class TestMatcherAndSlots(unittest.TestCase):
    def test_rev01_does_not_collide_with_rev10(self) -> None:
        self.assertEqual(parse_revision_number("01. F4-PTSC-ELE-DWG-00001_REV10.pdf"), 10)
        self.assertEqual(parse_revision_number("02. Rev.01/F4-PTSC-ELE-DWG-00001.pdf"), 1)
        self.assertEqual(parse_revision_number("IFC/Rev12/DWG-00001_Rev12_RLMK2.pdf"), 12)

    def test_discipline_scoped_drawing_codes(self) -> None:
        ele_code = extract_drawing_code(
            "01. F4-PTSC-ELE-DWG-00001-SD_Typical Drawing - P0",
            discipline="ELE",
            prefix="F4-PTSC-ELE-DWG",
        )
        ins_code = extract_drawing_code(
            "02. F4-PTSC-SCA-DWG-00001-SD Typical Installation Details",
            discipline="INS",
            prefix="F4-PTSC-SCA-DWG",
        )
        self.assertEqual(ele_code, "ELE-DWG-00001")
        self.assertEqual(ins_code, "INS-DWG-00001")
        self.assertNotEqual(ele_code, ins_code)

    def test_rlm_and_uprev_routing(self) -> None:
        self.assertEqual(route_revision_slot(2, "Rev02/RLMK2/file.pdf", False, "RLMK"), ("Rev02_RLMU2", 2))
        self.assertEqual(route_revision_slot(3, "Rev03/_RLMU/file.pdf", False, "RLM"), ("Rev03_RLMU1", 1))
        self.assertEqual(route_revision_slot(10, "Rev10/RLMK_UpRev/file.pdf", True, "RLMK"), ("Rev10_RLMU3", 3))
        # Folder priority over date digits inside filename (ELE 30001-SD Rev03 regression)
        self.assertEqual(
            route_revision_slot(3, r"Rev.03\RLMK\RLMK-2\F4-PTSC-ELE-DWG-30001-SD_Rev03_RLMK_03-07.pdf", False, "RLMU"),
            ("Rev03_RLMU2", 2),
        )
        self.assertEqual(
            route_revision_slot(3, r"Rev.03\RLMK\RLMK-3\F4-PTSC-ELE-DWG-30001-SD_Rev03_RLMK_17-07.pdf", False, "RLMU"),
            ("Rev03_RLMU3", 3),
        )
        self.assertEqual(
            route_revision_slot(3, r"Rev.03\RLMK\RLMK-1\F4-PTSC-ELE-DWG-30001-SD_Rev03_RLMK_19-05.pdf", False, "RLMU"),
            ("Rev03_RLMU1", 1),
        )
        self.assertTrue(is_uprev_marker("F4-PTSC-ELE-DWG-00001_Up-Rev.pdf"))

    def test_resolve_mixed_flat_folder_dates_and_uprev_stamp(self) -> None:
        # INS 00003-SD Rev04: _RLMU + _RLMU1 + _RLMU2 ordered chronologically by modified ISO
        mixed_cells = [
            RevisionCell("04:1:Rev04_RLM", 4, "Rev04_RLM", 1, "01-12-26", r"U:\INS\Rev04\RLMU\a_RLMU.pdf", "a_RLMU.pdf", False, False, "2026-12-01T09:10:21Z"),
            RevisionCell("04:1:Rev04_RLMU1", 4, "Rev04_RLMU1", 1, "07-12-26", r"U:\INS\Rev04\RLMU\a_RLMU1.pdf", "a_RLMU1.pdf", False, False, "2026-12-07T02:17:48Z"),
            RevisionCell("04:2:Rev04_RLMU2", 4, "Rev04_RLMU2", 2, "16-12-26", r"U:\INS\Rev04\RLMU\a_RLMU2.pdf", "a_RLMU2.pdf", False, False, "2026-12-16T09:25:18Z"),
        ]
        res_mixed = resolve_drawing_row_cells(mixed_cells)
        self.assertEqual([(c.slot_label, c.date) for c in res_mixed], [("Rev04_RLMU1", "01-12-26"), ("Rev04_RLMU2", "07-12-26"), ("Rev04_RLMU3", "16-12-26")])

        # Date-stamped YYYYMMDD + DDMMMYY + >3 roll keeps newest 3
        dated_cells = [
            RevisionCell("01:20261101:Rev01_RLMU20261101", 1, "Rev01_RLMU20261101", 20261101, "01-11-26", r"U:\INS\Rev01\RLMU\b_RLMU 20261101.pdf", "b_RLMU 20261101.pdf", False, False, "2026-11-01T08:00:00Z"),
            RevisionCell("01:20261118:Rev01_RLMU20261118", 1, "Rev01_RLMU20261118", 20261118, "18-11-26", r"U:\INS\Rev01\RLMU\b_RLMU 20261118.pdf", "b_RLMU 20261118.pdf", False, False, "2026-11-18T09:44:13Z"),
            RevisionCell("01:20261211:Rev01_RLMU20261211", 1, "Rev01_RLMU20261211", 20261211, "11-12-26", r"U:\INS\Rev01\RLMU\b_RLMU 20261211.pdf", "b_RLMU 20261211.pdf", False, False, "2026-12-11T04:05:26Z"),
            RevisionCell("01:2:Rev01_RLMU2", 1, "Rev01_RLMU2", 2, "11-12-26", r"U:\INS\Rev01\RLMU\b_RLMU_20Apr26.pdf", "b_RLMU_20Apr26.pdf", False, False, "2026-12-11T04:14:27Z"),
        ]
        res_dated = resolve_drawing_row_cells(dated_cells)
        self.assertEqual([c.slot_label for c in res_dated], ["Rev01_RLMU1", "Rev01_RLMU2", "Rev01_RLMU3"])
        self.assertEqual(res_dated[0].date, "18-11-26")
        self.assertEqual(res_dated[2].merged_from_count, 4)

        # UpRev stamps directly into RLMU3* and records overwritten RLMU3 file
        stamp_cells = [
            RevisionCell("03:1:Rev03_RLMK1", 3, "Rev03_RLMK1", 1, "01-06-26", r"U:\ELE\Rev.03\RLMK\RLMK 1\f_RLMK1.pdf", "f_RLMK1.pdf", False, False, "2026-06-01T08:00:00Z"),
            RevisionCell("03:3:Rev03_RLMK3", 3, "Rev03_RLMK3", 3, "06-08-26", r"U:\ELE\Rev.03\RLMK\RLMK 3\f_RLMK3.pdf", "f_RLMK3.pdf", False, False, "2026-08-06T08:00:00Z"),
            RevisionCell("03:99:Rev03_UpRev", 3, "Rev03_UpRev", 99, "12-08-26", r"U:\ELE\Rev.03\RLMK\RLMK_UpRev\f_UpRev.pdf", "f_UpRev.pdf", True, False, "2026-08-12T08:00:00Z"),
        ]
        res_stamp = resolve_drawing_row_cells(stamp_cells)
        r3 = next(c for c in res_stamp if c.slot_label == "Rev03_RLMU3")
        self.assertTrue(r3.is_uprev)
        self.assertTrue(r3.stamped_over)
        self.assertEqual(r3.overwritten_file_name, "f_RLMK3.pdf")
        self.assertTrue(r3.is_latest)

    def test_uprev_protection(self) -> None:
        existing = RevisionCell(
            key="02:99:Rev02_UpRev",
            rev_number=2,
            slot_label="Rev02_UpRev",
            slot_index=99,
            date="10-12-26",
            full_path=r"U:\02. ELE\file_UpRev.pdf",
            file_name="file_UpRev.pdf",
            is_uprev=True,
        )
        regular = RevisionCell(
            key="02:99:Rev02_UpRev",
            rev_number=2,
            slot_label="Rev02_UpRev",
            slot_index=99,
            date="12-12-26",
            full_path=r"U:\02. ELE\file_regular.pdf",
            file_name="file_regular.pdf",
            is_uprev=False,
        )
        self.assertFalse(should_replace_cell(existing, regular))
        self.assertTrue(should_replace_cell(regular, existing))

    def test_recompute_latest_flags(self) -> None:
        c1 = RevisionCell("01:0:Rev01", 1, "Rev01", 0, "01-01-26", "a", "a.pdf")
        c2 = RevisionCell("10:0:Rev10", 10, "Rev10", 0, "10-10-26", "b", "b.pdf")
        c3 = RevisionCell("02:1:Rev02_RLMK1", 2, "Rev02_RLMK1", 1, "05-05-26", "c", "c.pdf")
        cells = [c1, c2, c3]
        recompute_latest_flags(cells)
        self.assertFalse(c1.is_latest)
        self.assertTrue(c2.is_latest)
        self.assertFalse(c3.is_latest)


class TestIntegrationAndExporter(unittest.TestCase):
    def test_full_scan_new_folder_missing_folder_and_suggestions(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            ele_root = Path(tmp) / "02. ELE"
            export_root = Path(tmp) / "Export_ELE"
            export_root.mkdir(parents=True)

            # Existing folder #1 with Rev01 and Rev10 files + excluded Checklist
            d1_rev01 = ele_root / "01. F4-PTSC-ELE-DWG-00001-SD - Cable" / "IFC" / "01. Rev.01"
            d1_rev10 = ele_root / "01. F4-PTSC-ELE-DWG-00001-SD - Cable" / "IFC" / "10. Rev.10" / "RLMK2"
            d1_chk = ele_root / "01. F4-PTSC-ELE-DWG-00001-SD - Cable" / "IFC" / "Check List"
            d1_rev01.mkdir(parents=True)
            d1_rev10.mkdir(parents=True)
            d1_chk.mkdir(parents=True)
            (d1_rev01 / "F4-PTSC-ELE-DWG-00001_Rev01.pdf").write_bytes(b"rev1")
            (d1_rev10 / "F4-PTSC-ELE-DWG-00001_Rev10_RLMK2.pdf").write_bytes(b"rev10")
            (d1_chk / "Shop Drawing Checklist.pdf").write_bytes(b"skip")

            # Newly added folder #93 NOT in existing snapshot rows
            d93 = ele_root / "93. F4-PTSC-ELE-DWG-50001-SD - Solar Roof - P1" / "IFC" / "02. Rev.02" / "RLMU_UpRev"
            d93.mkdir(parents=True)
            (d93 / "F4-PTSC-ELE-DWG-50001_Rev02_UpRev.pdf").write_bytes(b"new93")

            disc = DisciplineConfig(
                code="ELE",
                label="Electrical (ELE)",
                source_paths=[str(ele_root)],
                export_path=str(export_root),
                extensions=["pdf"],
                drawing_code_prefix="F4-PTSC-ELE-DWG",
                rules=[
                    RulePattern("r1", "must_have", "F4-PTSC-ELE-DWG"),
                    RulePattern("r2", "exclude", "Check List"),
                ],
            )
            snapshot = SyncSnapshot(
                version="2.0",
                generated_at="",
                disciplines=[disc],
                rows=[
                    DrawingRow(
                        id="ele_1",
                        discipline="ELE",
                        row_type="ELE_Drawing",
                        dwg_code="ELE-DWG-00001",
                        folder_name="01. F4-PTSC-ELE-DWG-00001-SD - Cable",
                        display_name="01. F4-PTSC-ELE-DWG-00001-SD - Cable",
                    ),
                    DrawingRow(
                        id="ele_missing",
                        discipline="ELE",
                        row_type="ELE_Drawing",
                        dwg_code="ELE-DWG-40005",
                        folder_name="39. F4-PTSC-ELE-DWG-40005-SD - Missing",
                        display_name="39. F4-PTSC-ELE-DWG-40005-SD - Missing",
                    ),
                ],
            )

            updated, summaries = run_update(snapshot, auto_analyze=True)
            self.assertEqual(len(summaries), 1)
            self.assertEqual(summaries[0].new_pending_rows, 1)
            self.assertEqual(summaries[0].missing_folders, 1)
            self.assertGreaterEqual(summaries[0].skipped_excluded, 1)

            row1 = next(r for r in updated.rows if r.id == "ele_1")
            latest = row1.latest_cell()
            self.assertIsNotNone(latest)
            assert latest is not None
            self.assertEqual(latest.rev_number, 10)
            self.assertEqual(latest.slot_label, "Rev10_RLMU2")

            row_missing = next(r for r in updated.rows if r.id == "ele_missing")
            self.assertEqual(row_missing.status, "missing_folder")

            row93 = next(r for r in updated.rows if "50001" in r.dwg_code)
            self.assertEqual(row93.status, "pending_review")
            approve_pending_row(updated, row93.id)
            self.assertEqual(row93.status, "active")

            # Verify pattern analyzer produced reviewable suggestions
            self.assertGreater(len(updated.suggestions), 0)
            applied = apply_suggestions(updated, [updated.suggestions[0].id])
            self.assertEqual(applied, 1)

            # Verify adding a new custom discipline works dynamically
            add_discipline(updated, DisciplineConfig(code="MEC", label="Mechanical", source_paths=[]))
            self.assertTrue(any(d.code == "MEC" for d in updated.disciplines))

    def test_safe_export_handles_duplicate_filenames(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            src1 = Path(tmp) / "folder1" / "common.pdf"
            src2 = Path(tmp) / "folder2" / "common.pdf"
            dst = Path(tmp) / "out"
            src1.parent.mkdir(parents=True)
            src2.parent.mkdir(parents=True)
            dst.mkdir(parents=True)
            src1.write_bytes(b"first")
            src2.write_bytes(b"second")

            disc = DisciplineConfig(code="ELE", label="ELE", source_paths=[], export_path=str(dst))
            rows = [
                DrawingRow(
                    id="r1",
                    discipline="ELE",
                    row_type="ELE_Drawing",
                    dwg_code="ELE-DWG-00001",
                    folder_name="F1",
                    display_name="F1",
                    cells=[RevisionCell("01:0:Rev01", 1, "Rev01", 0, "01-01-26", str(src1), "common.pdf", is_latest=True)],
                ),
                DrawingRow(
                    id="r2",
                    discipline="ELE",
                    row_type="ELE_Drawing",
                    dwg_code="ELE-DWG-00002",
                    folder_name="F2",
                    display_name="F2",
                    cells=[RevisionCell("01:0:Rev01", 1, "Rev01", 0, "02-01-26", str(src2), "common.pdf", is_latest=True)],
                ),
                DrawingRow(
                    id="r3",
                    discipline="ELE",
                    row_type="ELE_Drawing",
                    dwg_code="ELE-DWG-00003",
                    folder_name="F3",
                    display_name="F3",
                    cells=[RevisionCell("01:0:Rev01", 1, "Rev01", 0, "03-01-26", "", "", is_latest=True)],
                ),
            ]

            plan_rename = plan_export(rows, [disc], conflict_mode="safe_rename")
            report = execute_export(plan_rename, dry_run=False)
            self.assertEqual(len(report.conflicts), 1)
            self.assertEqual(len(report.missing_comments), 1)
            self.assertEqual(report.per_discipline["ELE"]["renamed_conflicts"], 1)
            self.assertEqual(report.per_discipline["ELE"]["copied"], 2)
            exported_files = sorted(os.listdir(dst))
            self.assertEqual(exported_files, ["common.pdf", "common__ELE-DWG-00002.pdf"])

            plan_report = plan_export(rows, [disc], conflict_mode="report_only")
            self.assertEqual(plan_report.per_discipline["ELE"]["skipped_conflicts"], 1)


if __name__ == "__main__":
    unittest.main()
