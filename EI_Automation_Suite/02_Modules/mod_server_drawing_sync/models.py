"""Data models for drawing status tracking, naming rules, suggestions, and reports."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any, Literal

RuleGroup = Literal["must_have", "include", "exclude", "uprev"]
RuleSource = Literal["manual", "auto_approved"]
DrawingStatus = Literal["active", "pending_review", "missing_folder", "ignored"]
SuggestionStatus = Literal["pending", "accepted", "rejected"]
ExportConflictMode = Literal["safe_rename", "report_only", "overwrite"]


@dataclass
class RulePattern:
    id: str
    group: RuleGroup
    value: str
    is_regex: bool = False
    enabled: bool = True
    source: RuleSource = "manual"
    note: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "RulePattern":
        return cls(
            id=str(data["id"]),
            group=data["group"],
            value=str(data["value"]),
            is_regex=bool(data.get("is_regex", False)),
            enabled=bool(data.get("enabled", True)),
            source=data.get("source", "manual"),
            note=str(data.get("note", "")),
        )


@dataclass
class DisciplineConfig:
    code: str
    label: str
    source_paths: list[str]
    export_path: str = ""
    extensions: list[str] = field(default_factory=lambda: ["pdf"])
    issue_folder_keywords: list[str] = field(default_factory=lambda: ["IFC"])
    drawing_code_prefix: str = ""
    active: bool = True
    sheet_name: str = ""
    rules: list[RulePattern] = field(default_factory=list)
    naming_profile: dict[str, Any] | None = None

    def resolved_sheet_name(self) -> str:
        return self.sheet_name or f"Files_{self.code.upper()}_Updating"

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["sheet_name"] = self.resolved_sheet_name()
        return data

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "DisciplineConfig":
        raw_profile = data.get("naming_profile")
        return cls(
            code=str(data["code"]).upper(),
            label=str(data.get("label", data["code"])),
            source_paths=[str(p) for p in data.get("source_paths", [])],
            export_path=str(data.get("export_path", "")),
            extensions=[str(e).lower().lstrip(".") for e in data.get("extensions", ["pdf"])],
            issue_folder_keywords=[str(k) for k in data.get("issue_folder_keywords", ["IFC"])],
            drawing_code_prefix=str(data.get("drawing_code_prefix", "")),
            active=bool(data.get("active", True)),
            sheet_name=str(data.get("sheet_name", "")),
            rules=[RulePattern.from_dict(r) for r in data.get("rules", [])],
            naming_profile=dict(raw_profile) if isinstance(raw_profile, dict) else None,
        )


@dataclass
class RevisionCell:
    key: str
    rev_number: int
    slot_label: str
    slot_index: int
    date: str
    full_path: str
    file_name: str
    is_uprev: bool = False
    is_latest: bool = False
    source_modified_iso: str = ""
    candidate_count: int | None = None
    merged_from_count: int | None = None
    stamped_over: bool | None = None
    overwritten_file_name: str | None = None
    origin_label: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "RevisionCell":
        cc = data.get("candidate_count")
        mc = data.get("merged_from_count")
        so = data.get("stamped_over")
        ofn = data.get("overwritten_file_name")
        ol = data.get("origin_label")
        return cls(
            key=str(data["key"]),
            rev_number=int(data["rev_number"]),
            slot_label=str(data["slot_label"]),
            slot_index=int(data.get("slot_index", 0)),
            date=str(data.get("date", "")),
            full_path=str(data.get("full_path", "")),
            file_name=str(data.get("file_name", "")),
            is_uprev=bool(data.get("is_uprev", False)),
            is_latest=bool(data.get("is_latest", False)),
            source_modified_iso=str(data.get("source_modified_iso", "")),
            candidate_count=int(cc) if isinstance(cc, int) else None,
            merged_from_count=int(mc) if isinstance(mc, int) else None,
            stamped_over=bool(so) if isinstance(so, bool) else None,
            overwritten_file_name=str(ofn) if isinstance(ofn, str) else None,
            origin_label=str(ol) if isinstance(ol, str) else None,
        )


@dataclass
class DrawingRow:
    id: str
    discipline: str
    row_type: str
    dwg_code: str
    folder_name: str
    display_name: str
    status: DrawingStatus = "active"
    cells: list[RevisionCell] = field(default_factory=list)
    last_scanned_at: str = ""
    notes: str = ""

    def latest_cell(self) -> RevisionCell | None:
        for cell in self.cells:
            if cell.is_latest:
                return cell
        return None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "DrawingRow":
        return cls(
            id=str(data["id"]),
            discipline=str(data["discipline"]).upper(),
            row_type=str(data.get("row_type", f"{data['discipline']}_Drawing")),
            dwg_code=str(data.get("dwg_code", "")),
            folder_name=str(data["folder_name"]),
            display_name=str(data.get("display_name", data["folder_name"])),
            status=data.get("status", "active"),
            cells=[RevisionCell.from_dict(c) for c in data.get("cells", [])],
            last_scanned_at=str(data.get("last_scanned_at", "")),
            notes=str(data.get("notes", "")),
        )


@dataclass
class PatternSuggestion:
    id: str
    discipline: str
    group: RuleGroup
    pattern: str
    is_regex: bool
    frequency: int
    samples: list[str]
    reason: str
    status: SuggestionStatus = "pending"

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "PatternSuggestion":
        return cls(
            id=str(data["id"]),
            discipline=str(data["discipline"]).upper(),
            group=data["group"],
            pattern=str(data["pattern"]),
            is_regex=bool(data.get("is_regex", False)),
            frequency=int(data.get("frequency", 0)),
            samples=[str(s) for s in data.get("samples", [])],
            reason=str(data.get("reason", "")),
            status=data.get("status", "pending"),
        )


@dataclass
class ExportConflict:
    discipline: str
    file_name: str
    source_path: str
    drawing_code: str
    collides_with_drawing: str
    resolved_file_name: str

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ExportReport:
    timestamp: str
    mode: ExportConflictMode
    dry_run: bool
    per_discipline: dict[str, dict[str, int]]
    conflicts: list[ExportConflict]
    missing_comments: list[dict[str, str]]
    errors: list[dict[str, str]]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ScanSummary:
    discipline: str
    scanned_at: str
    total_folders: int
    total_files: int
    updated_cells: int
    new_pending_rows: int
    missing_folders: int
    skipped_excluded: int
    long_paths_handled: int
    elapsed_ms: int
    unreachable_roots: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class SyncSnapshot:
    version: str
    generated_at: str
    disciplines: list[DisciplineConfig] = field(default_factory=list)
    rows: list[DrawingRow] = field(default_factory=list)
    suggestions: list[PatternSuggestion] = field(default_factory=list)
    last_scans: list[ScanSummary] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "SyncSnapshot":
        return cls(
            version=str(data.get("version", "2.0")),
            generated_at=str(data.get("generated_at", "")),
            disciplines=[DisciplineConfig.from_dict(d) for d in data.get("disciplines", [])],
            rows=[DrawingRow.from_dict(r) for r in data.get("rows", [])],
            suggestions=[PatternSuggestion.from_dict(s) for s in data.get("suggestions", [])],
            last_scans=[ScanSummary(**s) for s in data.get("last_scans", [])],
        )
