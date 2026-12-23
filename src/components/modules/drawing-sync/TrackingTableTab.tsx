import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Edit3, EyeOff, Search, X } from 'lucide-react';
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
    rowsUnit: 'dòng',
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
    inspectorUpRevLabel: 'Đặc quyền Up-Rev: ',
    upRevYes: 'Có — file thường không được ghi đè',
    upRevNo: 'Không',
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
    rowsUnit: 'rows',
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
    inspectorUpRevLabel: 'Up-Rev priority: ',
    upRevYes: 'Yes — regular files cannot overwrite',
    upRevNo: 'No',
    inspectorVerLabel: 'Version: ',
    verLatest: 'Latest (Yellow fill)',
    verOld: 'Previous (Green fill)',
  },
} as const;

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
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);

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
      if (payload.displayName !== undefined || payload.folderName !== undefined) {
        setEditingRowId(null);
      }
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

  return (
    <div className="space-y-4">
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        {/* Select-All + Inline Approve/Ignore + Search & status filters */}
        <div className="flex flex-col gap-3 py-3 pl-3 pr-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-0 sm:flex-nowrap">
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
                      className="inline-flex h-[32px] items-center gap-1.5 rounded-md bg-blue-700 px-3 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5 shrink-0" />
                      {t.approveSelected}
                    </button>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() => handleBulkAction('ignored')}
                      className="inline-flex h-[32px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-300/60 hover:text-slate-950 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white transition-colors whitespace-nowrap disabled:opacity-50"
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
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-8 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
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

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1 shrink-0">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors ${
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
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
          </div>
          <span className="font-mono tabular-nums">
            {filteredRows.length} {t.rowsUnit}
          </span>
        </div>

        <div className="overflow-x-auto">
          {filteredRows.length > 0 ? (
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950/70 text-slate-700 dark:text-slate-300">
                  {canReviewRows && (
                    <th className="sticky left-0 z-10 w-12 min-w-[48px] max-w-[48px] border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-0 py-2.5 text-center">
                      <span className="sr-only">{t.selectRowTitle}</span>
                    </th>
                  )}
                  <th
                    className={`sticky ${canReviewRows ? 'left-12' : 'left-0'} z-10 min-w-[340px] max-w-[500px] border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-4 py-2.5 font-semibold`}
                  >
                    {t.colFolder}
                  </th>
                  <th className="min-w-[155px] border-r border-slate-200 dark:border-slate-800 px-3 py-2.5 font-semibold whitespace-nowrap">
                    {t.colStatus}
                  </th>
                  {columns.map((col) => (
                    <th
                      key={col.label}
                      className={`min-w-[96px] border-r border-slate-200 dark:border-slate-800 px-2.5 py-2.5 text-center font-mono font-semibold whitespace-nowrap ${
                        col.slotIndex === 0
                          ? 'bg-stone-200/80 text-stone-900 dark:bg-stone-800/80 dark:text-stone-100'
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
                  const rowBgClass = isSelected
                    ? 'bg-blue-50 dark:bg-blue-950/45'
                    : isMissing
                      ? 'bg-red-50/90 dark:bg-red-950/35'
                      : isPending
                        ? 'bg-blue-50/60 dark:bg-blue-950/25'
                        : 'bg-white dark:bg-slate-900';

                  return (
                    <tr
                      key={row.id}
                      className={`${rowBgClass} transition-colors hover:bg-slate-300/60 dark:hover:bg-white/20`}
                    >
                      {canReviewRows && (
                        <td
                          className={`sticky left-0 z-10 w-12 min-w-[48px] max-w-[48px] border-r border-slate-200 dark:border-slate-800 px-0 py-2.5 text-center align-middle ${rowBgClass}`}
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
                        className={`sticky ${canReviewRows ? 'left-12' : 'left-0'} z-10 min-w-[340px] max-w-[500px] border-r border-slate-200 dark:border-slate-800 px-4 py-2.5 ${rowBgClass}`}
                      >
                        {editingRowId === row.id ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                autoFocus
                                value={editName}
                                onChange={(e) => setEditName(e.target.value)}
                                placeholder={t.editNameHint}
                                className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 px-2.5 py-1 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={busyRowId === row.id || !editName.trim()}
                                onClick={() =>
                                  handleAction(row.id, {
                                    folderName: editName,
                                    displayName: editName,
                                  })
                                }
                                className="rounded bg-blue-700 px-2 py-1 text-white hover:bg-blue-800 disabled:opacity-50"
                                title={t.saveNameTitle}
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingRowId(null)}
                                className="rounded border border-slate-300 dark:border-slate-600 px-2 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-white/20"
                                title={t.cancelTitle}
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                              {t.editNameHint}
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-0.5">
                            <div
                              className={`font-medium leading-snug whitespace-normal break-words ${
                                isMissing
                                  ? 'text-red-900 dark:text-red-200'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {row.folderName && row.folderName.length > row.displayName.length
                                ? row.folderName
                                : row.displayName}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              <span>{row.dwgCode || t.noDwgCode}</span>
                              <span aria-hidden="true">·</span>
                              <span>{row.rowType}</span>
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="border-r border-slate-200 dark:border-slate-800 px-3 py-2 align-middle">
                        <div className="space-y-1.5">
                          <div
                            className={`font-medium whitespace-nowrap ${
                              isMissing
                                ? 'text-red-700 dark:text-red-300'
                                : isPending
                                  ? 'text-blue-700 dark:text-blue-300'
                                  : row.status === 'ignored'
                                    ? 'text-slate-500 dark:text-slate-400'
                                    : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {getDrawingStatusLabel(row.status, language)}
                          </div>

                          {canReviewRows && (
                            <div className="flex flex-wrap items-center gap-1">
                              {isPending && (
                                <button
                                  type="button"
                                  disabled={busyRowId === row.id}
                                  onClick={() => handleAction(row.id, { status: 'active' })}
                                  className="inline-flex items-center gap-1 rounded bg-blue-700 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-blue-800"
                                >
                                  <Check className="h-3 w-3" />
                                  {t.approveBtn}
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => {
                                  setEditingRowId(row.id);
                                  setEditName(
                                    row.folderName && row.folderName.length > row.displayName.length
                                      ? row.folderName
                                      : row.displayName,
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-600 px-1.5 py-0.5 text-[11px] text-slate-700 dark:text-slate-200 hover:bg-slate-300/60 dark:hover:bg-white/20"
                                title={t.editBtnTitle}
                              >
                                <Edit3 className="h-3 w-3" />
                              </button>

                              {isPending && (
                                <button
                                  type="button"
                                  disabled={busyRowId === row.id}
                                  onClick={() => handleAction(row.id, { status: 'ignored' })}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-600 px-1.5 py-0.5 text-[11px] text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-white/20"
                                  title={t.ignoreBtnTitle}
                                >
                                  <EyeOff className="h-3 w-3" />
                                </button>
                              )}

                              {row.status === 'ignored' && (
                                <button
                                  type="button"
                                  disabled={busyRowId === row.id}
                                  onClick={() => handleAction(row.id, { status: 'active' })}
                                  className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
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
                              title={cell.fullPath || t.missingPathTitle}
                            >
                              {cell.date}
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

      {selectedCellInfo && (
        <div className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 space-y-2.5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-0.5">
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {selectedCellInfo.row.dwgCode || selectedCellInfo.row.discipline} ·{' '}
                {selectedCellInfo.cell.slotLabel} · {selectedCellInfo.cell.date}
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
