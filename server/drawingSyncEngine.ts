import ExcelJS from 'exceljs';
import { Buffer } from 'node:buffer';
import { randomBytes } from 'node:crypto';
import type {
  DisciplineConfig,
  DrawingRow,
  DrawingStatus,
  ExportConflict,
  ExportConflictMode,
  ExportDisciplineStats,
  ExportMissingComment,
  ExportReport,
  PatternSuggestion,
  RevisionCell,
  RuleGroup,
  RulePattern,
  ScanInputFile,
  ScanSummary,
  SyncState,
} from '../src/types/drawingSync';

const REV_TOKEN_RE = /(?<![A-Z0-9])REV[\s._-]*0*(\d+)(?![0-9])/gi;
const DWG_SIMPLE_RE = /DWG[\s._-]*0*(\d+)/i;
const DWG_FULL_RE = /([A-Z0-9]+(?:-[A-Z0-9]+)*-DWG-\d+|DWG[\s._-]*\d+)/i;
const UPREV_RE = /(?:UP[\s._-]*REV)/i;
const RLM_VARIANT_RE = /(?<![A-Z0-9])(RLMK|RLMU|RLM)[\s._-]*0*(\d+)?(?![0-9])/gi;
const REV_STYLE_RE = /(?:^|[\s._/-])((?:\d+\.?\s*)?REV[\s._-]*\d+)(?=$|[\s._/-])/gi;
const RLM_STYLE_RE = /(?:^|[\s._/-])((?:0?\d+\.?\s*)?(?:RLMK|RLMU|RLM)(?:[\s._-]*(?:UP[\s._-]*REV|\d+))?)(?=$|[\s._/-])/gi;
const PREFIX_TOKEN_RE = /([A-Z0-9]{2,}(?:-[A-Z0-9]{2,})+)/gi;

const EXCLUSION_HINTS: Array<{ keyword: string; reason: string }> = [
  { keyword: 'Check List', reason: 'Thường là bảng kiểm nội bộ, không phải bản vẽ phát hành.' },
  { keyword: 'Checklist', reason: 'Thường là tệp checklist cần loại trừ khỏi danh sách bản vẽ.' },
  { keyword: 'Transmittal', reason: 'Thường là phiếu giao nhận hồ sơ.' },
  { keyword: 'Comment Sheet', reason: 'Thường là bảng phản hồi nhận xét, không phải bản vẽ.' },
  { keyword: 'Superseded', reason: 'Thư mục lưu trữ phiên bản cũ đã bị thay thế.' },
  { keyword: 'Backup', reason: 'Thư mục sao lưu tạm.' },
];

export function normalizeAlnum(text: string): string {
  return text.toUpperCase().replace(/[^A-Z0-9]+/g, '');
}

function makeId(prefix: string): string {
  return `${prefix}_${randomBytes(4).toString('hex')}`;
}

export function extractDrawingCode(fullName: string, discipline: string): string {
  const dept = discipline.trim().toUpperCase();
  const match = DWG_SIMPLE_RE.exec(fullName);
  if (!match) return '';
  const digits = /\d+/.exec(match[0]);
  if (!digits) return '';
  return dept ? `${dept}-DWG-${digits[0]}` : `DWG-${digits[0]}`;
}

function extractNumericDwgToken(dwgCode: string): string {
  const match = DWG_SIMPLE_RE.exec(dwgCode);
  if (!match) return '';
  const digits = /\d+/.exec(match[0]);
  return digits ? `DWG${digits[0]}` : '';
}

export function parseRevisionNumber(text: string): number | null {
  REV_TOKEN_RE.lastIndex = 0;
  let best: number | null = null;
  let match: RegExpExecArray | null;
  while ((match = REV_TOKEN_RE.exec(text)) !== null) {
    const num = Number(match[1]);
    if (Number.isFinite(num) && (best === null || num > best)) {
      best = num;
    }
  }
  return best;
}

function formatRevPrefix(revNumber: number): string {
  return `Rev${String(revNumber).padStart(2, '0')}`;
}

export function routeRevisionSlot(
  revNumber: number,
  text: string,
  isUpRev: boolean,
  slotStyle: 'RLMK' | 'RLM',
): { slotLabel: string; slotIndex: number } {
  const prefix = formatRevPrefix(revNumber);
  if (isUpRev) {
    return { slotLabel: `${prefix}_UpRev`, slotIndex: 99 };
  }
  RLM_VARIANT_RE.lastIndex = 0;
  const matches: Array<{ base: string; num?: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = RLM_VARIANT_RE.exec(text)) !== null) {
    matches.push({ base: m[1].toUpperCase(), num: m[2] });
  }
  if (matches.length === 0) {
    return { slotLabel: prefix, slotIndex: 0 };
  }
  const numbered = matches.filter((item) => item.num !== undefined);
  const chosen = numbered.length > 0 ? numbered[numbered.length - 1] : matches[matches.length - 1];
  if (chosen.num) {
    const slotIndex = Number(chosen.num);
    const labelBase =
      slotStyle === 'RLMK' && (chosen.base === 'RLMK' || chosen.base === 'RLMU') ? 'RLMK' : chosen.base;
    return { slotLabel: `${prefix}_${labelBase}${slotIndex}`, slotIndex };
  }
  const labelBase = slotStyle === 'RLM' ? 'RLM' : chosen.base;
  return { slotLabel: `${prefix}_${labelBase}`, slotIndex: 1 };
}

function matchesWildcardOrText(rule: RulePattern, target: string): boolean {
  const raw = rule.value.trim();
  if (!raw) return false;
  if (rule.isRegex) {
    try {
      return new RegExp(raw, 'i').test(target);
    } catch {
      return false;
    }
  }
  if (raw.includes('*') || raw.includes('?')) {
    const escaped = raw
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*/g, '.*')
      .replace(/\?/g, '.');
    try {
      return new RegExp(escaped, 'i').test(target);
    } catch {
      return false;
    }
  }
  const normRule = normalizeAlnum(raw);
  return Boolean(normRule) && normalizeAlnum(target).includes(normRule);
}

function isUpRevMatch(text: string, rules: RulePattern[]): boolean {
  if (UPREV_RE.test(text)) return true;
  return rules
    .filter((r) => r.enabled && r.group === 'uprev')
    .some((r) => matchesWildcardOrText(r, text));
}

function recomputeLatestFlags(cells: RevisionCell[]): void {
  if (cells.length === 0) return;
  let bestIdx = 0;
  for (let i = 0; i < cells.length; i += 1) {
    cells[i].isLatest = false;
    const cur = cells[i];
    const best = cells[bestIdx];
    const curScore = [cur.revNumber, cur.isUpRev ? 1 : 0, cur.slotIndex];
    const bestScore = [best.revNumber, best.isUpRev ? 1 : 0, best.slotIndex];
    let better = false;
    for (let j = 0; j < curScore.length; j += 1) {
      if (curScore[j] !== bestScore[j]) {
        better = curScore[j] > bestScore[j];
        break;
      }
    }
    if (!better && curScore.every((v, j) => v === bestScore[j])) {
      better = (cur.sourceModifiedIso || '') > (best.sourceModifiedIso || '');
    }
    if (better) bestIdx = i;
  }
  cells[bestIdx].isLatest = true;
}

function sortCells(cells: RevisionCell[]): RevisionCell[] {
  return [...cells].sort((a, b) => {
    if (a.revNumber !== b.revNumber) return a.revNumber - b.revNumber;
    if (a.slotIndex !== b.slotIndex) return a.slotIndex - b.slotIndex;
    return a.slotLabel.localeCompare(b.slotLabel);
  });
}

function makeCell(
  revNumber: number,
  slotLabel: string,
  slotIndex: number,
  date: string,
  fullPath: string,
  isUpRev = false,
): RevisionCell {
  const parts = fullPath.split(/[\\/]/);
  const fileName = parts[parts.length - 1] || '';
  return {
    key: `${String(revNumber).padStart(2, '0')}:${slotIndex}:${slotLabel}`,
    revNumber,
    slotLabel,
    slotIndex,
    date,
    fullPath,
    fileName,
    isUpRev,
    isLatest: false,
    sourceModifiedIso: '',
  };
}

function formatDateDdMmYy(ms?: number): string {
  const d = ms ? new Date(ms) : new Date();
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const yy = String(d.getUTCFullYear()).slice(-2);
  return `${dd}-${mm}-${yy}`;
}

