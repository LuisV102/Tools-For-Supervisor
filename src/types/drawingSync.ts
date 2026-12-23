export type RuleGroup = 'must_have' | 'include' | 'exclude' | 'uprev';
export type RuleSource = 'manual' | 'auto_approved';
export type DrawingStatus = 'active' | 'pending_review' | 'missing_folder' | 'ignored';
export type SuggestionStatus = 'pending' | 'accepted' | 'rejected';
export type ExportConflictMode = 'safe_rename' | 'report_only' | 'overwrite';

export interface RulePattern {
  id: string;
  group: RuleGroup;
  value: string;
  isRegex: boolean;
  enabled: boolean;
  source: RuleSource;
  note: string;
}

export type NamingHabitMode = 'folder_numbered' | 'flat_folder' | 'mixed' | 'unknown';

export interface DisciplineNamingProfile {
  dominantMode: NamingHabitMode;
  folderNumberedCount: number;
  flatFolderCount: number;
  datePatternsDetected: string[];
  prefixesDetected: string[];
  mixedUnnumberedRevs: number;
  overThreeRevs: number;
  upRevStampedCount: number;
  analyzedAt: string;
}

export interface DisciplineConfig {
  code: string;
  label: string;
  sourcePaths: string[];
  exportPath: string;
  extensions: string[];
  issueFolderKeywords: string[];
  drawingCodePrefix: string;
  active: boolean;
  sheetName: string;
  rules: RulePattern[];
  namingProfile?: DisciplineNamingProfile;
}

export interface RevisionCell {
  key: string;
  revNumber: number;
  slotLabel: string;
  slotIndex: number;
  date: string;
  fullPath: string;
  fileName: string;
  isUpRev: boolean;
  isLatest: boolean;
  sourceModifiedIso: string;
  candidateCount?: number;
  mergedFromCount?: number;
  stampedOver?: boolean;
  overwrittenFileName?: string;
  originLabel?: string;
}

export interface DrawingRow {
  id: string;
  discipline: string;
  rowType: string;
  dwgCode: string;
  folderName: string;
  displayName: string;
  status: DrawingStatus;
  cells: RevisionCell[];
  lastScannedAt: string;
  notes: string;
}

export interface PatternSuggestion {
  id: string;
  discipline: string;
  group: RuleGroup;
  pattern: string;
  isRegex: boolean;
  frequency: number;
  samples: string[];
  reason: string;
  status: SuggestionStatus;
}

export interface ExportConflict {
  discipline: string;
  fileName: string;
  sourcePath: string;
  drawingCode: string;
  collidesWithDrawing: string;
  resolvedFileName: string;
}

export interface ExportMissingComment {
  discipline: string;
  drawingCode: string;
  folderName: string;
  slotLabel: string;
}

export interface ExportDisciplineStats {
  uniqueFiles: number;
  copied: number;
  renamedConflicts: number;
  skippedConflicts: number;
  missingComment: number;
  failed: number;
}

export interface ExportReport {
  timestamp: string;
  mode: ExportConflictMode;
  dryRun: boolean;
  perDiscipline: Record<string, ExportDisciplineStats>;
  conflicts: ExportConflict[];
  missingComments: ExportMissingComment[];
  errors: { discipline: string; drawingCode: string; sourcePath: string; error: string }[];
}

export interface ScanSummary {
  discipline: string;
  scannedAt: string;
  totalFolders: number;
  totalFiles: number;
  updatedCells: number;
  newPendingRows: number;
  missingFolders: number;
  skippedExcluded: number;
  longPathsHandled: number;
  elapsedMs: number;
  unreachableRoots: string[];
}

export interface SyncState {
  version: string;
  generatedAt: string;
  disciplines: DisciplineConfig[];
  rows: DrawingRow[];
  suggestions: PatternSuggestion[];
  lastScans: ScanSummary[];
  exportHistory: ExportReport[];
}

export interface ScanInputFile {
  relativePath: string;
  lastModified?: number;
}

export const RULE_GROUP_LABELS: Record<RuleGroup, string> = {
  must_have: 'Bắt buộc chứa',
  include: 'Mẫu nhánh hợp lệ',
  exclude: 'Loại trừ (<>)',
  uprev: 'Dấu hiệu Up-Rev',
};

export const RULE_GROUP_LABELS_EN: Record<RuleGroup, string> = {
  must_have: 'Required token',
  include: 'Include pattern',
  exclude: 'Exclude (<>)',
  uprev: 'Up-Rev marker',
};

export const DRAWING_STATUS_LABELS: Record<DrawingStatus, string> = {
  active: 'Hoạt động',
  pending_review: 'Chờ duyệt · Mới',
  missing_folder: 'Thiếu thư mục',
  ignored: 'Đã bỏ qua',
};

export const DRAWING_STATUS_LABELS_EN: Record<DrawingStatus, string> = {
  active: 'Active',
  pending_review: 'Pending · New',
  missing_folder: 'Missing folder',
  ignored: 'Ignored',
};

export function getRuleGroupLabel(group: RuleGroup, language: 'vi' | 'en'): string {
  return language === 'en' ? RULE_GROUP_LABELS_EN[group] : RULE_GROUP_LABELS[group];
}

export function getDrawingStatusLabel(status: DrawingStatus, language: 'vi' | 'en'): string {
  return language === 'en' ? DRAWING_STATUS_LABELS_EN[status] : DRAWING_STATUS_LABELS[status];
}
