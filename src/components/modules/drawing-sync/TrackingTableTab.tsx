import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, EyeOff, Search, X } from 'lucide-react';
import type {
  DrawingRow,
  DrawingStatus,
  RevisionCell,
} from '../../../types/drawingSync';
import { getDrawingStatusLabel } from '../../../types/drawingSync';
import type { LanguageCode } from '../../../types/preferences';

interface TrackingTableTabProps {
  language: LanguageCode;
  rows: DrawingRow[];
  selectedDiscipline: string;
  canReviewRows?: boolean;
  onUpdateRow: (
    rowId: string,
    payload: { status?: DrawingStatus; displayName?: string; folderName?: string },
  ) => Promise<void>;
  onBulkUpdateStatus: (
    rowIds: string[],
    status: 'active' | 'ignored' | 'pending_review',
  ) => Promise<void>;
}

type StatusFilter = 'all' | 'pending_review' | 'missing_folder' | 'has_missing_comment' | 'ignored';

const COPY = {
  vi: {
    searchPlaceholder: 'Tìm mã bản vẽ hoặc tên thư mục...',
    selectAllTitle: 'Chọn tất cả dòng đang hiển thị',
    selectRowTitle: 'Chọn dòng bản vẽ',
    selectedCount: (n: number) => `${n} đã chọn`,
    approveSelected: 'Approve',
    ignoreSelected: 'Ignore',
    clearSelectionTitle: 'Bỏ chọn tất cả',
    filterAll: 'Đang theo dõi',
    filterPending: 'Chờ duyệt',
    filterMissing: 'Thiếu thư mục',
    filterNoComment: 'Mất comment',
    filterIgnored: 'Đã bỏ qua',
    legendTitle: 'Chú giải ô ngày',
    legendLatest: 'Mới nhất (Vàng)',
    legendOlder: 'Phiên bản cũ (Xanh lá)',
    legendPending: 'Mới phát hiện · Chờ duyệt',
    legendMissing: 'Thiếu thư mục',
    legendStamped: '* Up-Rev đè tem RLMU3',
    rowsUnit: 'dòng',
    horizontalScrollLabel: 'Thanh cuộn ngang bảng bản vẽ',
    colFolder: 'Mã / Tên bản vẽ (Full Folder)',
    colStatus: 'Trạng thái',
    noDwgCode: 'Không có mã DWG',
    editNameHint: 'Dán full đường dẫn hoặc sửa trực tiếp tên folder đầy đủ',
    saveNameTitle: 'Lưu tên folder',
    cancelTitle: 'Hủy',
    approveBtn: 'Duyệt',
    editBtnTitle: 'Sửa / dán link lấy tên folder đầy đủ',
    ignoreBtnTitle: 'Bỏ qua dòng này',
    restoreBtn: 'Khôi phục',
    missingPathTitle: 'Thiếu đường dẫn gốc (Comment)',
    emptyTitle: 'Không có bản vẽ phù hợp bộ lọc hiện tại',
    emptyDesc: 'Thử xóa từ khóa tìm kiếm, đổi trạng thái lọc hoặc nạp file snapshot mới.',
    inspectorTitle: 'Chi tiết phiên bản bản vẽ',
    closeInspector: 'Đóng chi tiết',
    inspectorPathLabel: 'Đường dẫn gốc (Comment Excel)',
    inspectorMissingPath: 'Thiếu đường dẫn gốc — Export sẽ cảnh báo mất comment.',
    inspectorFileLabel: 'Tệp: ',
    inspectorLenLabel: 'Độ dài đường dẫn: ',
    charsUnit: 'ký tự',
    longPathNote: ' (Vượt MAX_PATH Windows — đã xử lý \\\\?\\)',
    safePathNote: ' (An toàn)',
    inspectorUpRevLabel: 'Đè tem Up-Rev (*): ',
    upRevYes: 'Có — đã gán vào RLMU3 (file thường không được ghi đè)',
    upRevNo: 'Không',
    inspectorOverwrittenLabel: 'Đã đè lên tệp cũ: ',
    inspectorMergedLabel: 'Gộp / chọn mới nhất: ',
    mergedDetail: (n: number) => `Đã gộp 3 mốc mới nhất từ ${n} file trong Rev này`,
    candidateDetail: (n: number) => `Đã chọn bản modified mới nhất trong ${n} file cùng vị trí`,
    inspectorVerLabel: 'Phiên bản: ',
    verLatest: 'Mới nhất (tô Vàng)',
    verOld: 'Phiên bản cũ (tô Xanh lá)',
  },
  en: {
    searchPlaceholder: 'Search drawing code or folder name...',
    selectAllTitle: 'Select all visible rows',
    selectRowTitle: 'Select drawing row',
    selectedCount: (n: number) => `${n} selected`,
    approveSelected: 'Approve',
    ignoreSelected: 'Ignore',
    clearSelectionTitle: 'Clear selection',
    filterAll: 'Tracking',
    filterPending: 'Pending',
    filterMissing: 'Missing folder',
    filterNoComment: 'No comment',
    filterIgnored: 'Ignored',
    legendTitle: 'Cell legend',
    legendLatest: 'Latest (Yellow)',
    legendOlder: 'Previous (Green)',
    legendPending: 'New · Pending review',
    legendMissing: 'Missing folder',
    legendStamped: '* Up-Rev stamped on RLMU3',
    rowsUnit: 'rows',
    horizontalScrollLabel: 'Horizontal scroll bar for drawing table',
    colFolder: 'Drawing Code / Full Folder Name',
    colStatus: 'Status',
    noDwgCode: 'No DWG code',
    editNameHint: 'Paste full path or edit the complete folder name directly',
    saveNameTitle: 'Save folder name',
    cancelTitle: 'Cancel',
    approveBtn: 'Approve',
    editBtnTitle: 'Edit / paste link for full folder name',
    ignoreBtnTitle: 'Ignore this row',
    restoreBtn: 'Restore',
    missingPathTitle: 'Missing source path (Comment)',
    emptyTitle: 'No drawings match the current filter',
    emptyDesc: 'Try clearing the search query, changing the filter, or loading a snapshot JSON.',
    inspectorTitle: 'Drawing Revision Details',
    closeInspector: 'Close details',
    inspectorPathLabel: 'Source path (Excel Comment)',
    inspectorMissingPath: 'Missing source path — Export will flag a missing comment.',
    inspectorFileLabel: 'File: ',
    inspectorLenLabel: 'Path length: ',
    charsUnit: 'chars',
    longPathNote: ' (Exceeds Windows MAX_PATH — handled with \\\\?\\)',
    safePathNote: ' (Safe)',
    inspectorUpRevLabel: 'Up-Rev stamp (*): ',
    upRevYes: 'Yes — placed in RLMU3 (regular files cannot overwrite)',
    upRevNo: 'No',
    inspectorOverwrittenLabel: 'Stamped over: ',
    inspectorMergedLabel: 'Merged / latest pick: ',
    mergedDetail: (n: number) => `Kept 3 newest milestones from ${n} files in this Rev`,
    candidateDetail: (n: number) => `Picked latest modified file out of ${n} candidates`,
    inspectorVerLabel: 'Version: ',
    verLatest: 'Latest (Yellow fill)',
    verOld: 'Previous (Green fill)',
  },
} as const;