export function createInitialSyncState(): SyncState {
  const now = new Date().toISOString();

  const eleRules: RulePattern[] = [
    { id: 'ele_r1', group: 'include', value: '0?. Rev.0?', isRegex: false, enabled: true, source: 'manual', note: 'Từ Config_Files_Updating_V2 cột B' },
    { id: 'ele_r2', group: 'include', value: '?. RLMU *', isRegex: false, enabled: true, source: 'manual', note: 'Cột C' },
    { id: 'ele_r3', group: 'include', value: '0?. RLMU *', isRegex: false, enabled: true, source: 'manual', note: 'Cột C' },
    { id: 'ele_r4', group: 'include', value: 'RLMK *', isRegex: false, enabled: true, source: 'manual', note: 'Cột C' },
    { id: 'ele_r5', group: 'include', value: 'RLMK*', isRegex: false, enabled: true, source: 'manual', note: 'Cột C' },
    { id: 'ele_r6', group: 'include', value: 'RLMK-*', isRegex: false, enabled: true, source: 'manual', note: 'Cột C' },
    { id: 'ele_r7', group: 'include', value: 'RLMU *', isRegex: false, enabled: true, source: 'manual', note: 'Cột C' },
    { id: 'ele_r8', group: 'include', value: 'RLMU*', isRegex: false, enabled: true, source: 'manual', note: 'Cột C' },
    { id: 'ele_r9', group: 'uprev', value: 'RLMK UpRev', isRegex: false, enabled: true, source: 'manual', note: 'Bảo vệ bản nâng cấp Up-Rev' },
    { id: 'ele_r10', group: 'uprev', value: 'RLMK UP-REV', isRegex: false, enabled: true, source: 'manual', note: 'Bảo vệ bản nâng cấp Up-Rev' },
    { id: 'ele_r11', group: 'uprev', value: 'RLMK_UpRev', isRegex: false, enabled: true, source: 'manual', note: 'Bảo vệ bản nâng cấp Up-Rev' },
    { id: 'ele_r12', group: 'exclude', value: 'Check List', isRegex: false, enabled: true, source: 'manual', note: 'Thay cho <>Check List' },
    { id: 'ele_r13', group: 'exclude', value: 'Checklist', isRegex: false, enabled: true, source: 'manual', note: 'Thay cho <>Checklist' },
    { id: 'ele_r14', group: 'exclude', value: 'Shop Drawing Checklist.pdf', isRegex: false, enabled: true, source: 'manual', note: 'Thay cho <>Shop Drawing Checklist.pdf' },
    { id: 'ele_r15', group: 'must_have', value: 'F4-PTSC-ELE-DWG', isRegex: false, enabled: true, source: 'manual', note: 'Tiền tố bắt buộc bộ môn ELE' },
    { id: 'ele_r16', group: 'must_have', value: 'Cable Schedule', isRegex: false, enabled: true, source: 'manual', note: 'Tệp bảng cáp hợp lệ' },
  ];

  const insRules: RulePattern[] = [
    { id: 'ins_r1', group: 'include', value: 'Rev0?', isRegex: false, enabled: true, source: 'manual', note: 'Từ Config_Files_Updating_V2 cột I' },
    { id: 'ins_r2', group: 'include', value: 'RLMU', isRegex: false, enabled: true, source: 'manual', note: 'Cột J' },
    { id: 'ins_r3', group: 'include', value: '_RLMU', isRegex: false, enabled: true, source: 'manual', note: 'Cột J' },
    { id: 'ins_r4', group: 'must_have', value: 'F4-PTSC-SCA-DWG', isRegex: false, enabled: true, source: 'manual', note: 'Tiền tố bắt buộc bộ môn INS' },
    { id: 'ins_r5', group: 'must_have', value: 'Cable Schedule', isRegex: false, enabled: true, source: 'manual', note: 'Tệp bảng cáp hợp lệ' },
    { id: 'ins_r6', group: 'exclude', value: 'Checklist', isRegex: false, enabled: true, source: 'manual', note: 'Loại trừ bảng kiểm' },
  ];

  const disciplines: DisciplineConfig[] = [
    {
      code: 'ELE',
      label: 'Electrical (ELE)',
      sourcePaths: ['U:\\02. ELE'],
      exportPath: 'D:\\Tambui\\7_Project\\Formosa\\Export_ELE',
      extensions: ['pdf'],
      issueFolderKeywords: ['IFC'],
      drawingCodePrefix: 'F4-PTSC-ELE-DWG',
      active: true,
      sheetName: 'Files_ELE_Updating',
      rules: eleRules,
    },
    {
      code: 'INS',
      label: 'Instrumentation (INS)',
      sourcePaths: ['U:\\05.INS'],
      exportPath: 'D:\\Tambui\\7_Project\\Formosa\\Export_INS',
      extensions: ['pdf'],
      issueFolderKeywords: ['IFC'],
      drawingCodePrefix: 'F4-PTSC-SCA-DWG',
      active: true,
      sheetName: 'Files_INS_Updating',
      rules: insRules,
    },
  ];

  const rawRows: Array<Omit<DrawingRow, 'lastScannedAt'>> = [
    {
      id: 'ele_1',
      discipline: 'ELE',
      rowType: 'ELE_Drawing',
      dwgCode: 'ELE-DWG-00001',
      folderName: '01. F4-PTSC-ELE-DWG-00001-SD_Typical Drawing - Cable Management - P0',
      displayName: '01. F4-PTSC-ELE-DWG-00001-SD_Typical Drawing - Cable Management - P0',
      status: 'active',
      notes: '',
      cells: [
        makeCell(1, 'Rev01', 0, '06-04-26', 'U:\\02. ELE\\01. F4-PTSC-ELE-DWG-00001\\IFC\\01. Rev.01\\F4-PTSC-ELE-DWG-00001_Rev01.pdf'),
        makeCell(2, 'Rev02', 0, '08-05-26', 'U:\\02. ELE\\01. F4-PTSC-ELE-DWG-00001\\IFC\\02. Rev.02\\F4-PTSC-ELE-DWG-00001_Rev02.pdf'),
        makeCell(3, 'Rev03', 0, '22-05-26', 'U:\\02. ELE\\01. F4-PTSC-ELE-DWG-00001\\IFC\\03. Rev.03\\F4-PTSC-ELE-DWG-00001_Rev03.pdf'),
        makeCell(3, 'Rev03_RLMK1', 1, '18-06-26', 'U:\\02. ELE\\01. F4-PTSC-ELE-DWG-00001\\IFC\\03. Rev.03\\RLMK1\\F4-PTSC-ELE-DWG-00001_Rev03_RLMK1.pdf'),
        makeCell(3, 'Rev03_RLMK2', 2, '29-07-26', 'U:\\02. ELE\\01. F4-PTSC-ELE-DWG-00001\\IFC\\03. Rev.03\\RLMK2\\F4-PTSC-ELE-DWG-00001_Rev03_RLMK2.pdf'),
        makeCell(3, 'Rev03_RLMK3', 3, '12-08-26', 'U:\\02. ELE\\01. F4-PTSC-ELE-DWG-00001\\IFC\\03. Rev.03\\RLMK3\\F4-PTSC-ELE-DWG-00001_Rev03_RLMK3.pdf'),
        makeCell(10, 'Rev10_UpRev', 99, '15-12-26', 'U:\\02. ELE\\01. F4-PTSC-ELE-DWG-00001\\IFC\\10. Rev.10\\RLMK_UpRev\\F4-PTSC-ELE-DWG-00001_Rev10_UpRev.pdf', true),
      ],
    },
    {
      id: 'ele_3',
      discipline: 'ELE',
      rowType: 'ELE_Drawing',
      dwgCode: 'ELE-DWG-00003',
      folderName: '03. F4-PTSC-ELE-DWG-00003-SD_Typical Drawing - Earthing, Bonding and Lightning System - P0',
      displayName: '03. F4-PTSC-ELE-DWG-00003-SD_Typical Drawing - Earthing, Bonding and Lightning System - P0',
      status: 'active',
      notes: '',
      cells: [
        makeCell(1, 'Rev01', 0, '30-01-26', 'U:\\02. ELE\\03. F4-PTSC-ELE-DWG-00003\\IFC\\01. Rev.01\\F4-PTSC-ELE-DWG-00003_Rev01.pdf'),
        makeCell(1, 'Rev01_RLMK1', 1, '28-04-26', 'U:\\02. ELE\\03. F4-PTSC-ELE-DWG-00003\\IFC\\01. Rev.01\\RLMK1\\F4-PTSC-ELE-DWG-00003_Rev01_RLMK1.pdf'),
        makeCell(1, 'Rev01_RLMK2', 2, '04-06-26', 'U:\\02. ELE\\03. F4-PTSC-ELE-DWG-00003\\IFC\\01. Rev.01\\RLMK2\\F4-PTSC-ELE-DWG-00003_Rev01_RLMK2.pdf'),
        makeCell(2, 'Rev02', 0, '24-06-26', 'U:\\02. ELE\\03. F4-PTSC-ELE-DWG-00003\\IFC\\02. Rev.02\\F4-PTSC-ELE-DWG-00003_Rev02.pdf'),
        makeCell(2, 'Rev02_RLMK1', 1, '29-06-26', 'U:\\02. ELE\\03. F4-PTSC-ELE-DWG-00003\\IFC\\02. Rev.02\\RLMK1\\F4-PTSC-ELE-DWG-00003_Rev02_RLMK1.pdf'),
        makeCell(2, 'Rev02_RLMK2', 2, '21-10-26', 'U:\\02. ELE\\03. F4-PTSC-ELE-DWG-00003\\IFC\\02. Rev.02\\RLMK2\\F4-PTSC-ELE-DWG-00003_Rev02_RLMK2.pdf'),
        makeCell(3, 'Rev03', 0, '10-12-26', 'U:\\02. ELE\\03. F4-PTSC-ELE-DWG-00003\\IFC\\03. Rev.03\\F4-PTSC-ELE-DWG-00003_Rev03.pdf'),
      ],
    },
    {
      id: 'ele_6',
      discipline: 'ELE',
      rowType: 'ELE_Drawing',
      dwgCode: 'ELE-DWG-00006',
      folderName: '06. F4-PTSC-ELE-DWG-00006-SD_Typical Drawing - MV Cable Inline Joints - P0',
      displayName: '06. F4-PTSC-ELE-DWG-00006-SD_Typical Drawing - MV Cable Inline Joints - P0',
      status: 'active',
      notes: 'Mô phỏng ô có ngày nhưng thiếu Comment đường dẫn để kiểm tra cảnh báo Export.',
      cells: [makeCell(1, 'Rev01', 0, '03-07-26', '')],
    },
    {
      id: 'ele_22',
      discipline: 'ELE',
      rowType: 'ELE_Drawing',
      dwgCode: 'ELE-DWG-20008',
      folderName: '22. F4-PTSC-ELE-DWG-20008-SD_Layout Drawing - Penetration and MCT Frame - Roof Deck - P2',
      displayName: '22. F4-PTSC-ELE-DWG-20008-SD_Layout Drawing - Penetration and MCT Frame - Roof Deck - P2',
      status: 'active',
      notes: 'Đường dẫn dài (>260 ký tự trên Windows) — được xử lý tự động qua chuẩn \\\\?\\',
      cells: [
        makeCell(1, 'Rev01', 0, '04-03-26', 'U:\\02. ELE\\22. F4-PTSC-ELE-DWG-20008-SD_Layout Drawing - Penetration and MCT Frame - Roof Deck - P2\\IFC\\01. Rev.01\\F4-PTSC-ELE-DWG-20008_Rev01.pdf'),
        makeCell(2, 'Rev02', 0, '01-04-26', 'U:\\02. ELE\\22. F4-PTSC-ELE-DWG-20008-SD_Layout Drawing - Penetration and MCT Frame - Roof Deck - P2\\02_Issued_For_Construction_Long_Subfolder_Engineering_Archive_2026\\IFC\\02. Rev.02\\RLMK_Updated_For_Client_Review_Final\\F4-PTSC-ELE-DWG-20008_Rev02.pdf'),
      ],
    },
    {
      id: 'ele_29',
      discipline: 'ELE',
      rowType: 'ELE_Drawing',
      dwgCode: 'ELE-DWG-10008',
      folderName: '29. F4-PTSC-ELE-DWG-10008-SD_Layout and Detail Drawing - Welded Support - Cable Deck - P1',
      displayName: '29. F4-PTSC-ELE-DWG-10008-SD_Layout and Detail Drawing - Welded Support - Cable Deck - P1',
      status: 'active',
      notes: '',
      cells: [
        makeCell(1, 'Rev01', 0, '02-03-26', 'U:\\02. ELE\\29. F4-PTSC-ELE-DWG-10008\\IFC\\01. Rev.01\\F4-PTSC-ELE-DWG-10008_Rev01.pdf'),
        makeCell(1, 'Rev01_RLMK1', 1, '06-05-26', 'U:\\02. ELE\\29. F4-PTSC-ELE-DWG-10008\\IFC\\01. Rev.01\\RLMK1\\F4-PTSC-ELE-DWG-10008_Rev01_RLMK1.pdf'),
        makeCell(2, 'Rev02', 0, '29-07-26', 'U:\\02. ELE\\29. F4-PTSC-ELE-DWG-10008\\IFC\\02. Rev.02\\F4-PTSC-ELE-DWG-10008_Rev02.pdf'),
        makeCell(2, 'Rev02_RLMK3', 3, '05-12-26', 'U:\\02. ELE\\29. F4-PTSC-ELE-DWG-10008\\IFC\\02. Rev.02\\RLMK3\\F4-PTSC-ELE-DWG-10008_Rev02_RLMK3.pdf'),
        makeCell(3, 'Rev03', 0, '05-12-26', 'U:\\02. ELE\\29. F4-PTSC-ELE-DWG-10008\\IFC\\03. Rev.03\\F4-PTSC-ELE-DWG-10008_Rev03.pdf'),
      ],
    },
    {
      id: 'ele_39',
      discipline: 'ELE',
      rowType: 'ELE_Drawing',
      dwgCode: 'ELE-DWG-40005',
      folderName: '39. F4-PTSC-ELE-DWG-40005-SD_Layout Drawing - Earthing, Bonding and Lightning System - Cellar Deck and Jacket - P4',
      displayName: '39. F4-PTSC-ELE-DWG-40005-SD_Layout Drawing - Earthing, Bonding and Lightning System - Cellar Deck and Jacket - P4',
      status: 'missing_folder',
      notes: 'Không tìm thấy thư mục trên ổ mạng U:\\02. ELE (tương ứng dòng tô đỏ trên Excel).',
      cells: [],
    },
    {
      id: 'ele_43',
      discipline: 'ELE',
      rowType: 'ELE_Drawing',
      dwgCode: 'ELE-DWG-10012',
      folderName: '43. F4-PTSC-ELE-DWG-10012-SD_Layout Drawing - Earthing, Bonding and Lightning System - Main Deck - P1',
      displayName: '43. F4-PTSC-ELE-DWG-10012-SD_Layout Drawing - Earthing, Bonding and Lightning System - Main Deck - P1',
      status: 'active',
      notes: '',
      cells: [
        makeCell(1, 'Rev01', 0, '08-04-26', 'U:\\02. ELE\\43. F4-PTSC-ELE-DWG-10012\\IFC\\01. Rev.01\\Cable_Schedule_Latest.pdf'),
        makeCell(2, 'Rev02_RLMK2', 2, '14-10-26', 'U:\\02. ELE\\43. F4-PTSC-ELE-DWG-10012\\IFC\\02. Rev.02\\RLMK2\\Cable_Schedule_Latest.pdf'),
      ],
    },
    {
      id: 'ele_93_new',
      discipline: 'ELE',
      rowType: 'ELE_Drawing',
      dwgCode: 'ELE-DWG-50001',
      folderName: '93. F4-PTSC-ELE-DWG-50001-SD_Layout Drawing - Solar Lighting Extension - Roof Deck - P1',
      displayName: '93. F4-PTSC-ELE-DWG-50001-SD_Layout Drawing - Solar Lighting Extension - Roof Deck - P1',
      status: 'pending_review',
      notes: 'Tự động phát hiện thư mục mới (#93 sau 92 thư mục cũ). Vui lòng duyệt hoặc bỏ qua.',
      cells: [
        makeCell(1, 'Rev01', 0, '21-12-26', 'U:\\02. ELE\\93. F4-PTSC-ELE-DWG-50001\\IFC\\01. Rev.01\\Cable_Schedule_Latest.pdf'),
      ],
    },
    {
      id: 'ins_1',
      discipline: 'INS',
      rowType: 'INS_Drawing',
      dwgCode: 'INS-DWG-00003',
      folderName: '01. F4-PTSC-SCA-DWG-00003-SD_Typical Drawing - Telecommunication System - P0',
      displayName: '01. F4-PTSC-SCA-DWG-00003-SD_Typical Drawing - Telecommunication System - P0',
      status: 'active',
      notes: '',
      cells: [
        makeCell(1, 'Rev01', 0, '11-03-26', 'U:\\05.INS\\01. F4-PTSC-SCA-DWG-00003\\IFC\\Rev01\\F4-PTSC-SCA-DWG-00003_Rev01.pdf'),
        makeCell(1, 'Rev01_RLM', 1, '13-04-26', 'U:\\05.INS\\01. F4-PTSC-SCA-DWG-00003\\IFC\\Rev01\\_RLMU\\F4-PTSC-SCA-DWG-00003_Rev01_RLMU.pdf'),
        makeCell(2, 'Rev02', 0, '09-07-26', 'U:\\05.INS\\01. F4-PTSC-SCA-DWG-00003\\IFC\\Rev02\\F4-PTSC-SCA-DWG-00003_Rev02.pdf'),
        makeCell(2, 'Rev02_RLM', 1, '30-07-26', 'U:\\05.INS\\01. F4-PTSC-SCA-DWG-00003\\IFC\\Rev02\\_RLMU\\F4-PTSC-SCA-DWG-00003_Rev02_RLMU.pdf'),
        makeCell(3, 'Rev03', 0, '05-08-26', 'U:\\05.INS\\01. F4-PTSC-SCA-DWG-00003\\IFC\\Rev03\\F4-PTSC-SCA-DWG-00003_Rev03.pdf'),
        makeCell(4, 'Rev04_RLM', 1, '07-12-26', 'U:\\05.INS\\01. F4-PTSC-SCA-DWG-00003\\IFC\\Rev04\\_RLMU\\F4-PTSC-SCA-DWG-00003_Rev04_RLMU.pdf'),
        makeCell(4, 'Rev04_RLM2', 2, '16-12-26', 'U:\\05.INS\\01. F4-PTSC-SCA-DWG-00003\\IFC\\Rev04\\RLMU2\\F4-PTSC-SCA-DWG-00003_Rev04_RLMU2.pdf'),
      ],
    },
    {
      id: 'ins_10',
      discipline: 'INS',
      rowType: 'INS_Drawing',
      dwgCode: 'INS-DWG-10006',
      folderName: '10. F4-PTSC-SCA-DWG-10006-SD Tray Ladder Welded Support Layout And Detail - Main Deck - P1',
      displayName: '10. F4-PTSC-SCA-DWG-10006-SD Tray Ladder Welded Support Layout And Detail - Main Deck - P1',
      status: 'active',
      notes: '',
      cells: [
        makeCell(1, 'Rev01', 0, '17-03-26', 'U:\\05.INS\\10. F4-PTSC-SCA-DWG-10006\\IFC\\Rev01\\F4-PTSC-SCA-DWG-10006_Rev01.pdf'),
        makeCell(1, 'Rev01_RLM', 1, '23-03-26', 'U:\\05.INS\\10. F4-PTSC-SCA-DWG-10006\\IFC\\Rev01\\RLMU\\F4-PTSC-SCA-DWG-10006_Rev01_RLMU.pdf'),
        makeCell(2, 'Rev02', 0, '24-03-26', 'U:\\05.INS\\10. F4-PTSC-SCA-DWG-10006\\IFC\\Rev02\\F4-PTSC-SCA-DWG-10006_Rev02.pdf'),
        makeCell(3, 'Rev03_RLM', 1, '14-04-26', 'U:\\05.INS\\10. F4-PTSC-SCA-DWG-10006\\IFC\\Rev03\\RLMU\\F4-PTSC-SCA-DWG-10006_Rev03_RLMU.pdf'),
        makeCell(4, 'Rev04', 0, '07-05-26', 'U:\\05.INS\\10. F4-PTSC-SCA-DWG-10006\\IFC\\Rev04\\F4-PTSC-SCA-DWG-10006_Rev04.pdf'),
      ],
    },
    {
      id: 'ins_22',
      discipline: 'INS',
      rowType: 'INS_Drawing',
      dwgCode: 'INS-DWG-10009',
      folderName: '22. F4-PTSC-SCA-DWG-10009-SD - Instrument & Telecom Earthing Layout - Main Deck - P1',
      displayName: '22. F4-PTSC-SCA-DWG-10009-SD - Instrument & Telecom Earthing Layout - Main Deck - P1',
      status: 'active',
      notes: '',
      cells: [
        makeCell(1, 'Rev01', 0, '06-04-26', 'U:\\05.INS\\22. F4-PTSC-SCA-DWG-10009\\IFC\\Rev01\\F4-PTSC-SCA-DWG-10009_Rev01.pdf'),
        makeCell(1, 'Rev01_RLM', 1, '27-07-26', 'U:\\05.INS\\22. F4-PTSC-SCA-DWG-10009\\IFC\\Rev01\\_RLMU\\F4-PTSC-SCA-DWG-10009_Rev01_RLMU.pdf'),
      ],
    },
  ];

  const rows: DrawingRow[] = rawRows.map((row) => {
    const sorted = sortCells(row.cells);
    recomputeLatestFlags(sorted);
    return {
      ...row,
      cells: sorted,
      lastScannedAt: now,
    };
  });

  const suggestions: PatternSuggestion[] = [
    {
      id: 'sug_ele_rlmk_dash',
      discipline: 'ELE',
      group: 'include',
      pattern: 'RLMK_0*',
      isRegex: false,
      frequency: 14,
      samples: [
        '01. F4-PTSC-ELE-DWG-00001/IFC/03. Rev.03/RLMK_01',
        '29. F4-PTSC-ELE-DWG-10008/IFC/02. Rev.02/RLMK_02',
      ],
      reason: 'Phát hiện kiểu đặt tên nhánh RLMK kèm gạch dưới và số 2 chữ số.',
      status: 'pending',
    },
    {
      id: 'sug_ele_transmittal',
      discipline: 'ELE',
      group: 'exclude',
      pattern: 'Transmittal',
      isRegex: false,
      frequency: 6,
      samples: [
        '03. F4-PTSC-ELE-DWG-00003/IFC/Transmittal_Sheet.pdf',
      ],
      reason: 'Thường là phiếu giao nhận hồ sơ, nên đưa vào danh sách loại trừ.',
      status: 'pending',
    },
    {
      id: 'sug_ins_uprev',
      discipline: 'INS',
      group: 'uprev',
      pattern: 'RLMU_UpRev',
      isRegex: false,
      frequency: 5,
      samples: [
        '01. F4-PTSC-SCA-DWG-00003/IFC/Rev04/RLMU_UpRev',
      ],
      reason: 'Phát hiện biến thể Up-Rev cho INS cần bảo vệ không bị ghi đè.',
      status: 'pending',
    },
  ];

  const lastScans: ScanSummary[] = [
    {
      discipline: 'ELE',
      scannedAt: now,
      totalFolders: 93,
      totalFiles: 148,
      updatedCells: 18,
      newPendingRows: 1,
      missingFolders: 1,
      skippedExcluded: 12,
      longPathsHandled: 1,
      elapsedMs: 42,
      unreachableRoots: [],
    },
    {
      discipline: 'INS',
      scannedAt: now,
      totalFolders: 43,
      totalFiles: 76,
      updatedCells: 9,
      newPendingRows: 0,
      missingFolders: 0,
      skippedExcluded: 5,
      longPathsHandled: 0,
      elapsedMs: 28,
      unreachableRoots: [],
    },
  ];

  return {
    version: '2.0',
    generatedAt: now,
    disciplines,
    rows,
    suggestions,
    lastScans,
    exportHistory: [],
  };
}

