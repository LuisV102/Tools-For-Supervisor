import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  EyeOff,
  Link2,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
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
  onUpdateRow: (
    rowId: string,
    payload: { status?: DrawingStatus; displayName?: string; folderName?: string },
  ) => Promise<void>;
  onUpsertFromLink: (folderPath: string) => Promise<void>;
}

type StatusFilter = 'all' | 'pending_review' | 'missing_folder' | 'has_missing_comment' | 'ignored';

const COPY = {
  vi: {
    searchPlaceholder: 'Tìm mã bản vẽ hoặc tên thư mục...',
    filterAll: 'Đang theo dõi',
    filterPending: 'Chờ duyệt',
    filterMissing: 'Thiếu thư mục',
    filterNoComment: 'Mất comment',
    filterIgnored: 'Đã bỏ qua',
    linkInputLabel: 'Thêm / Cập nhật tên folder đầy đủ từ đường dẫn:',
    linkInputPlaceholder: 'Dán đường dẫn thư mục hoặc tệp (ví dụ: U:\\02. ELE\\94. F4-PTSC-ELE-DWG-50002-SD_Tên đầy đủ\\IFC\\01. Rev.01\\file.pdf)',
    linkSubmit: 'Cập nhật tên folder',
    linkSubmitting: 'Đang xử lý...',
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
    latestShort: 'Mới',
    emptyTitle: 'Không có bản vẽ phù hợp bộ lọc hiện tại',
    emptyDesc: 'Thử xóa từ khóa tìm kiếm, đổi trạng thái lọc hoặc quét/dán đường dẫn thư mục mới.',
    inspectorTitle: 'Chi tiết phiên bản bản vẽ',
    closeInspector: 'Đóng chi tiết',
    inspectorPathLabel: 'Đường dẫn gốc (Comment Excel)',
    inspectorMissingPath: 'Thiếu đường dẫn gốc — Export sẽ cảnh báo mất comment.',
    inspectorFileLabel: 'Tệp: ',
    inspectorLenLabel: 'Độ dài đường dẫn: ',
    charsUnit: 'ký tự',
    longPathNote: ' (Vượt MAX_PATH Windows — Python tự chuyển \\\\?\\)',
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
    filterAll: 'Tracking',
    filterPending: 'Pending',
    filterMissing: 'Missing folder',
    filterNoComment: 'No comment',
    filterIgnored: 'Ignored',
    linkInputLabel: 'Add / Update full folder name from path:',
    linkInputPlaceholder: 'Paste folder or file path (e.g. U:\\02. ELE\\94. F4-PTSC-ELE-DWG-50002-SD_Full Name\\IFC\\01. Rev.01\\file.pdf)',
    linkSubmit: 'Update folder name',
    linkSubmitting: 'Updating...',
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
    latestShort: 'New',
    emptyTitle: 'No drawings match the current filter',
    emptyDesc: 'Try clearing the search query, changing the filter, or scanning/pasting a folder path.',
    inspectorTitle: 'Drawing Revision Details',
    closeInspector: 'Close details',
    inspectorPathLabel: 'Source path (Excel Comment)',
    inspectorMissingPath: 'Missing source path — Export will flag a missing comment.',
    inspectorFileLabel: 'File: ',
    inspectorLenLabel: 'Path length: ',
    charsUnit: 'chars',
    longPathNote: ' (Exceeds Windows MAX_PATH — Python auto-prefixes \\\\?\\)',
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
  onUpdateRow,
  onUpsertFromLink,
}: TrackingTableTabProps) {
  const t = COPY[language];
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [folderLinkInput, setFolderLinkInput] = useState('');
  const [submittingLink, setSubmittingLink] = useState(false);
  const [selectedCellInfo, setSelectedCellInfo] = useState<{
    row: DrawingRow;
    cell: RevisionCell;
  } | null>(null);
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [busyRowId, setBusyRowId] = useState<string | null>(null);

  const disciplineRows = useMemo(() => {
    return rows.filter((r) => r.discipline === selectedDiscipline);
  }, [rows, selectedDiscipline]);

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

  async function handleLinkSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = folderLinkInput.trim();
    if (!trimmed) return;
    setSubmittingLink(true);
    try {
      await onUpsertFromLink(trimmed);
      setFolderLinkInput('');
    } finally {
      setSubmittingLink(false);
    }
  }

  const filters: Array<{ id: StatusFilter; label: string }> = [
    { id: 'all', label: t.filterAll },
    { id: 'pending_review', label: t.filterPending },
    { id: 'missing_folder', label: t.filterMissing },
    { id: 'has_missing_comment', label: t.filterNoComment },
    { id: 'ignored', label: t.filterIgnored },
  ];

  return (
    <div className="space-y-4">
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
        {/* Search & status filters */}
        <div className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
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

        {/* Add / update full folder name directly from path link */}
        <form
          onSubmit={handleLinkSubmit}
          className="flex flex-col gap-2 bg-slate-50/70 dark:bg-slate-950/50 px-4 py-3 sm:flex-row sm:items-center"
        >
          <label
            htmlFor="folder-link-upsert-input"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 shrink-0"
          >
            <Link2 className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
            {t.linkInputLabel}
          </label>
          <input
            id="folder-link-upsert-input"
            type="text"
            value={folderLinkInput}
            onChange={(e) => setFolderLinkInput(e.target.value)}
            placeholder={t.linkInputPlaceholder}
            className="flex-1 min-w-0 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
          />
          <button
            type="submit"
            disabled={submittingLink || !folderLinkInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Check className="h-3.5 w-3.5" />
            {submittingLink ? t.linkSubmitting : t.linkSubmit}
          </button>
        </form>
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
                  <th className="sticky left-0 z-10 min-w-[360px] max-w-[520px] border-r border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 px-4 py-2.5 font-semibold">
                    {t.colFolder}
                  </th>
                  <th className="min-w-[155px] border-r border-slate-200 dark:border-slate-800 px-3 py-2.5 font-semibold whitespace-nowrap">
                    {t.colStatus}
                  </th>
                  {columns.map((col) => (
                    <th
                      key={col.label}
                      className={`min-w-[106px] border-r border-slate-200 dark:border-slate-800 px-2.5 py-2.5 text-center font-mono font-semibold whitespace-nowrap ${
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
                  const cellBySlot = new Map(row.cells.map((c) => [c.slotLabel, c]));
                  const rowBgClass = isMissing
                    ? 'bg-red-50/90 dark:bg-red-950/35'
                    : isPending
                      ? 'bg-blue-50/80 dark:bg-blue-950/30'
                      : 'bg-white dark:bg-slate-900';

                  return (
                    <tr
                      key={row.id}
                      className={`${rowBgClass} transition-colors hover:bg-slate-300/60 dark:hover:bg-white/20`}
                    >
                      <td
                        className={`sticky left-0 z-10 min-w-[360px] max-w-[520px] border-r border-slate-200 dark:border-slate-800 px-4 py-2.5 ${rowBgClass}`}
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
                        const isLong = cell.fullPath.length >= 260;
                        const missingComment = !cell.fullPath.trim();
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
                              className="flex h-full min-h-[44px] w-full flex-col items-center justify-center gap-0.5 px-2 py-1.5 font-mono tabular-nums text-slate-950 dark:text-slate-50 hover:bg-black/10 dark:hover:bg-white/20 transition-colors"
                              title={cell.fullPath || t.missingPathTitle}
                            >
                              <span className="font-semibold leading-none">{cell.date}</span>
                              <span className="flex items-center gap-1 text-[10px] leading-none text-slate-800 dark:text-slate-200">
                                {cell.isLatest && <span>{t.latestShort}</span>}
                                {cell.isUpRev && (
                                  <ShieldCheck className="h-3 w-3 text-blue-800 dark:text-blue-300" />
                                )}
                                {missingComment && (
                                  <AlertTriangle className="h-3 w-3 text-red-700 dark:text-red-300" />
                                )}
                                {isLong && <span>260+</span>}
                              </span>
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
