import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronRight,
  Download,
  FileJson,
  FileSpreadsheet,
  Layers,
  MoreHorizontal,
  Plus,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  addRule,
  bulkUpdateDrawingRows,
  createDiscipline,
  deleteDiscipline,
  deleteRule,
  downloadDisciplineLauncher,
  downloadExcelWorkbook,
  fetchDrawingSyncState,
  importPythonSnapshot,
  reviewSuggestions,
  runPatternAnalysis,
  runSafeExport,
  updateDiscipline,
  updateDrawingRowStatus,
  updateRule,
  uploadExcelWorkbook,
} from '../../services/drawingSyncApi';
import type {
  DisciplineConfig,
  DrawingStatus,
  ExportConflictMode,
  RuleGroup,
  RulePattern,
  SyncState,
} from '../../types/drawingSync';
import type { LanguageCode } from '../../types/preferences';
import AddDisciplineModal, {
  type CreateDisciplinePayload,
} from './drawing-sync/AddDisciplineModal';
import DisciplinesTab from './drawing-sync/DisciplinesTab';
import ExportAuditTab from './drawing-sync/ExportAuditTab';
import RulesAnalyzerTab from './drawing-sync/RulesAnalyzerTab';
import TrackingTableTab from './drawing-sync/TrackingTableTab';

type SyncTab = 'tracking' | 'rules' | 'disciplines' | 'export';

interface ServerDrawingSyncViewProps {
  language: LanguageCode;
  canViewTracking?: boolean;
  canReviewRows?: boolean;
  canImportData?: boolean;
  canExportData?: boolean;
  canManageRules?: boolean;
  canManageDisciplines?: boolean;
  canDownloadLauncher?: boolean;
}