export function analyzeSuggestionsFromPaths(
  discipline: DisciplineConfig,
  samplePaths: string[],
): PatternSuggestion[] {
  const existingNorms = new Set(
    discipline.rules.map((r) => `${r.group}:${normalizeAlnum(r.value)}`),
  );
  const buckets = new Map<string, { group: RuleGroup; pattern: string; reason: string; count: number; samples: string[] }>();

  const add = (group: RuleGroup, pattern: string, sample: string, reason: string) => {
    const cleaned = pattern.trim();
    if (!cleaned) return;
    if (existingNorms.has(`${group}:${normalizeAlnum(cleaned)}`)) return;
    const key = `${group}|${cleaned.toLowerCase()}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      if (existing.samples.length < 3 && !existing.samples.includes(sample)) {
        existing.samples.push(sample);
      }
    } else {
      buckets.set(key, { group, pattern: cleaned, reason, count: 1, samples: [sample] });
    }
  };

  for (const rawPath of samplePaths) {
    const segments = rawPath.split(/[\\/]/).filter(Boolean);
    for (const seg of segments) {
      REV_STYLE_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = REV_STYLE_RE.exec(seg)) !== null) {
        add(
          'include',
          m[1].replace(/\d/g, '?'),
          rawPath,
          'Phát hiện cấu trúc thư mục/tệp Revision lặp lại trong dữ liệu quét.',
        );
      }

      RLM_STYLE_RE.lastIndex = 0;
      while ((m = RLM_STYLE_RE.exec(seg)) !== null) {
        const tok = m[1].trim();
        if (/UP/i.test(tok) && /REV/i.test(tok)) {
          add('uprev', tok, rawPath, 'Phát hiện biến thể Up-Rev cần bảo vệ không bị ghi đè.');
        } else {
          add('include', tok.replace(/\d+/g, '*'), rawPath, 'Phát hiện nhánh đánh dấu RLM/RLMK/RLMU mới.');
        }
      }

      const normSeg = normalizeAlnum(seg);
      for (const hint of EXCLUSION_HINTS) {
        if (normSeg.includes(normalizeAlnum(hint.keyword))) {
          add('exclude', hint.keyword, rawPath, hint.reason);
        }
      }

      PREFIX_TOKEN_RE.lastIndex = 0;
      while ((m = PREFIX_TOKEN_RE.exec(seg)) !== null) {
        const tok = m[1].toUpperCase().replace(/-\d+$/, '');
        if (tok.length >= 8 && tok.includes('DWG')) {
          add('must_have', tok, rawPath, 'Tiền tố mã bản vẽ xuất hiện lặp lại trong danh sách tệp.');
        }
      }
    }
  }

  return Array.from(buckets.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 24)
    .map((item) => ({
      id: makeId(`sug_${discipline.code.toLowerCase()}`),
      discipline: discipline.code,
      group: item.group,
      pattern: item.pattern,
      isRegex: false,
      frequency: item.count,
      samples: item.samples,
      reason: item.reason,
      status: 'pending' as const,
    }));
}

export function extractFullFolderNameFromPath(
  rawPath: string,
  issueKeywords: string[] = ['IFC'],
  rootPaths: string[] = [],
): string {
  let cleaned = rawPath.trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/');
  cleaned = cleaned.replace(/^\/\/\?\/UNC\//i, '//').replace(/^\/\/\?\//, '');
  if (!cleaned) return '';

  // Strip matching discipline root prefix if provided
  for (const root of rootPaths) {
    const cleanRoot = root.trim().replace(/^["']|["']$/g, '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (!cleanRoot) continue;
    if (cleaned.toLowerCase().startsWith(cleanRoot.toLowerCase() + '/')) {
      cleaned = cleaned.slice(cleanRoot.length + 1);
      break;
    }
  }

  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length === 0) return '';

  // Remove drive letter (e.g. "U:") if still present
  const normalizedParts = parts[0].match(/^[A-Za-z]:$/) ? parts.slice(1) : parts;
  if (normalizedParts.length === 0) return '';

  // Remove file segment if last part looks like a file (e.g. .pdf, .dwg, .xlsx)
  const last = normalizedParts[normalizedParts.length - 1];
  const folderParts =
    /\.(pdf|dwg|dxf|xlsx|xls|doc|docx|zip|rar)$/i.test(last) && normalizedParts.length > 1
      ? normalizedParts.slice(0, -1)
      : normalizedParts;

  // Prefer the segment explicitly containing DWG (always the full drawing folder name)
  const dwgSeg = folderParts.find((seg) => DWG_SIMPLE_RE.test(seg));
  if (dwgSeg) return dwgSeg;

  // Otherwise stop right before issue/rev/RLM subfolder markers
  const issueNorms = issueKeywords.map(normalizeAlnum).filter(Boolean);
  for (let i = 0; i < folderParts.length; i += 1) {
    const seg = folderParts[i];
    const segNorm = normalizeAlnum(seg);
    const isSubMarker =
      issueNorms.some((kw) => segNorm === kw || segNorm.includes('IFC')) ||
      /^(\d+\.?\s*)?REV[\s._-]*\d+/i.test(seg) ||
      /^(0?\d+\.?\s*)?(RLMK|RLMU|RLM)/i.test(seg);
    if (isSubMarker && i > 0) {
      return folderParts[i - 1];
    }
  }

  return folderParts[folderParts.length - 1];
}

export function upsertRowFromFolderLinkIntoState(
  state: SyncState,
  disciplineCode: string,
  rawFolderPath: string,
): { action: 'created' | 'updated'; row: DrawingRow } {
  const disc = state.disciplines.find((d) => d.code.toUpperCase() === disciplineCode.toUpperCase());
  if (!disc) {
    throw new Error(`Không tìm thấy bộ môn ${disciplineCode}.`);
  }
  const fullFolderName = extractFullFolderNameFromPath(
    rawFolderPath,
    disc.issueFolderKeywords,
    disc.sourcePaths,
  );
  if (!fullFolderName) {
    throw new Error('Không tách được tên thư mục hợp lệ từ đường dẫn đã nhập.');
  }

  const now = new Date().toISOString();
  const dwgCode = extractDrawingCode(fullFolderName, disc.code);
  const fNorm = normalizeAlnum(fullFolderName);
  const discRows = state.rows.filter((r) => r.discipline.toUpperCase() === disc.code.toUpperCase());

  const existing = discRows.find(
    (r) =>
      normalizeAlnum(r.folderName) === fNorm ||
      (dwgCode && r.dwgCode && r.dwgCode === dwgCode),
  );

  if (existing) {
    existing.folderName = fullFolderName;
    existing.displayName = fullFolderName;
    if (dwgCode) existing.dwgCode = dwgCode;
    if (existing.status === 'missing_folder') existing.status = 'active';
    existing.lastScannedAt = now;
    existing.notes = `Đã cập nhật đầy đủ tên thư mục từ đường dẫn: ${rawFolderPath.trim()}`;
    state.generatedAt = now;
    return { action: 'updated', row: existing };
  }

  const newRow: DrawingRow = {
    id: makeId(`${disc.code.toLowerCase()}_lnk`),
    discipline: disc.code,
    rowType: `${disc.code}_Drawing`,
    dwgCode,
    folderName: fullFolderName,
    displayName: fullFolderName,
    status: 'pending_review',
    cells: [],
    lastScannedAt: now,
    notes: `Thêm từ đường dẫn: ${rawFolderPath.trim()}`,
  };
  state.rows.push(newRow);
  state.generatedAt = now;
  return { action: 'created', row: newRow };
}

export function scanUploadedFilesIntoState(
  state: SyncState,
  disciplineCode: string,
  inputFiles: ScanInputFile[],
): ScanSummary {
  const started = Date.now();
  const disc = state.disciplines.find((d) => d.code.toUpperCase() === disciplineCode.toUpperCase());
  if (!disc) {
    throw new Error(`Không tìm thấy bộ môn ${disciplineCode}.`);
  }

  const now = new Date().toISOString();
  const extSet = new Set(disc.extensions.map((e) => `.${e.toLowerCase().replace(/^\./, '')}`));
  const issueNorms = disc.issueFolderKeywords.map(normalizeAlnum).filter(Boolean);
  const excludeRules = disc.rules.filter((r) => r.enabled && r.group === 'exclude');
  const mustRules = disc.rules.filter((r) => r.enabled && r.group === 'must_have');
  const includeRules = disc.rules.filter((r) => r.enabled && r.group === 'include');

  const topFolders = new Set<string>();
  const keptPaths: string[] = [];
  const filesByFolder = new Map<string, ScanInputFile[]>();
  let skippedExcluded = 0;
  let longPathsHandled = 0;

  for (const item of inputFiles) {
    const cleanRel = item.relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = cleanRel.split('/').filter(Boolean);
    if (parts.length < 2) continue;
    const fileName = parts[parts.length - 1];
    if (fileName.startsWith('~$')) continue;

    if (excludeRules.some((r) => matchesWildcardOrText(r, cleanRel) || matchesWildcardOrText(r, fileName))) {
      skippedExcluded += 1;
      continue;
    }

    // Smartly extract full drawing folder name regardless of whether user picked root or single drawing folder
    const topFolder =
      extractFullFolderNameFromPath(cleanRel, disc.issueFolderKeywords, disc.sourcePaths) ||
      (parts.length >= 3 ? parts[1] : parts[0]);
    topFolders.add(topFolder);

    const hasIssue =
      issueNorms.length === 0 ||
      parts.slice(0, -1).some((seg) => issueNorms.some((kw) => normalizeAlnum(seg).includes(kw)));
    if (!hasIssue) continue;

    const extMatch = /\.[^.]+$/.exec(fileName);
    if (extSet.size > 0 && (!extMatch || !extSet.has(extMatch[0].toLowerCase()))) continue;

    const pseudoFullPath = `${disc.sourcePaths[0] || `U:\\${disc.code}`}\\${cleanRel.replace(/\//g, '\\')}`;
    if (pseudoFullPath.length >= 260) {
      longPathsHandled += 1;
    }

    keptPaths.push(cleanRel);
    const key = normalizeAlnum(topFolder);
    const list = filesByFolder.get(key) || [];
    list.push({ relativePath: cleanRel, lastModified: item.lastModified });
    filesByFolder.set(key, list);
  }

  const discRows = state.rows.filter((r) => r.discipline.toUpperCase() === disc.code.toUpperCase());
  const slotStyle: 'RLMK' | 'RLM' =
    discRows.some((r) => r.cells.some((c) => c.slotLabel.toUpperCase().includes('RLMK'))) ||
    disc.code === 'ELE'
      ? 'RLMK'
      : 'RLM';

  let newPendingRows = 0;
  let updatedCells = 0;
  let missingFolders = 0;

  // Auto-detect newly added drawing folders (e.g. ELE 92 -> 93)
  for (const folderName of topFolders) {
    const fNorm = normalizeAlnum(folderName);
    const candCode = extractDrawingCode(folderName, disc.code);
    const exists = discRows.some(
      (r) =>
        normalizeAlnum(r.folderName) === fNorm ||
        (candCode && r.dwgCode && r.dwgCode === candCode),
    );
    if (!exists) {
      const newRow: DrawingRow = {
        id: makeId(`${disc.code.toLowerCase()}_new`),
        discipline: disc.code,
        rowType: `${disc.code}_Drawing`,
        dwgCode: candCode,
        folderName,
        displayName: folderName,
        status: 'pending_review',
        cells: [],
        lastScannedAt: now,
        notes: 'Tự động phát hiện thư mục bản vẽ mới khi quét.',
      };
      state.rows.push(newRow);
      discRows.push(newRow);
      newPendingRows += 1;
    }
  }

  const availableFolderMap = new Map<string, string>();
  for (const fName of topFolders) {
    availableFolderMap.set(normalizeAlnum(fName), fName);
  }
  for (const row of discRows) {
    if (row.status === 'ignored') continue;
    let matchKey = '';
    let matchedFolderName = '';
    const rNorm = normalizeAlnum(row.folderName);
    if (availableFolderMap.has(rNorm)) {
      matchKey = rNorm;
      matchedFolderName = availableFolderMap.get(rNorm)!;
    } else if (row.dwgCode) {
      for (const fName of topFolders) {
        if (extractDrawingCode(fName, disc.code) === row.dwgCode) {
          matchKey = normalizeAlnum(fName);
          matchedFolderName = fName;
          break;
        }
      }
    }

    if (topFolders.size > 0 && !matchKey) {
      row.status = 'missing_folder';
      missingFolders += 1;
      row.lastScannedAt = now;
      continue;
    }
    if (matchedFolderName && matchedFolderName !== row.folderName) {
      const oldFolder = row.folderName;
      row.folderName = matchedFolderName;
      if (row.displayName === oldFolder || matchedFolderName.length > row.displayName.length) {
        row.displayName = matchedFolderName;
      }
    }
    if (row.status === 'missing_folder' && matchKey) {
      row.status = 'active';
    }

    const candidates = filesByFolder.get(matchKey) || [];
    const cellMap = new Map(row.cells.map((c) => [c.slotLabel, c]));

    for (const fl of candidates) {
      const parts = fl.relativePath.split('/');
      const fileName = parts[parts.length - 1];
      if (row.dwgCode) {
        const token = extractNumericDwgToken(row.dwgCode);
        if (token && !normalizeAlnum(fileName).includes(token) && !normalizeAlnum(fl.relativePath).includes(token)) {
          continue;
        }
        const fullMatch = DWG_FULL_RE.exec(fileName);
        if (fullMatch) {
          const upper = fullMatch[0].toUpperCase();
          if (disc.code === 'ELE' && (upper.includes('-SCA-') || upper.includes('-INS-'))) continue;
          if (disc.code === 'INS' && upper.includes('-ELE-')) continue;
        }
      }

      const eligible =
        (mustRules.length > 0 && mustRules.some((r) => matchesWildcardOrText(r, fl.relativePath))) ||
        (mustRules.length === 0 && includeRules.length === 0) ||
        includeRules.some((r) => matchesWildcardOrText(r, fl.relativePath)) ||
        parseRevisionNumber(fileName) !== null ||
        /RLM|DWG/i.test(fileName);
      if (!eligible) continue;

      const revNum = parseRevisionNumber(fl.relativePath) ?? parseRevisionNumber(fileName);
      if (revNum === null) continue;

      const isUpRev = isUpRevMatch(fl.relativePath, disc.rules);
      const { slotLabel, slotIndex } = routeRevisionSlot(revNum, fl.relativePath, isUpRev, slotStyle);
      const displayPath = `${disc.sourcePaths[0] || `U:\\${disc.code}`}\\${fl.relativePath.replace(/\//g, '\\')}`;
      const incoming: RevisionCell = {
        key: `${String(revNum).padStart(2, '0')}:${slotIndex}:${slotLabel}`,
        revNumber: revNum,
        slotLabel,
        slotIndex,
        date: formatDateDdMmYy(fl.lastModified),
        fullPath: displayPath,
        fileName,
        isUpRev,
        isLatest: false,
        sourceModifiedIso: fl.lastModified ? new Date(fl.lastModified).toISOString() : now,
      };
      const existing = cellMap.get(slotLabel);
      if (existing && existing.isUpRev && !incoming.isUpRev) continue;
      if (!existing || existing.fullPath !== incoming.fullPath || existing.date !== incoming.date) {
        cellMap.set(slotLabel, incoming);
        updatedCells += 1;
      }
    }

    const nextCells = sortCells(Array.from(cellMap.values()));
    recomputeLatestFlags(nextCells);
    row.cells = nextCells;
    row.lastScannedAt = now;
  }

  // Generate reviewable pattern suggestions from scanned paths
  const discovered = analyzeSuggestionsFromPaths(disc, keptPaths);
  const existingSugKeys = new Set(
    state.suggestions.map((s) => `${s.discipline}:${s.group}:${normalizeAlnum(s.pattern)}`),
  );
  for (const sug of discovered) {
    const key = `${sug.discipline}:${sug.group}:${normalizeAlnum(sug.pattern)}`;
    if (!existingSugKeys.has(key)) {
      state.suggestions.unshift(sug);
      existingSugKeys.add(key);
    }
  }

  const summary: ScanSummary = {
    discipline: disc.code,
    scannedAt: now,
    totalFolders: topFolders.size,
    totalFiles: keptPaths.length,
    updatedCells,
    newPendingRows,
    missingFolders,
    skippedExcluded,
    longPathsHandled,
    elapsedMs: Math.max(1, Date.now() - started),
    unreachableRoots: [],
  };
  state.lastScans = [
    summary,
    ...state.lastScans.filter((s) => s.discipline !== disc.code),
  ];
  state.generatedAt = now;
  return summary;
}

export function buildExportReport(
  state: SyncState,
  mode: ExportConflictMode,
  dryRun: boolean,
): ExportReport {
  const perDiscipline: Record<string, ExportDisciplineStats> = {};
  const conflicts: ExportConflict[] = [];
  const missingComments: ExportMissingComment[] = [];
  const seenByDisc = new Map<string, Map<string, string>>();
  const usedByDisc = new Map<string, Set<string>>();

  for (const disc of state.disciplines) {
    perDiscipline[disc.code] = {
      uniqueFiles: 0,
      copied: 0,
      renamedConflicts: 0,
      skippedConflicts: 0,
      missingComment: 0,
      failed: 0,
    };
    seenByDisc.set(disc.code, new Map());
    usedByDisc.set(disc.code, new Set());
  }

  for (const row of state.rows) {
    if (row.status === 'ignored' || row.status === 'missing_folder') continue;
    const stats = perDiscipline[row.discipline];
    const seen = seenByDisc.get(row.discipline);
    const used = usedByDisc.get(row.discipline);
    if (!stats || !seen || !used) continue;

    const latest = row.cells.find((c) => c.isLatest);
    if (!latest) continue;

    if (!latest.fullPath.trim()) {
      stats.missingComment += 1;
      missingComments.push({
        discipline: row.discipline,
        drawingCode: row.dwgCode || row.folderName,
        folderName: row.folderName,
        slotLabel: latest.slotLabel,
      });
      continue;
    }

    const fileName = latest.fileName || latest.fullPath.split(/[\\/]/).pop() || 'drawing.pdf';
    const key = fileName.toLowerCase();
    let resolvedName = fileName;
    let skip = false;

    if (seen.has(key)) {
      const collidesWith = seen.get(key)!;
      if (mode === 'safe_rename') {
        const dotIdx = fileName.lastIndexOf('.');
        const stem = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
        const ext = dotIdx > 0 ? fileName.slice(dotIdx) : '';
        const tag = (row.dwgCode || row.id).replace(/[^a-zA-Z0-9_-]/g, '_');
        let candidate = `${stem}__${tag}${ext}`;
        let counter = 2;
        while (used.has(candidate.toLowerCase())) {
          candidate = `${stem}__${tag}_${counter}${ext}`;
          counter += 1;
        }
        resolvedName = candidate;
        stats.renamedConflicts += 1;
      } else if (mode === 'report_only') {
        resolvedName = '(bỏ qua)';
        skip = true;
        stats.skippedConflicts += 1;
      }
      conflicts.push({
        discipline: row.discipline,
        fileName,
        sourcePath: latest.fullPath,
        drawingCode: row.dwgCode || row.folderName,
        collidesWithDrawing: collidesWith,
        resolvedFileName: resolvedName,
      });
    } else {
      seen.set(key, row.dwgCode || row.folderName);
    }

    if (!skip) {
      used.add(resolvedName.toLowerCase());
      stats.uniqueFiles += 1;
      stats.copied += 1;
    }
  }

  const report: ExportReport = {
    timestamp: new Date().toISOString(),
    mode,
    dryRun,
    perDiscipline,
    conflicts,
    missingComments,
    errors: [],
  };
  state.exportHistory.unshift(report);
  if (state.exportHistory.length > 20) {
    state.exportHistory.length = 20;
  }
  return report;
}

function cellTextToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return '';
  if (val instanceof Date) return formatDateDdMmYy(val.getTime());
  if (typeof val === 'object') {
    if ('text' in val && typeof val.text === 'string') return val.text;
    if ('result' in val && val.result !== undefined) return String(val.result);
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text).join('');
    }
    return '';
  }
  return String(val).trim();
}