function splitDrawingDisplayName(rawName: string): { codeLine: string; detailLine: string } {
  const trimmed = rawName.trim();
  if (!trimmed) return { codeLine: '', detailLine: '' };
  const match = trimmed.match(/^(.*?[-_\s]SD)(?=$|[\s_-])/i);
  if (!match) {
    return { codeLine: trimmed, detailLine: '' };
  }
  const codeLine = match[1].trim();
  const detailLine = trimmed
    .slice(match[1].length)
    .replace(/^[\s_-]+/, '')
    .trim();
  return { codeLine, detailLine };
}

export default function TrackingTableTab({
  language,
  rows,
  selectedDiscipline,
  canReviewRows = true,
  onUpdateRow,
  onBulkUpdateStatus,
}: TrackingTableTabProps) {
  const t = COPY[language];
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [selectedCellInfo, setSelectedCellInfo] = useState<{
    row: DrawingRow;
    cell: RevisionCell;
  } | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [isToolbarStuck, setIsToolbarStuck] = useState(false);
  const [scrollMetrics, setScrollMetrics] = useState({
    hasOverflowX: false,
    scrollWidth: 0,
    scrollbarGap: 0,
    isScrolledRight: false,
  });
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const toolbarSentinelRef = useRef<HTMLDivElement | null>(null);
  const tableScrollRef = useRef<HTMLDivElement | null>(null);
  const bottomScrollRef = useRef<HTMLDivElement | null>(null);
  const tableRef = useRef<HTMLTableElement | null>(null);
  const scrollSyncSourceRef = useRef<'table' | 'bar' | null>(null);
  const scrollSyncFrameRef = useRef<number | null>(null);

  const disciplineRows = useMemo(() => {
    return rows.filter((r) => r.discipline === selectedDiscipline);
  }, [rows, selectedDiscipline]);

  // Reset selection when switching disciplines
  useEffect(() => {
    setSelectedRowIds(new Set());
  }, [selectedDiscipline]);

  // Prune IDs that disappeared after snapshot reload while keeping valid selections intact
  useEffect(() => {
    const validIds = new Set(disciplineRows.map((r) => r.id));
    setSelectedRowIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [disciplineRows]);

  const columns = useMemo(() => {
    const map = new Map<string, { revNumber: number; slotIndex: number; label: string }>();
    for (const row of disciplineRows) {
      for (const cell of row.cells) {
        map.set(cell.slotLabel, {
          revNumber: cell.revNumber,
          slotIndex: cell.slotIndex,
          label: cell.slotLabel,
        });
      }
    }
    const sorted = Array.from(map.values()).sort((a, b) => {
      if (a.revNumber !== b.revNumber) return a.revNumber - b.revNumber;
      if (a.slotIndex !== b.slotIndex) return a.slotIndex - b.slotIndex;
      return a.label.localeCompare(b.label);
    });
    return sorted.length > 0 ? sorted : [{ revNumber: 1, slotIndex: 0, label: 'Rev01' }];
  }, [disciplineRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return disciplineRows.filter((row) => {
      if (statusFilter === 'pending_review' && row.status !== 'pending_review') return false;
      if (statusFilter === 'missing_folder' && row.status !== 'missing_folder') return false;
      if (statusFilter === 'ignored' && row.status !== 'ignored') return false;
      if (
        statusFilter === 'has_missing_comment' &&
        !row.cells.some((c) => c.isLatest && !c.fullPath.trim())
      ) {
        return false;
      }
      if (statusFilter === 'all' && row.status === 'ignored') return false;
      if (!q) return true;
      return (
        row.displayName.toLowerCase().includes(q) ||
        row.dwgCode.toLowerCase().includes(q) ||
        row.folderName.toLowerCase().includes(q)
      );
    });
  }, [disciplineRows, search, statusFilter]);

  const visibleSelectedCount = useMemo(() => {
    let count = 0;
    for (const row of filteredRows) {
      if (selectedRowIds.has(row.id)) count += 1;
    }
    return count;
  }, [filteredRows, selectedRowIds]);

  const allVisibleSelected = filteredRows.length > 0 && visibleSelectedCount === filteredRows.length;
  const someVisibleSelected = visibleSelectedCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  // Detect when toolbar docks flush beneath the sticky h-16 (64px) Drawing Sync header
  useEffect(() => {
    const sentinel = toolbarSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsToolbarStuck(!entry.isIntersecting && entry.boundingClientRect.top <= 64);
      },
      { threshold: 0, rootMargin: '-64px 0px 0px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // Measure horizontal overflow & vertical scrollbar width to keep sticky bottom scrollbar pixel-exact
  useEffect(() => {
    const container = tableScrollRef.current;
    const table = tableRef.current;
    if (!container) return;

    const measure = () => {
      const hasOverflowX = container.scrollWidth > container.clientWidth + 1;
      const scrollbarGap = Math.max(0, container.offsetWidth - container.clientWidth);
      const isScrolledRight = container.scrollLeft > 2;
      setScrollMetrics((prev) =>
        prev.hasOverflowX === hasOverflowX &&
        prev.scrollWidth === container.scrollWidth &&
        prev.scrollbarGap === scrollbarGap &&
        prev.isScrolledRight === isScrolledRight
          ? prev
          : {
              hasOverflowX,
              scrollWidth: container.scrollWidth,
              scrollbarGap,
              isScrolledRight,
            },
      );
      if (bottomScrollRef.current && bottomScrollRef.current.scrollLeft !== container.scrollLeft) {
        bottomScrollRef.current.scrollLeft = container.scrollLeft;
      }
    };

    measure();
    window.addEventListener('resize', measure);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(measure);
      ro.observe(container);
      if (table) ro.observe(table);
    }

    return () => {
      window.removeEventListener('resize', measure);
      ro?.disconnect();
    };
  }, [columns.length, filteredRows.length, statusFilter, selectedDiscipline]);

  useEffect(() => {
    return () => {
      if (scrollSyncFrameRef.current !== null) {
        window.cancelAnimationFrame(scrollSyncFrameRef.current);
      }
    };
  }, []);

  function scheduleClearSyncSource() {
    if (scrollSyncFrameRef.current !== null) {
      window.cancelAnimationFrame(scrollSyncFrameRef.current);
    }
    scrollSyncFrameRef.current = window.requestAnimationFrame(() => {
      scrollSyncSourceRef.current = null;
      scrollSyncFrameRef.current = null;
    });
  }

  function handleTableScroll() {
    const container = tableScrollRef.current;
    if (!container) return;
    const nextScrolledRight = container.scrollLeft > 2;
    setScrollMetrics((prev) =>
      prev.isScrolledRight === nextScrolledRight
        ? prev
        : { ...prev, isScrolledRight: nextScrolledRight },
    );
    if (scrollSyncSourceRef.current === 'bar') return;
    scrollSyncSourceRef.current = 'table';
    if (bottomScrollRef.current) {
      bottomScrollRef.current.scrollLeft = container.scrollLeft;
    }
    scheduleClearSyncSource();
  }

  function handleBottomScroll() {
    const bar = bottomScrollRef.current;
    const container = tableScrollRef.current;
    if (!bar || !container || scrollSyncSourceRef.current === 'table') return;
    scrollSyncSourceRef.current = 'bar';
    container.scrollLeft = bar.scrollLeft;
    const nextScrolledRight = bar.scrollLeft > 2;
    setScrollMetrics((prev) =>
      prev.isScrolledRight === nextScrolledRight
        ? prev
        : { ...prev, isScrolledRight: nextScrolledRight },
    );
    scheduleClearSyncSource();
  }

  function handleToggleSelectAllVisible() {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const row of filteredRows) next.delete(row.id);
      } else {
        for (const row of filteredRows) next.add(row.id);
      }
      return next;
    });
  }

  function handleToggleRowSelection(rowId: string) {
    setSelectedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) {
        next.delete(rowId);
      } else {
        next.add(rowId);
      }
      return next;
    });
  }

  async function handleBulkAction(status: 'active' | 'ignored') {
    const ids = Array.from(selectedRowIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      await onBulkUpdateStatus(ids, status);
      setSelectedRowIds(new Set());
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleAction(
    rowId: string,
    payload: { status?: DrawingStatus; displayName?: string; folderName?: string },
  ) {
    setBusyRowId(rowId);
    try {
      await onUpdateRow(rowId, payload);
    } finally {
      setBusyRowId(null);
    }
  }

  const filters: Array<{ id: StatusFilter; label: string }> = [
    { id: 'all', label: t.filterAll },
    { id: 'pending_review', label: t.filterPending },
    { id: 'missing_folder', label: t.filterMissing },
    { id: 'has_missing_comment', label: t.filterNoComment },
    { id: 'ignored', label: t.filterIgnored },
  ];

  const totalSelected = selectedRowIds.size;
  const hasPendingSelected = useMemo(() => {
    if (selectedRowIds.size === 0) return false;
    for (const row of disciplineRows) {
      if (selectedRowIds.has(row.id) && row.status === 'pending_review') {
        return true;
      }
    }
    return false;
  }, [disciplineRows, selectedRowIds]);

  const frozenEdgeShadow = scrollMetrics.isScrolledRight
    ? 'shadow-[4px_0_10px_-4px_rgba(15,23,42,0.16)] dark:shadow-[4px_0_12px_-4px_rgba(0,0,0,0.65)]'
    : '';

  return (
    <div className="space-y-2.5">
      <div ref={toolbarSentinelRef} className="h-0 w-full pointer-events-none" aria-hidden="true" />
      <div
        className={`sticky top-16 z-20 border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm transition-shadow duration-150 ${
          isToolbarStuck
            ? 'shadow-[0_6px_16px_-10px_rgba(15,23,42,0.28)] dark:shadow-[0_8px_18px_-10px_rgba(0,0,0,0.75)]'
            : ''
        }`}
      >
        {/* Select-All + Inline Approve/Ignore + Search & status filters */}
        <div className="flex flex-col gap-2 py-1.5 pl-3 pr-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2 min-w-0 sm:flex-nowrap">
            {canReviewRows && (
              <label
                title={t.selectAllTitle}
                className={`inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors ${
                  allVisibleSelected || someVisibleSelected
                    ? 'border-blue-700 bg-blue-50 dark:border-blue-400 dark:bg-blue-950/50'
                    : 'border-slate-300 bg-white hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:hover:bg-slate-800'
                }`}
              >
                <input
                  ref={selectAllRef}
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={filteredRows.length === 0 || bulkBusy}
                  onChange={handleToggleSelectAllVisible}
                  aria-label={t.selectAllTitle}
                  className="h-3 w-3 cursor-pointer accent-blue-700 dark:accent-blue-500 disabled:cursor-not-allowed"
                />
              </label>
            )}

            {canReviewRows && totalSelected > 0 && (
              <div className="flex items-center gap-1.5 shrink-0 ei-view-enter">
                {hasPendingSelected && (
                  <>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkAction('active')}
                      className="inline-flex h-[30px] items-center gap-1 rounded-md bg-blue-700 px-2.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      {t.approveSelected}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkAction('ignored')}
                      className="inline-flex h-[30px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-300/60 hover:text-slate-950 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <EyeOff className="h-3.5 w-3.5 shrink-0" />
                      {t.ignoreSelected}
                    </button>
                  </>
                )}
                <span className="px-1 font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  {t.selectedCount(totalSelected)}
                </span>
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={() => setSelectedRowIds(new Set())}
                  title={t.clearSelectionTitle}
                  aria-label={t.clearSelectionTitle}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/20 dark:hover:text-white transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="relative flex-1 min-w-[200px] max-w-md transition-all duration-150">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-8 pr-7 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label={t.cancelTitle}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-0.5 rounded-md bg-slate-100 dark:bg-slate-800 p-0.5 shrink-0">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  statusFilter === f.id
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-200/90 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/20 dark:hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-slate-900 dark:text-slate-100">
              {t.legendTitle}
            </span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 bg-amber-300 border border-amber-500/60 dark:bg-amber-500/40" />
              {t.legendLatest}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 bg-emerald-300 border border-emerald-600/40 dark:bg-emerald-500/35" />
              {t.legendOlder}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 bg-blue-100 border border-blue-400 dark:bg-blue-500/30" />
              {t.legendPending}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 bg-red-600 border border-red-700 dark:bg-red-500/60" />
              {t.legendMissing}
            </span>
            <span className="inline-flex items-center gap-1 font-medium text-violet-800 dark:text-violet-300">
              {t.legendStamped}
            </span>
          </div>
          <span className="font-mono tabular-nums">
            {filteredRows.length} {t.rowsUnit}
          </span>
        </div>

        <div className="relative isolate">
          <div
            ref={tableScrollRef}
            onScroll={handleTableScroll}
            className={`overflow-auto max-h-[calc(100vh-196px)] min-h-[260px] ${
              scrollMetrics.hasOverflowX ? 'ei-table-scroll' : ''
            }`}
          >
            {filteredRows.length > 0 ? (
              <table ref={tableRef} className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="text-slate-700 dark:text-slate-300">
                    {canReviewRows && (
                      <th className="sticky top-0 left-0 z-30 w-12 min-w-[48px] max-w-[48px] border-b border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-0 py-2.5 text-center">
                        <span className="sr-only">{t.selectRowTitle}</span>
                      </th>
                    )}
                    <th
                      className={`sticky top-0 ${canReviewRows ? 'left-12' : 'left-0'} z-30 min-w-[240px] sm:min-w-[300px] max-w-[440px] border-b border-r border-r-slate-300 dark:border-r-slate-700 border-b-slate-200 dark:border-b-slate-800 bg-slate-100 dark:bg-slate-950 px-4 py-2.5 font-semibold ${frozenEdgeShadow}`}
                    >
                      {t.colFolder}
                    </th>
                    <th className="sticky top-0 z-20 w-[92px] min-w-[82px] max-w-[104px] border-b border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-2 py-2.5 text-center font-semibold whitespace-nowrap">
                      {t.colStatus}
                    </th>
                    {columns.map((col) => (
                      <th
                        key={col.label}
                        className={`sticky top-0 z-20 min-w-[96px] border-b border-r border-slate-200 dark:border-slate-800 px-2.5 py-2.5 text-center font-mono font-semibold whitespace-nowrap ${
                          col.slotIndex === 0
                            ? 'bg-stone-200 text-stone-900 dark:bg-stone-800 dark:text-stone-100'
                            : 'bg-violet-900 text-white dark:bg-violet-950'
                        }`}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredRows.map((row) => {
                    const isMissing = row.status === 'missing_folder';
                    const isPending = row.status === 'pending_review';
                    const isSelected = selectedRowIds.has(row.id);
                    const cellBySlot = new Map(row.cells.map((c) => [c.slotLabel, c]));
                    // Fully opaque fills prevent horizontally scrolled dates from bleeding through frozen columns
                    const rowBgClass = isSelected
                      ? 'bg-blue-100 dark:bg-blue-950 group-hover:bg-blue-200 dark:group-hover:bg-blue-900'
                      : isMissing
                        ? 'bg-red-50 dark:bg-[#2a1219] group-hover:bg-red-100 dark:group-hover:bg-[#3a1822]'
                        : isPending
                          ? 'bg-sky-50 dark:bg-[#0f1f38] group-hover:bg-sky-100 dark:group-hover:bg-[#172c4d]'
                          : 'bg-white dark:bg-slate-900 group-hover:bg-slate-200 dark:group-hover:bg-slate-800';

                    return (
                      <tr
                        key={row.id}
                        className={`group transition-colors ${rowBgClass}`}
                      >
                        {canReviewRows && (
                          <td
                            className={`sticky left-0 z-10 w-12 min-w-[48px] max-w-[48px] border-r border-slate-200 dark:border-slate-800 px-0 py-2.5 text-center align-middle transition-colors ${rowBgClass}`}
                          >
                            <div className="flex items-center justify-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={bulkBusy}
                                onChange={() => handleToggleRowSelection(row.id)}
                                aria-label={`${t.selectRowTitle}: ${row.dwgCode || row.displayName}`}
                                className="h-3 w-3 cursor-pointer accent-blue-700 dark:accent-blue-500 disabled:cursor-not-allowed"
                              />
                            </div>
                          </td>
                        )}
                        <td
                          className={`sticky ${canReviewRows ? 'left-12' : 'left-0'} z-10 min-w-[240px] sm:min-w-[300px] max-w-[440px] border-r border-r-slate-300 dark:border-r-slate-700 px-4 py-2 transition-colors ${rowBgClass} ${frozenEdgeShadow}`}
                        >
                          {(() => {
                            const rawName =
                              row.folderName && row.folderName.length > row.displayName.length
                                ? row.folderName
                                : row.displayName;
                            const { codeLine, detailLine } = splitDrawingDisplayName(rawName);
                            return (
                              <div className="space-y-0.5" title={rawName}>
                                <div
                                  className={`font-mono text-xs font-semibold leading-snug tracking-tight break-words ${
                                    isMissing
                                      ? 'text-red-900 dark:text-red-200'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {codeLine}
                                </div>
                                {detailLine && (
                                  <div
                                    className={`text-[11px] font-normal leading-snug break-words ${
                                      isMissing
                                        ? 'text-red-800/85 dark:text-red-200/85'
                                        : 'text-slate-600 dark:text-slate-300'
                                    }`}
                                  >
                                    {detailLine}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>

                      <td className="w-[92px] min-w-[82px] max-w-[104px] border-r border-slate-200 dark:border-slate-800 px-1.5 py-2 text-center align-middle">
                        <div className="flex flex-col items-center justify-center gap-1">
                          {row.status === 'active' ? (
                            <span
                              title={getDrawingStatusLabel(row.status, language)}
                              aria-label={getDrawingStatusLabel(row.status, language)}
                              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400"
                            >
                              <Check className="h-3.5 w-3.5" strokeWidth={2.75} />
                            </span>
                          ) : (
                            <div
                              className={`text-[11px] font-medium leading-tight whitespace-nowrap ${
                                isMissing
                                  ? 'text-red-700 dark:text-red-300'
                                  : isPending
                                    ? 'text-blue-700 dark:text-blue-300'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {getDrawingStatusLabel(row.status, language)}
                            </div>
                          )}

                          {canReviewRows && (isPending || row.status === 'ignored') && (
                            <div className="flex items-center justify-center gap-1">
                              {isPending && (
                                <button
                                  type="button"
                                  disabled={busyRowId === row.id}
                                  onClick={() => handleAction(row.id, { status: 'active' })}
                                  className="inline-flex h-5 w-5 items-center justify-center rounded bg-blue-700 text-white hover:bg-blue-800 disabled:opacity-50"
                                  title={t.approveBtn}
                                  aria-label={t.approveBtn}
                                >
                                  <Check className="h-3 w-3" />
                                </button>
                              )}

                              {isPending && (
                                <button
                                  type="button"
                                  disabled={busyRowId === row.id}
                                  onClick={() => handleAction(row.id, { status: 'ignored' })}
                                  className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-white/20 disabled:opacity-50"
                                  title={t.ignoreBtnTitle}
                                  aria-label={t.ignoreBtnTitle}
                                >
                                  <EyeOff className="h-3 w-3" />
                                </button>
                              )}

                              {row.status === 'ignored' && (
                                <button
                                  type="button"
                                  disabled={busyRowId === row.id}
                                  onClick={() => handleAction(row.id, { status: 'active' })}
                                  className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                                >
                                  {t.restoreBtn}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>

                      {columns.map((col) => {
                        const cell = cellBySlot.get(col.label);
                        if (!cell) {
                          return (
                            <td
                              key={col.label}
                              className="border-r border-slate-200 dark:border-slate-800 px-2 py-2 text-center text-slate-300 dark:text-slate-700"
                            >
                              —
                            </td>
                          );
                        }
                        const tooltipLines = [cell.fullPath || t.missingPathTitle];
                        if (cell.isUpRev) {
                          tooltipLines.push(
                            cell.overwrittenFileName
                              ? `[Up-Rev *] ${t.inspectorOverwrittenLabel}${cell.overwrittenFileName}`
                              : `[Up-Rev *] ${t.upRevYes}`,
                          );
                        }
                        if (cell.mergedFromCount && cell.mergedFromCount > 3) {
                          tooltipLines.push(t.mergedDetail(cell.mergedFromCount));
                        } else if (cell.candidateCount && cell.candidateCount > 1 && !cell.isUpRev) {
                          tooltipLines.push(t.candidateDetail(cell.candidateCount));
                        }
                        return (
                          <td
                            key={col.label}
                            className={`border-r border-slate-200 dark:border-slate-800 p-0 ${
                              cell.isLatest
                                ? 'bg-amber-300/90 dark:bg-amber-500/35'
                                : 'bg-emerald-300/75 dark:bg-emerald-500/25'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedCellInfo({ row, cell })}
                              className="flex h-full min-h-[42px] w-full items-center justify-center px-2 py-1.5 font-mono text-xs font-semibold tabular-nums whitespace-nowrap text-slate-950 dark:text-slate-50 hover:bg-black/10 dark:hover:bg-white/20 transition-colors"
                              title={tooltipLines.join('\n')}
                            >
                              {cell.date}
                              {cell.isUpRev && (
                                <span
                                  aria-label="Up-Rev"
                                  className="ml-0.5 text-violet-900 dark:text-violet-200"
                                >
                                  *
                                </span>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 px-6 py-10 text-center">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                {t.emptyTitle}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{t.emptyDesc}</p>
            </div>
          )}
          </div>
        </div>

        {scrollMetrics.hasOverflowX && (
          <div
            className="sticky bottom-0 z-20 border-t border-slate-200 dark:border-slate-700 bg-slate-50/95 dark:bg-slate-900/95 backdrop-blur-sm py-1"
            style={{ paddingRight: `${scrollMetrics.scrollbarGap}px` }}
          >
            <div
              ref={bottomScrollRef}
              onScroll={handleBottomScroll}
              aria-label={t.horizontalScrollLabel}
              className="ei-sticky-x-scroll overflow-x-auto overflow-y-hidden"
            >
              <div style={{ width: `${scrollMetrics.scrollWidth}px`, height: '1px' }} />
            </div>
          </div>
        )}
      </div>

      {selectedCellInfo && (
        <div className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {selectedCellInfo.row.dwgCode || selectedCellInfo.row.discipline} ·{' '}
                {selectedCellInfo.cell.slotLabel} · {selectedCellInfo.cell.date}
                {selectedCellInfo.cell.isUpRev ? ' *' : ''}
              </div>
              <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                {t.inspectorTitle}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setSelectedCellInfo(null)}
              className="rounded p-1 text-slate-500 hover:bg-slate-300/60 hover:text-slate-900 dark:hover:bg-white/20 dark:hover:text-white"
              aria-label={t.closeInspector}
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 text-xs md:grid-cols-2">
            <div className="space-y-1">
              <div className="text-slate-500 dark:text-slate-400">{t.inspectorPathLabel}</div>
              <div className="break-all border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2.5 font-mono text-[11px] text-slate-900 dark:text-slate-100">
                {selectedCellInfo.cell.fullPath || t.inspectorMissingPath}
              </div>
            </div>
            <div className="space-y-1.5 text-slate-700 dark:text-slate-300">
              <div>
                <span className="text-slate-500 dark:text-slate-400">{t.inspectorFileLabel}</span>
                <span className="font-mono break-all">{selectedCellInfo.cell.fileName || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">{t.inspectorLenLabel}</span>
                <span className="font-mono tabular-nums">
                  {selectedCellInfo.cell.fullPath.length} {t.charsUnit}
                  {selectedCellInfo.cell.fullPath.length >= 260
                    ? t.longPathNote
                    : t.safePathNote}
                </span>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">{t.inspectorUpRevLabel}</span>
                <span>{selectedCellInfo.cell.isUpRev ? t.upRevYes : t.upRevNo}</span>
              </div>
              {selectedCellInfo.cell.overwrittenFileName && (
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    {t.inspectorOverwrittenLabel}
                  </span>
                  <span className="font-mono break-all">
                    {selectedCellInfo.cell.overwrittenFileName}
                  </span>
                </div>
              )}
              {((selectedCellInfo.cell.mergedFromCount || 0) > 3 ||
                (selectedCellInfo.cell.candidateCount || 0) > 1) && (
                <div>
                  <span className="text-slate-500 dark:text-slate-400">
                    {t.inspectorMergedLabel}
                  </span>
                  <span>
                    {(selectedCellInfo.cell.mergedFromCount || 0) > 3
                      ? t.mergedDetail(selectedCellInfo.cell.mergedFromCount!)
                      : t.candidateDetail(selectedCellInfo.cell.candidateCount!)}
                  </span>
                </div>
              )}
              <div>
                <span className="text-slate-500 dark:text-slate-400">{t.inspectorVerLabel}</span>
                <span>{selectedCellInfo.cell.isLatest ? t.verLatest : t.verOld}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