const COPY = {
  vi: {
    metaMaxPath: 'Xử lý MAX_PATH 260+',
    metaRevGuard: 'Chống nhầm Rev01 / Rev10',
    title: 'Cập nhật & Đồng bộ bản vẽ',
    subtitle:
      'Quét chỉ mục một lượt, tự phát hiện thư mục bản vẽ mới chờ duyệt, gợi ý quy tắc đặt tên thiết kế và xuất Excel giữ nguyên định dạng.',
    importExcel: 'Nhập Excel (.xlsx)',
    importSnapshot: 'Nạp Snapshot JSON',
    updateLauncher: 'Update',
    launcherDownloaded: (filename: string) =>
      `Đã tải "${filename}". Nhấp đúp file trên Windows để chọn thư mục bản vẽ và lưu JSON.`,
    bulkUpdated: (count: number, status: 'active' | 'ignored' | 'pending_review') =>
      status === 'active'
        ? `Đã duyệt ${count} dòng bản vẽ sang trạng thái Hoạt động.`
        : status === 'ignored'
          ? `Đã bỏ qua ${count} dòng bản vẽ đã chọn.`
          : `Đã cập nhật trạng thái cho ${count} dòng bản vẽ.`,
    reloadTitle: 'Làm mới dữ liệu',
    exportExcel: 'Xuất Excel (.xlsx)',
    close: 'Đóng',
    disciplineLabel: 'Bộ môn:',
    addDisciplineTitle: 'Thêm bộ môn mới',
    metricTotal: 'Bản vẽ theo dõi',
    metricPending: 'Mới · Chờ duyệt',
    metricMissing: 'Thiếu thư mục',
    metricSuggestions: 'Gợi ý luật tên',
    tabTracking: 'Bảng theo dõi',
    tabExport: 'Xuất file & Nhật ký',
    tabRules: 'Bộ luật & Gợi ý tên',
    tabDisciplines: 'Cấu hình bộ môn',
    moreMenuAria: 'Thêm thao tác: Nhập dữ liệu, Update và Cấu hình',
    menuSectionData: 'Dữ liệu & Quét',
    menuSectionConfig: 'Cấu hình',
    loadError: 'Chưa tải được cấu hình đồng bộ bản vẽ.',
    unknownError: 'Đã xảy ra lỗi không xác định.',
    reloaded: 'Đã làm mới dữ liệu theo dõi bản vẽ từ máy chủ.',
    excelLoaded: (name: string, count: number) =>
      `Đã nạp thành công file Excel "${name}" (${count} dòng bản vẽ).`,
    snapshotLoaded: (name: string, count: number) =>
      `Đã nạp snapshot JSON "${name}" (${count} dòng bản vẽ hiện có).`,
    excelExported:
      'Đã xuất file Excel chuẩn giữ nguyên tô màu Vàng/Xanh lá/Đỏ, Comment đường dẫn và công thức Summary.',
    rowUpdated: 'Đã cập nhật dòng bản vẽ và tên folder đầy đủ.',
    ruleAdded: (val: string, disc: string) => `Đã thêm quy tắc "${val}" cho ${disc}.`,
    ruleUpdated: 'Đã cập nhật quy tắc.',
    ruleDeleted: 'Đã xóa quy tắc khỏi bộ luật.',
    analyzeFound: (n: number, disc: string) => `Đã phát hiện ${n} gợi ý quy tắc mới cho ${disc}.`,
    analyzeNone: 'Không có mẫu tên mới nào khác với bộ luật hiện tại.',
    sugApplied: (n: number) => `Đã lưu ${n} quy tắc gợi ý vào bộ luật đang áp dụng.`,
    sugDismissed: 'Đã bỏ qua gợi ý đã chọn.',
    discCreated: (label: string) => `Đã thêm bộ môn mới: ${label}.`,
    discUpdated: (code: string) => `Đã cập nhật cấu hình bộ môn ${code}.`,
    discDeleted: (code: string) => `Đã xóa bộ môn ${code}.`,
    exportDone: (conflicts: number, missing: number) =>
      `Hoàn tất kiểm tra Export (${conflicts} cảnh báo trùng tên, ${missing} ô mất comment).`,
  },
  en: {
    metaMaxPath: 'Handles MAX_PATH 260+',
    metaRevGuard: 'Guards Rev01 vs Rev10',
    title: 'Drawing Update & Sync',
    subtitle:
      'Single-pass indexing, automatic new-folder detection for review, naming rule suggestions, and format-preserving Excel export.',
    importExcel: 'Import Excel (.xlsx)',
    importSnapshot: 'Load Snapshot JSON',
    updateLauncher: 'Update',
    launcherDownloaded: (filename: string) =>
      `Downloaded "${filename}". Double-click it on Windows to pick the drawing folder and save JSON.`,
    bulkUpdated: (count: number, status: 'active' | 'ignored' | 'pending_review') =>
      status === 'active'
        ? `Approved ${count} drawing rows to Active.`
        : status === 'ignored'
          ? `Ignored ${count} selected drawing rows.`
          : `Updated status for ${count} drawing rows.`,
    reloadTitle: 'Refresh data',
    exportExcel: 'Export Excel (.xlsx)',
    close: 'Dismiss',
    disciplineLabel: 'Discipline:',
    addDisciplineTitle: 'Add new discipline',
    metricTotal: 'Tracked drawings',
    metricPending: 'New · Pending',
    metricMissing: 'Missing folder',
    metricSuggestions: 'Rule suggestions',
    tabTracking: 'Tracking Table',
    tabExport: 'Export & Log',
    tabRules: 'Rules & Suggestions',
    tabDisciplines: 'Discipline Config',
    moreMenuAria: 'More actions: Import, Update, and Configuration',
    menuSectionData: 'Data & Scan',
    menuSectionConfig: 'Configuration',
    loadError: 'Unable to load drawing sync configuration.',
    unknownError: 'An unexpected error occurred.',
    reloaded: 'Drawing tracking data refreshed from server.',
    excelLoaded: (name: string, count: number) =>
      `Loaded Excel workbook "${name}" (${count} drawing rows).`,
    snapshotLoaded: (name: string, count: number) =>
      `Loaded snapshot JSON "${name}" (${count} drawing rows total).`,
    excelExported:
      'Exported Excel workbook preserving Yellow/Green/Red fills, path comments, and Summary formulas.',
    rowUpdated: 'Updated drawing row and full folder name.',
    ruleAdded: (val: string, disc: string) => `Added rule "${val}" for ${disc}.`,
    ruleUpdated: 'Updated rule.',
    ruleDeleted: 'Removed rule from ruleset.',
    analyzeFound: (n: number, disc: string) => `Found ${n} new rule suggestions for ${disc}.`,
    analyzeNone: 'No new naming patterns differ from active rules.',
    sugApplied: (n: number) => `Applied ${n} suggested rules to the active ruleset.`,
    sugDismissed: 'Dismissed selected suggestions.',
    discCreated: (label: string) => `Added new discipline: ${label}.`,
    discUpdated: (code: string) => `Updated discipline config for ${code}.`,
    discDeleted: (code: string) => `Deleted discipline ${code}.`,
    exportDone: (conflicts: number, missing: number) =>
      `Export check finished (${conflicts} name conflicts, ${missing} missing comments).`,
  },
} as const;