function extractNoteText(cell: ExcelJS.Cell): string {
  const note = cell.note;
  if (!note) return '';
  if (typeof note === 'string') return note.trim();
  if (typeof note === 'object' && 'texts' in note && Array.isArray(note.texts)) {
    return note.texts.map((t) => t.text).join('').trim();
  }
  return '';
}

function readConfigBlock(
  ws: ExcelJS.Worksheet,
  linkCol: number,
  patStartCol: number,
  nameCol: number,
  extCol: number,
  code: string,
  exportPath: string,
): DisciplineConfig {
  const sourcePaths: string[] = [];
  const rules: RulePattern[] = [];
  let seq = 1;

  for (let r = 3; r <= Math.max(ws.rowCount, 50); r += 1) {
    const link = cellTextToString(ws.getRow(r).getCell(linkCol).value);
    if (link) sourcePaths.push(link);

    for (let c = patStartCol; c < nameCol; c += 1) {
      const val = cellTextToString(ws.getRow(r).getCell(c).value);
      if (!val) continue;
      if (val.startsWith('<>')) {
        rules.push({
          id: `${code.toLowerCase()}_xl_${seq++}`,
          group: 'exclude',
          value: val.slice(2).trim(),
          isRegex: false,
          enabled: true,
          source: 'manual',
          note: 'Nhập từ Excel Config_Files_Updating_V2',
        });
      } else {
        const isUp = UPREV_RE.test(val);
        rules.push({
          id: `${code.toLowerCase()}_xl_${seq++}`,
          group: isUp ? 'uprev' : 'include',
          value: val,
          isRegex: false,
          enabled: true,
          source: 'manual',
          note: 'Nhập từ Excel Config_Files_Updating_V2',
        });
      }
    }

    const mustVal = cellTextToString(ws.getRow(r).getCell(nameCol).value);
    if (mustVal) {
      if (mustVal.startsWith('<>')) {
        rules.push({
          id: `${code.toLowerCase()}_xl_${seq++}`,
          group: 'exclude',
          value: mustVal.slice(2).trim(),
          isRegex: false,
          enabled: true,
          source: 'manual',
          note: 'Nhập từ Excel Config_Files_Updating_V2',
        });
      } else {
        rules.push({
          id: `${code.toLowerCase()}_xl_${seq++}`,
          group: 'must_have',
          value: mustVal,
          isRegex: false,
          enabled: true,
          source: 'manual',
          note: 'Nhập từ Excel Config_Files_Updating_V2',
        });
      }
    }
  }

  const extRaw = cellTextToString(ws.getRow(3).getCell(extCol).value) || 'pdf';
  const extensions = extRaw
    .split(',')
    .map((e) => e.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean);
  const prefixRule = rules.find((r) => r.group === 'must_have' && r.value.toUpperCase().includes('DWG'));

  return {
    code,
    label: code === 'ELE' ? 'Electrical (ELE)' : code === 'INS' ? 'Instrumentation (INS)' : code,
    sourcePaths: sourcePaths.length > 0 ? sourcePaths : [`U:\\${code}`],
    exportPath,
    extensions: extensions.length > 0 ? extensions : ['pdf'],
    issueFolderKeywords: ['IFC'],
    drawingCodePrefix: prefixRule?.value || '',
    active: true,
    sheetName: `Files_${code}_Updating`,
    rules,
  };
}

export async function parseExcelBuffer(buffer: Buffer, currentState: SyncState): Promise<SyncState> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);

  const disciplines: DisciplineConfig[] = [];
  const cfgWs = wb.getWorksheet('Config_Files_Updating_V2');
  if (cfgWs) {
    const exportEle = cellTextToString(cfgWs.getCell('P2').value);
    const exportIns = cellTextToString(cfgWs.getCell('P3').value);
    disciplines.push(readConfigBlock(cfgWs, 1, 2, 5, 6, 'ELE', exportEle));
    disciplines.push(readConfigBlock(cfgWs, 8, 9, 12, 13, 'INS', exportIns));
  } else {
    disciplines.push(...currentState.disciplines.map((d) => ({ ...d, rules: [...d.rules] })));
  }

  const discMap = new Map(disciplines.map((d) => [d.code.toUpperCase(), d]));
  const rows: DrawingRow[] = [];
  const now = new Date().toISOString();

  for (const ws of wb.worksheets) {
    const match = /^Files_([A-Z0-9]+)_Updating$/i.exec(ws.name);
    if (!match) continue;
    const code = match[1].toUpperCase();
    if (!discMap.has(code)) {
      const custom: DisciplineConfig = {
        code,
        label: code,
        sourcePaths: [`U:\\${code}`],
        exportPath: '',
        extensions: ['pdf'],
        issueFolderKeywords: ['IFC'],
        drawingCodePrefix: '',
        active: true,
        sheetName: ws.name,
        rules: [],
      };
      disciplines.push(custom);
      discMap.set(code, custom);
    }

    const headerRow = ws.getRow(1);
    const headers: Array<{ col: number; revNumber: number; slotLabel: string; slotIndex: number; isUpRev: boolean }> = [];
    const seenHdr = new Map<string, number>();

    for (let c = 3; c <= ws.columnCount; c += 1) {
      const rawHdr = cellTextToString(headerRow.getCell(c).value);
      if (!rawHdr || rawHdr.toLowerCase() === 'trạng thái') continue;
      const occ = (seenHdr.get(rawHdr) || 0) + 1;
      seenHdr.set(rawHdr, occ);
      const revNum = parseRevisionNumber(rawHdr) ?? 1;
      const isUpRev = UPREV_RE.test(rawHdr);
      let slotLabel = formatRevPrefix(revNum);
      let slotIndex = 0;
      if (isUpRev) {
        slotLabel = `${formatRevPrefix(revNum)}_UpRev`;
        slotIndex = 99;
      } else if (rawHdr.includes('_')) {
        const suffix = rawHdr.split('_').pop() || 'RLM';
        const numM = /(\d+)$/.exec(suffix);
        slotIndex = numM ? Number(numM[1]) : occ;
        slotLabel = occ > 1 && !numM ? `${formatRevPrefix(revNum)}_${suffix}${occ}` : `${formatRevPrefix(revNum)}_${suffix}`;
      }
      headers.push({ col: c, revNumber: revNum, slotLabel, slotIndex, isUpRev });
    }

    for (let r = 2; r <= ws.rowCount; r += 1) {
      const rowObj = ws.getRow(r);
      const folderName = cellTextToString(rowObj.getCell(2).value);
      if (!folderName) continue;
      const rowType = cellTextToString(rowObj.getCell(1).value) || `${code}_Drawing`;

      const fill = rowObj.getCell(2).fill as ExcelJS.FillPattern | undefined;
      const argb = (fill?.fgColor?.argb || '').toUpperCase();
      let status: DrawingStatus = 'active';
      if (argb.endsWith('FF0000')) status = 'missing_folder';
      else if (argb.endsWith('DBEAFE')) status = 'pending_review';

      const cells: RevisionCell[] = [];
      for (const hdr of headers) {
        const cell = rowObj.getCell(hdr.col);
        const dateVal = cellTextToString(cell.value);
        if (!dateVal) continue;
        const note = extractNoteText(cell);
        const fileName = note ? note.split(/[\\/]/).pop() || '' : '';
        cells.push({
          key: `${String(hdr.revNumber).padStart(2, '0')}:${hdr.slotIndex}:${hdr.slotLabel}`,
          revNumber: hdr.revNumber,
          slotLabel: hdr.slotLabel,
          slotIndex: hdr.slotIndex,
          date: dateVal,
          fullPath: note,
          fileName,
          isUpRev: hdr.isUpRev,
          isLatest: false,
          sourceModifiedIso: '',
        });
      }
      const sorted = sortCells(cells);
      recomputeLatestFlags(sorted);

      rows.push({
        id: `${code.toLowerCase()}_xl_${r - 1}`,
        discipline: code,
        rowType,
        dwgCode: extractDrawingCode(folderName, code),
        folderName,
        displayName: folderName,
        status,
        cells: sorted,
        lastScannedAt: now,
        notes: 'Nhập từ tệp Excel.',
      });
    }
  }

  return {
    version: '2.0',
    generatedAt: now,
    disciplines,
    rows,
    suggestions: currentState.suggestions,
    lastScans: currentState.lastScans,
    exportHistory: currentState.exportHistory,
  };
}