export default function ServerDrawingSyncView({
  language,
  canViewTracking = true,
  canReviewRows = true,
  canImportData = true,
  canExportData = true,
  canManageRules = true,
  canManageDisciplines = true,
  canDownloadLauncher = false,
}: ServerDrawingSyncViewProps) {
  const t = COPY[language];
  const [state, setState] = useState<SyncState | null>(null);
  const [selectedDiscipline, setSelectedDiscipline] = useState('ELE');
  const [activeTab, setActiveTab] = useState<SyncTab>('tracking');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [updateMenuOpen, setUpdateMenuOpen] = useState(false);
  const [updateBtnHovered, setUpdateBtnHovered] = useState(false);
  const [hoveredLauncherCode, setHoveredLauncherCode] = useState<string | null>(null);
  const [moreMenuPos, setMoreMenuPos] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });

  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const snapshotInputRef = useRef<HTMLInputElement | null>(null);
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const updateCloseTimerRef = useRef<number | null>(null);

  function cancelUpdateClose() {
    if (updateCloseTimerRef.current !== null) {
      window.clearTimeout(updateCloseTimerRef.current);
      updateCloseTimerRef.current = null;
    }
  }

  function openUpdateMenu() {
    cancelUpdateClose();
    setUpdateMenuOpen(true);
  }

  function scheduleCloseUpdateMenu() {
    cancelUpdateClose();
    updateCloseTimerRef.current = window.setTimeout(() => {
      setUpdateMenuOpen(false);
      setHoveredLauncherCode(null);
      updateCloseTimerRef.current = null;
    }, 150);
  }

  useEffect(() => {
    return () => cancelUpdateClose();
  }, []);

  useEffect(() => {
    if (!canViewTracking) {
      setLoading(false);
      return;
    }
    let active = true;
    fetchDrawingSyncState()
      .then((data) => {
        if (!active) return;
        setState(data);
        if (data.disciplines.length > 0 && !data.disciplines.some((d) => d.code === 'ELE')) {
          setSelectedDiscipline(data.disciplines[0].code);
        }
      })
      .catch((err) => {
        if (!active) return;
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : COPY[language].loadError,
        });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [language, canViewTracking]);

  useEffect(() => {
    if (!moreMenuOpen) {
      cancelUpdateClose();
      setUpdateMenuOpen(false);
      setUpdateBtnHovered(false);
      setHoveredLauncherCode(null);
      return;
    }

    function updatePosition() {
      const btn = moreBtnRef.current;
      if (!btn) return;
      const rect = btn.getBoundingClientRect();
      const menuWidth = 248;
      const left = Math.max(12, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12));
      setMoreMenuPos({ top: rect.bottom + 6, left });
    }

    updatePosition();

    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (moreBtnRef.current?.contains(target) || moreMenuRef.current?.contains(target)) {
        return;
      }
      setMoreMenuOpen(false);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreMenuOpen]);

  const currentDiscipline = useMemo<DisciplineConfig | undefined>(() => {
    if (!state) return undefined;
    return state.disciplines.find((d) => d.code === selectedDiscipline) || state.disciplines[0];
  }, [state, selectedDiscipline]);

  const metrics = useMemo(() => {
    if (!state || !currentDiscipline) {
      return { total: 0, pending: 0, missing: 0, longPaths: 0, sugPending: 0 };
    }
    const discRows = state.rows.filter((r) => r.discipline === currentDiscipline.code);
    let longPaths = 0;
    for (const row of discRows) {
      for (const cell of row.cells) {
        if (cell.fullPath.length >= 260) longPaths += 1;
      }
    }
    return {
      total: discRows.filter((r) => r.status !== 'ignored').length,
      pending: discRows.filter((r) => r.status === 'pending_review').length,
      missing: discRows.filter((r) => r.status === 'missing_folder').length,
      longPaths,
      sugPending: state.suggestions.filter(
        (s) => s.discipline === currentDiscipline.code && s.status === 'pending',
      ).length,
    };
  }, [state, currentDiscipline]);

  function showInfo(text: string) {
    setNotice({ kind: 'info', text });
  }

  function showError(err: unknown) {
    setNotice({
      kind: 'error',
      text: err instanceof Error ? err.message : t.unknownError,
    });
  }

  async function handleReload() {
    setBusy(true);
    try {
      const next = await fetchDrawingSyncState();
      setState(next);
      showInfo(t.reloaded);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleImportExcel(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const next = await uploadExcelWorkbook(file);
      setState(next);
      if (
        next.disciplines.length > 0 &&
        !next.disciplines.some((d) => d.code === selectedDiscipline)
      ) {
        setSelectedDiscipline(next.disciplines[0].code);
      }
      showInfo(t.excelLoaded(file.name, next.rows.length));
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadLauncher(disciplineCode: string) {
    setMoreMenuOpen(false);
    setUpdateMenuOpen(false);
    setHoveredLauncherCode(null);
    setBusy(true);
    try {
      const filename = await downloadDisciplineLauncher(disciplineCode);
      showInfo(t.launcherDownloaded(filename));
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleImportSnapshot(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const rawText = (await file.text()).replace(/^\uFEFF/, '');
      const parsed = JSON.parse(rawText);
      const next = await importPythonSnapshot(parsed);
      setState(next);
      if (
        next.disciplines.length > 0 &&
        !next.disciplines.some((d) => d.code === selectedDiscipline)
      ) {
        setSelectedDiscipline(next.disciplines[0].code);
      }
      showInfo(t.snapshotLoaded(file.name, next.rows.length));
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadExcel() {
    setBusy(true);
    try {
      await downloadExcelWorkbook();
      showInfo(t.excelExported);
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateRow(
    rowId: string,
    payload: { status?: DrawingStatus; displayName?: string; folderName?: string },
  ) {
    try {
      const { state: next } = await updateDrawingRowStatus(rowId, payload);
      setState(next);
      showInfo(t.rowUpdated);
    } catch (err) {
      showError(err);
    }
  }

  async function handleBulkUpdateStatus(
    rowIds: string[],
    status: 'active' | 'ignored' | 'pending_review',
  ) {
    if (rowIds.length === 0) return;
    try {
      const { updated, state: next } = await bulkUpdateDrawingRows(rowIds, status);
      setState(next);
      showInfo(t.bulkUpdated(updated, status));
    } catch (err) {
      showError(err);
    }
  }

  async function handleAddRule(rule: {
    group: RuleGroup;
    value: string;
    isRegex: boolean;
    note?: string;
  }) {
    if (!currentDiscipline) return;
    try {
      const { state: next } = await addRule(currentDiscipline.code, rule);
      setState(next);
      showInfo(t.ruleAdded(rule.value, currentDiscipline.code));
    } catch (err) {
      showError(err);
    }
  }

  async function handleUpdateRule(ruleId: string, patch: Partial<RulePattern>) {
    if (!currentDiscipline) return;
    try {
      const { state: next } = await updateRule(currentDiscipline.code, ruleId, patch);
      setState(next);
      showInfo(t.ruleUpdated);
    } catch (err) {
      showError(err);
    }
  }

  async function handleToggleRule(rule: RulePattern) {
    if (!currentDiscipline) return;
    try {
      const { state: next } = await updateRule(currentDiscipline.code, rule.id, {
        enabled: !rule.enabled,
      });
      setState(next);
    } catch (err) {
      showError(err);
    }
  }

  async function handleDeleteRule(ruleId: string) {
    if (!currentDiscipline) return;
    try {
      const { state: next } = await deleteRule(currentDiscipline.code, ruleId);
      setState(next);
      showInfo(t.ruleDeleted);
    } catch (err) {
      showError(err);
    }
  }

  async function handleAnalyze(samplePaths?: string[]) {
    if (!currentDiscipline) return;
    try {
      const { added, state: next } = await runPatternAnalysis(currentDiscipline.code, samplePaths);
      setState(next);
      showInfo(added > 0 ? t.analyzeFound(added, currentDiscipline.code) : t.analyzeNone);
    } catch (err) {
      showError(err);
    }
  }

  async function handleReviewSuggestions(acceptedIds: string[], rejectedIds: string[]) {
    try {
      const { applied, state: next } = await reviewSuggestions(acceptedIds, rejectedIds);
      setState(next);
      showInfo(applied > 0 ? t.sugApplied(applied) : t.sugDismissed);
    } catch (err) {
      showError(err);
    }
  }

  async function handleCreateDiscipline(payload: CreateDisciplinePayload) {
    const { discipline, state: next } = await createDiscipline(payload);
    setState(next);
    setSelectedDiscipline(discipline.code);
    showInfo(t.discCreated(discipline.label));
  }

  async function handleUpdateDiscipline(code: string, payload: Partial<DisciplineConfig>) {
    try {
      const { state: next } = await updateDiscipline(code, payload);
      setState(next);
      showInfo(t.discUpdated(code));
    } catch (err) {
      showError(err);
    }
  }

  async function handleDeleteDiscipline(code: string) {
    try {
      const { state: next } = await deleteDiscipline(code);
      setState(next);
      if (selectedDiscipline === code && next.disciplines.length > 0) {
        setSelectedDiscipline(next.disciplines[0].code);
      }
      showInfo(t.discDeleted(code));
    } catch (err) {
      showError(err);
    }
  }

  async function handleRunExport(mode: ExportConflictMode, dryRun: boolean) {
    try {
      const { report, state: next } = await runSafeExport(mode, dryRun);
      setState(next);
      showInfo(t.exportDone(report.conflicts.length, report.missingComments.length));
    } catch (err) {
      showError(err);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-16 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
        <div className="h-24 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
        <div className="h-72 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse" />
      </div>
    );
  }

  if (!canViewTracking) {
    return (
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-600 dark:text-slate-400">
        {language === 'en'
          ? 'Your role does not have permission to view the drawing tracking table.'
          : 'Vai trò hiện tại chưa được cấp quyền xem bảng theo dõi bản vẽ.'}
      </div>
    );
  }

  if (!state || !currentDiscipline) {
    return (
      <div className="border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-6 text-sm text-red-800 dark:text-red-200">
        {notice?.text || t.loadError}
      </div>
    );
  }

  const isSecondaryTabActive = activeTab === 'rules' || activeTab === 'disciplines';
  const hasDataMenuItems = canImportData || canDownloadLauncher;
  const hasConfigMenuItems = canManageRules || canManageDisciplines;
  const hasMoreMenu = hasDataMenuItems || hasConfigMenuItems;

  return (
    <div className="space-y-5">
      {/* Hidden file inputs */}
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx"
        onChange={handleImportExcel}
        className="hidden"
      />
      <input
        ref={snapshotInputRef}
        type="file"
        accept=".json"
        onChange={handleImportSnapshot}
        className="hidden"
      />

      {/* Module Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 xl:flex-row xl:items-end xl:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">02_Modules/mod_server_drawing_sync/</span>
            <span aria-hidden="true">·</span>
            <span>{t.metaMaxPath}</span>
            <span aria-hidden="true">·</span>
            <span>{t.metaRevGuard}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">
            {t.title}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">{t.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={handleReload}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-300/60 dark:hover:bg-white/20 whitespace-nowrap"
            title={t.reloadTitle}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
          </button>
          {canExportData && (
            <button
              type="button"
              disabled={busy}
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {t.exportExcel}
            </button>
          )}
          {hasMoreMenu && (
            <button
              ref={moreBtnRef}
              type="button"
              disabled={busy}
              onClick={() => setMoreMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              aria-label={t.moreMenuAria}
              title={t.moreMenuAria}
              className={`relative inline-flex h-[34px] w-[34px] items-center justify-center rounded-md border text-xs font-medium transition-colors disabled:opacity-50 ${
                isSecondaryTabActive || moreMenuOpen
                  ? 'border-blue-700 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-950/50 dark:text-blue-300'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-300/60 dark:hover:bg-white/20'
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
              {canManageRules && metrics.sugPending > 0 && (
                <span
                  className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900"
                  aria-hidden="true"
                />
              )}
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          role={notice.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-4 border px-4 py-3 text-xs ${
            notice.kind === 'error'
              ? 'border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
              : 'border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200'
          }`}
        >
          <span className="break-words min-w-0">{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-medium underline shrink-0"
          >
            {t.close}
          </button>
        </div>
      )}

      {/* Discipline Strip + Quiet Metrics */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-wrap items-center gap-2 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 lg:col-span-5">
          <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">
            {t.disciplineLabel}
          </span>
          {state.disciplines.map((d) => (
            <button
              key={d.code}
              type="button"
              onClick={() => setSelectedDiscipline(d.code)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                currentDiscipline.code === d.code
                  ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-300/60 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-white/20'
              }`}
            >
              {d.code}
            </button>
          ))}
          {canManageDisciplines && (
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              title={t.addDisciplineTitle}
              aria-label={t.addDisciplineTitle}
              className="ml-auto inline-flex h-7 w-7 items-center justify-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-300/60 hover:text-slate-950 dark:hover:bg-white/20 dark:hover:text-white transition-colors"
            >
              <Plus className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 divide-x divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sm:grid-cols-4 lg:col-span-7">
          <div className="px-4 py-2.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.metricTotal}</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-slate-950 dark:text-slate-100">
              {metrics.total}
            </div>
          </div>
          <div className="px-4 py-2.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.metricPending}</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-blue-700 dark:text-blue-400">
              {metrics.pending}
            </div>
          </div>
          <div className="px-4 py-2.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{t.metricMissing}</div>
            <div className="text-lg font-semibold font-mono tabular-nums text-red-700 dark:text-red-400">
              {metrics.missing}
            </div>
          </div>
          <div className="px-4 py-2.5">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.metricSuggestions}
            </div>
            <div className="text-lg font-semibold font-mono tabular-nums text-amber-700 dark:text-amber-400">
              {metrics.sugPending}
            </div>
          </div>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setActiveTab('tracking')}
          className={`border-b-2 px-4 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
            activeTab === 'tracking'
              ? 'border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-400'
              : 'border-transparent text-slate-600 hover:bg-slate-300/60 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/20 dark:hover:text-white'
          }`}
        >
          {t.tabTracking}
        </button>

        {canExportData && (
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`border-b-2 px-4 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              activeTab === 'export'
                ? 'border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-slate-600 hover:bg-slate-300/60 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/20 dark:hover:text-white'
            }`}
          >
            {t.tabExport}
          </button>
        )}

        {activeTab === 'rules' && (
          <span className="border-b-2 border-blue-700 px-4 py-2.5 text-xs font-semibold text-blue-700 dark:border-blue-400 dark:text-blue-400 whitespace-nowrap">
            {t.tabRules}
            {metrics.sugPending > 0 ? ` (${metrics.sugPending})` : ''}
          </span>
        )}
        {activeTab === 'disciplines' && (
          <span className="border-b-2 border-blue-700 px-4 py-2.5 text-xs font-semibold text-blue-700 dark:border-blue-400 dark:text-blue-400 whitespace-nowrap">
            {t.tabDisciplines}
          </span>
        )}
      </div>

      {/* Header ellipsis dropdown menu via portal */}
      {moreMenuOpen &&
        createPortal(
          <div
            ref={moreMenuRef}
            role="menu"
            style={{ top: moreMenuPos.top, left: moreMenuPos.left }}
            className="fixed z-50 w-[248px] border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 py-1.5 shadow-xl"
          >
            {hasDataMenuItems && (
              <div className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {t.menuSectionData}
              </div>
            )}
            {canImportData && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    excelInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-300/60 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white disabled:opacity-50"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                  {t.importExcel}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => {
                    setMoreMenuOpen(false);
                    snapshotInputRef.current?.click();
                  }}
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-300/60 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white disabled:opacity-50"
                >
                  <FileJson className="h-3.5 w-3.5 shrink-0" />
                  {t.importSnapshot}
                </button>
              </>
            )}
            {canDownloadLauncher && (
              <div
                className="relative px-1.5 pt-0.5"
                onMouseEnter={openUpdateMenu}
                onMouseLeave={scheduleCloseUpdateMenu}
              >
                <button
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={updateMenuOpen}
                  disabled={busy}
                  onMouseEnter={() => setUpdateBtnHovered(true)}
                  onMouseLeave={() => setUpdateBtnHovered(false)}
                  onFocus={() => {
                    setUpdateBtnHovered(true);
                    openUpdateMenu();
                  }}
                  onBlur={() => setUpdateBtnHovered(false)}
                  onClick={() => {
                    cancelUpdateClose();
                    setUpdateMenuOpen((prev) => !prev);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-full px-3 py-2 text-left text-xs font-bold tracking-tight transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] disabled:opacity-50 ${
                    updateBtnHovered
                      ? 'scale-[1.03] bg-slate-950 text-white shadow-[0_10px_28px_-8px_rgba(15,23,42,0.55)] ring-1 ring-white/10 dark:bg-white dark:text-slate-950 dark:shadow-[0_10px_28px_-8px_rgba(0,0,0,0.7)]'
                      : 'text-slate-800 dark:text-slate-100'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    {t.updateLauncher}
                  </span>
                  <ChevronRight
                    className={`h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-200 ${
                      updateBtnHovered ? 'translate-x-0.5 opacity-100' : ''
                    }`}
                  />
                </button>

                {updateMenuOpen && (
                  <div
                    onMouseEnter={openUpdateMenu}
                    onMouseLeave={scheduleCloseUpdateMenu}
                    className={`absolute -top-1 z-[60] ${
                      moreMenuPos.left < 280 ? 'left-full pl-2' : 'right-full pr-2'
                    }`}
                  >
                    <div
                      role="menu"
                      className="w-60 rounded-2xl border border-slate-200/90 bg-white/95 p-2 shadow-2xl dark:border-slate-700/80 dark:bg-slate-900/95 ei-view-enter"
                    >
                      <div className="space-y-1">
                      {state.disciplines.map((d) => {
                        const isHovered = hoveredLauncherCode === d.code;
                        const anotherHovered =
                          hoveredLauncherCode !== null && hoveredLauncherCode !== d.code;
                        return (
                          <button
                            key={d.code}
                            type="button"
                            role="menuitem"
                            disabled={busy}
                            onMouseEnter={() => setHoveredLauncherCode(d.code)}
                            onFocus={() => setHoveredLauncherCode(d.code)}
                            onClick={() => handleDownloadLauncher(d.code)}
                            className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-all duration-150 ${
                              isHovered
                                ? 'relative z-10 scale-[1.01] bg-slate-950 text-white shadow-md dark:bg-white dark:text-slate-950'
                                : anotherHovered
                                  ? 'opacity-45 text-slate-700 dark:text-slate-300'
                                  : 'text-slate-700 hover:bg-slate-300/70 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white'
                            }`}
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-xs font-semibold">
                                Run_scan_{d.code}.bat
                              </div>
                              <div
                                className={`truncate text-[10px] ${
                                  isHovered
                                    ? 'text-slate-300 dark:text-slate-600'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {d.label}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {hasDataMenuItems && hasConfigMenuItems && (
              <div className="my-1.5 border-t border-slate-200 dark:border-slate-800" />
            )}

            {hasConfigMenuItems && (
              <>
                <div className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  {t.menuSectionConfig}
                </div>
                {canManageRules && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveTab('rules');
                      setMoreMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-medium transition-colors ${
                      activeTab === 'rules'
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-300/60 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
                      {t.tabRules}
                    </span>
                    {metrics.sugPending > 0 && (
                      <span className="font-mono tabular-nums text-[11px] text-amber-700 dark:text-amber-400">
                        {metrics.sugPending}
                      </span>
                    )}
                  </button>
                )}
                {canManageDisciplines && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActiveTab('disciplines');
                      setMoreMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-xs font-medium transition-colors ${
                      activeTab === 'disciplines'
                        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
                        : 'text-slate-700 hover:bg-slate-300/60 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white'
                    }`}
                  >
                    <Layers className="h-3.5 w-3.5 shrink-0" />
                    {t.tabDisciplines}
                  </button>
                )}
              </>
            )}
          </div>,
          document.body,
        )}

      {/* Tab Content */}
      {activeTab === 'tracking' && (
        <TrackingTableTab
          language={language}
          rows={state.rows}
          selectedDiscipline={currentDiscipline.code}
          canReviewRows={canReviewRows}
          onUpdateRow={handleUpdateRow}
          onBulkUpdateStatus={handleBulkUpdateStatus}
        />
      )}

      {activeTab === 'rules' && canManageRules && (
        <RulesAnalyzerTab
          language={language}
          discipline={currentDiscipline}
          suggestions={state.suggestions}
          onAddRule={handleAddRule}
          onUpdateRule={handleUpdateRule}
          onToggleRule={handleToggleRule}
          onDeleteRule={handleDeleteRule}
          onAnalyze={handleAnalyze}
          onReviewSuggestions={handleReviewSuggestions}
        />
      )}

      {activeTab === 'disciplines' && canManageDisciplines && (
        <DisciplinesTab
          language={language}
          disciplines={state.disciplines}
          onOpenAddModal={() => setAddModalOpen(true)}
          onUpdate={handleUpdateDiscipline}
          onDelete={handleDeleteDiscipline}
        />
      )}

      {activeTab === 'export' && canExportData && (
        <ExportAuditTab
          language={language}
          lastScans={state.lastScans}
          exportHistory={state.exportHistory}
          onRunExport={handleRunExport}
          onDownloadExcel={handleDownloadExcel}
        />
      )}

      {/* Add Discipline Pop-up Modal (~40% dimmed/blurred backdrop) */}
      <AddDisciplineModal
        open={addModalOpen}
        language={language}
        existingCodes={state.disciplines.map((d) => d.code)}
        onClose={() => setAddModalOpen(false)}
        onCreate={handleCreateDiscipline}
      />
    </div>
  );
}