export async function buildExcelBuffer(state: SyncState): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'EI Automation Suite';
  wb.created = new Date();

  const wsCfg = wb.addWorksheet('Config_Files_Updating_V2');
  const writeBlock = (disc: DisciplineConfig | undefined, linkCol: number, mustCol: number, extCol: number, title: string) => {
    if (!disc) return;
    const titleCell = wsCfg.getCell(1, linkCol);
    titleCell.value = title;
    titleCell.font = { bold: true };
    titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };

    wsCfg.getCell(2, linkCol).value = 'Link Attached';
    wsCfg.getCell(2, linkCol + 1).value = 'Include / Rev';
    wsCfg.getCell(2, linkCol + 2).value = 'RLM / UpRev';
    wsCfg.getCell(2, linkCol + 3).value = 'Exclude (<>)';
    wsCfg.getCell(2, mustCol).value = 'Name Files';
    wsCfg.getCell(2, extCol).value = 'File type';
    for (let c = linkCol; c <= extCol; c += 1) {
      wsCfg.getCell(2, c).font = { bold: true };
    }

    disc.sourcePaths.forEach((p, idx) => {
      wsCfg.getCell(3 + idx, linkCol).value = p;
    });
    disc.rules
      .filter((r) => r.enabled && r.group === 'include')
      .forEach((r, idx) => {
        wsCfg.getCell(3 + idx, linkCol + 1).value = r.value;
      });
    disc.rules
      .filter((r) => r.enabled && r.group === 'uprev')
      .forEach((r, idx) => {
        wsCfg.getCell(3 + idx, linkCol + 2).value = r.value;
      });
    disc.rules
      .filter((r) => r.enabled && r.group === 'exclude')
      .forEach((r, idx) => {
        wsCfg.getCell(3 + idx, linkCol + 3).value = `<>${r.value}`;
      });
    disc.rules
      .filter((r) => r.enabled && r.group === 'must_have')
      .forEach((r, idx) => {
        wsCfg.getCell(3 + idx, mustCol).value = r.value;
      });
    wsCfg.getCell(3, extCol).value = disc.extensions.join(',');
  };

  const eleDisc = state.disciplines.find((d) => d.code === 'ELE');
  const insDisc = state.disciplines.find((d) => d.code === 'INS');
  writeBlock(eleDisc, 1, 5, 6, 'Điều kiện ELE');
  writeBlock(insDisc, 8, 12, 13, 'Điều kiện INS');
  wsCfg.getCell('O1').value = 'Export';
  wsCfg.getCell('O1').font = { bold: true };
  wsCfg.getCell('O2').value = 'Location ELE';
  wsCfg.getCell('P2').value = eleDisc?.exportPath || '';
  wsCfg.getCell('O3').value = 'Location INS';
  wsCfg.getCell('P3').value = insDisc?.exportPath || '';
  wsCfg.columns.forEach((col) => {
    col.width = 22;
  });

  const summaryMeta: Array<{ code: string; sheetName: string; statusCol: string }> = [];

  for (const disc of state.disciplines) {
    const sheetName = disc.sheetName || `Files_${disc.code}_Updating`;
    const ws = wb.addWorksheet(sheetName);
    const discRows = state.rows.filter((r) => r.discipline === disc.code);

    const colMap = new Map<string, { revNumber: number; slotIndex: number; label: string }>();
    for (const row of discRows) {
      for (const cell of row.cells) {
        colMap.set(cell.slotLabel, {
          revNumber: cell.revNumber,
          slotIndex: cell.slotIndex,
          label: cell.slotLabel,
        });
      }
    }
    const orderedCols = Array.from(colMap.values()).sort((a, b) => {
      if (a.revNumber !== b.revNumber) return a.revNumber - b.revNumber;
      if (a.slotIndex !== b.slotIndex) return a.slotIndex - b.slotIndex;
      return a.label.localeCompare(b.label);
    });
    if (orderedCols.length === 0) {
      orderedCols.push({ revNumber: 1, slotIndex: 0, label: 'Rev01' });
    }

    const statusColIdx = 3 + orderedCols.length;
    ws.getCell(1, 1).value = 'Type';
    ws.getCell(1, 2).value = 'Tên bve/Folder';
    ws.getCell(1, 1).font = { bold: true };
    ws.getCell(1, 2).font = { bold: true };
    ws.getCell(1, statusColIdx).value = 'Trạng thái';
    ws.getCell(1, statusColIdx).font = { bold: true };

    const labelToCol = new Map<string, number>();
    orderedCols.forEach((col, i) => {
      const cIdx = 3 + i;
      labelToCol.set(col.label, cIdx);
      const cell = ws.getCell(1, cIdx);
      cell.value = col.label;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      if (col.slotIndex === 0) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC4BD97' } };
        cell.font = { bold: true, color: { argb: 'FF000000' } };
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF7030A0' } };
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      }
    });

    discRows.forEach((row, rOffset) => {
      const rIdx = 2 + rOffset;
      const cType = ws.getCell(rIdx, 1);
      const cName = ws.getCell(rIdx, 2);
      const cStatus = ws.getCell(rIdx, statusColIdx);
      cType.value = row.rowType;
      cName.value = row.displayName;
      cStatus.value =
        row.status === 'active'
          ? 'Hoạt động'
          : row.status === 'pending_review'
            ? 'Chờ duyệt (Mới)'
            : row.status === 'missing_folder'
              ? 'Thiếu thư mục'
              : 'Đã bỏ qua';

      if (row.status === 'missing_folder') {
        cType.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFF0000' } };
        cName.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFF0000' } };
        cType.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cName.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      } else if (row.status === 'pending_review') {
        cType.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
        cName.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDBEAFE' } };
      }

      const sortedCells = sortCells(row.cells);
      recomputeLatestFlags(sortedCells);
      for (const cellData of sortedCells) {
        const cIdx = labelToCol.get(cellData.slotLabel);
        if (!cIdx) continue;
        const target = ws.getCell(rIdx, cIdx);
        target.value = cellData.date;
        target.alignment = { horizontal: 'center', vertical: 'middle' };
        target.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: cellData.isLatest ? 'FFFFFF00' : 'FF92D050' },
        };
        if (cellData.fullPath) {
          target.note = cellData.fullPath;
        }
      }
    });

    ws.views = [{ state: 'frozen', xSplit: 2, ySplit: 1 }];
    ws.getColumn(1).width = 16;
    ws.getColumn(2).width = 62;
    for (let c = 3; c <= statusColIdx; c += 1) {
      ws.getColumn(c).width = 16;
    }

    const statusColLetter = ws.getColumn(statusColIdx).letter;
    summaryMeta.push({ code: disc.code, sheetName, statusCol: statusColLetter });
  }

  const wsSum = wb.addWorksheet('Summary');
  wsSum.addRow(['Bộ môn', 'Tổng số dòng', 'Chờ duyệt (Mới)', 'Thiếu thư mục']);
  wsSum.getRow(1).font = { bold: true };
  summaryMeta.forEach((meta, i) => {
    const r = 2 + i;
    wsSum.getCell(r, 1).value = meta.code;
    wsSum.getCell(r, 2).value = { formula: `COUNTA('${meta.sheetName}'!B2:B5000)` };
    wsSum.getCell(r, 3).value = {
      formula: `COUNTIF('${meta.sheetName}'!${meta.statusCol}2:${meta.statusCol}5000,"Chờ duyệt (Mới)")`,
    };
    wsSum.getCell(r, 4).value = {
      formula: `COUNTIF('${meta.sheetName}'!${meta.statusCol}2:${meta.statusCol}5000,"Thiếu thư mục")`,
    };
  });
  wsSum.columns.forEach((col) => {
    col.width = 20;
  });

  const latestExport = state.exportHistory[0];
  if (latestExport && (latestExport.conflicts.length > 0 || latestExport.missingComments.length > 0)) {
    const wsLog = wb.addWorksheet('Export_Diagnostic_Log');
    wsLog.addRow(['Loại cảnh báo', 'Bộ môn', 'Mã bản vẽ', 'Tên tệp / Slot', 'Chi tiết']);
    wsLog.getRow(1).font = { bold: true };
    for (const c of latestExport.conflicts) {
      wsLog.addRow([
        'Trùng tên',
        c.discipline,
        c.drawingCode,
        c.fileName,
        `Trùng với ${c.collidesWithDrawing} -> ${c.resolvedFileName}`,
      ]);
    }
    for (const m of latestExport.missingComments) {
      wsLog.addRow(['Mất comment', m.discipline, m.drawingCode, m.slotLabel, m.folderName]);
    }
    wsLog.columns.forEach((col) => {
      col.width = 28;
    });
  }

  const arr = await wb.xlsx.writeBuffer();
  return Buffer.from(arr);
}
