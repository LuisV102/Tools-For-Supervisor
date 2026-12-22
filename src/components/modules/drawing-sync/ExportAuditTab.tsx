import { useState } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, Play } from 'lucide-react';
import type {
  ExportConflictMode,
  ExportReport,
  ScanSummary,
} from '../../../types/drawingSync';
import type { LanguageCode } from '../../../types/preferences';

interface ExportAuditTabProps {
  language: LanguageCode;
  lastScans: ScanSummary[];
  exportHistory: ExportReport[];
  onRunExport: (mode: ExportConflictMode, dryRun: boolean) => Promise<void>;
  onDownloadExcel: () => Promise<void>;
}

const COPY = {
  vi: {
    heading: 'Xuất gói bản vẽ mới nhất chống ghi đè',
    subtitle:
      'Phát hiện trước tệp trùng tên và ô có ngày nhưng mất Comment đường dẫn trước khi copy sang thư mục Export hoặc đồng bộ lên Google Drive.',
    excelBtn: 'Xuất Excel (.xlsx)',
    runDry: 'Kiểm tra xung đột',
    runReal: 'Lập lệnh xuất gói',
    dryRunLabel: 'Chạy thử (chỉ lập báo cáo xung đột, không ghi đè tệp thật)',
    reportTitle: 'Báo cáo xuất mới nhất',
    modeDry: 'Chạy thử',
    modeReal: 'Thực thi',
    colDiscipline: 'Bộ môn',
    colUnique: 'Tệp duy nhất',
    colCopied: 'Đã xử lý',
    colRenamed: 'Đổi tên tránh trùng',
    colSkipped: 'Bỏ qua trùng',
    colMissingComment: 'Mất comment',
    conflictTitle: (n: number) => `Cảnh báo trùng tên tệp đích (${n})`,
    conflictWord: 'trùng',
    conflictWith: 'với',
    missingTitle: (n: number) => `Ô có ngày nhưng mất Comment đường dẫn (${n})`,
    scanHistoryTitle: 'Lịch sử quét chỉ mục gần nhất',
    syncHint: 'Đồng bộ CLI Python qua JSON snapshot',
    colFolders: 'Thư mục',
    colIfcFiles: 'Tệp IFC',
    colUpdatedCells: 'Ô cập nhật',
    colPending: 'Chờ duyệt',
    colMissingFolders: 'Thiếu folder',
    colLongPaths: 'Đường dẫn 260+',
    colElapsed: 'Thời gian',
    modes: [
      {
        id: 'safe_rename' as ExportConflictMode,
        label: 'Đổi tên an toàn',
        desc: 'Tự gắn mã bản vẽ vào tên tệp trùng để không bị ghi đè.',
      },
      {
        id: 'report_only' as ExportConflictMode,
        label: 'Chỉ báo cáo',
        desc: 'Bỏ qua tệp bị trùng và ghi đầy đủ vào nhật ký kiểm tra.',
      },
      {
        id: 'overwrite' as ExportConflictMode,
        label: 'Ghi đè',
        desc: 'Giữ nguyên hành vi ghi đè của VBA cũ.',
      },
    ],
  },
  en: {
    heading: 'Collision-Safe Latest Drawing Export',
    subtitle:
      'Detect duplicate filenames and cells missing source path comments before copying to the Export folder or syncing to Google Drive.',
    excelBtn: 'Export Excel (.xlsx)',
    runDry: 'Check conflicts',
    runReal: 'Run export plan',
    dryRunLabel: 'Dry run (generate conflict report only without overwriting files)',
    reportTitle: 'Latest Export Report',
    modeDry: 'Dry run',
    modeReal: 'Execute',
    colDiscipline: 'Discipline',
    colUnique: 'Unique files',
    colCopied: 'Processed',
    colRenamed: 'Safe-renamed',
    colSkipped: 'Skipped',
    colMissingComment: 'No comment',
    conflictTitle: (n: number) => `Target filename conflicts (${n})`,
    conflictWord: 'collides on',
    conflictWith: 'with',
    missingTitle: (n: number) => `Dated cells missing path comments (${n})`,
    scanHistoryTitle: 'Recent Index Scan History',
    syncHint: 'Sync Python CLI via JSON snapshot',
    colFolders: 'Folders',
    colIfcFiles: 'IFC files',
    colUpdatedCells: 'Updated cells',
    colPending: 'Pending',
    colMissingFolders: 'Missing',
    colLongPaths: 'Paths 260+',
    colElapsed: 'Elapsed',
    modes: [
      {
        id: 'safe_rename' as ExportConflictMode,
        label: 'Safe rename',
        desc: 'Append the drawing code to colliding filenames to avoid overwrites.',
      },
      {
        id: 'report_only' as ExportConflictMode,
        label: 'Report only',
        desc: 'Skip duplicate filenames and record them in the audit log.',
      },
      {
        id: 'overwrite' as ExportConflictMode,
        label: 'Overwrite',
        desc: 'Keep the legacy VBA overwrite behavior.',
      },
    ],
  },
} as const;

export default function ExportAuditTab({
  language,
  lastScans,
  exportHistory,
  onRunExport,
  onDownloadExcel,
}: ExportAuditTabProps) {
  const t = COPY[language];
  const [mode, setMode] = useState<ExportConflictMode>('safe_rename');
  const [dryRun, setDryRun] = useState(true);
  const [busy, setBusy] = useState(false);

  const latestReport = exportHistory[0] || null;

  async function handleRun() {
    setBusy(true);
    try {
      await onRunExport(mode, dryRun);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {t.heading}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onDownloadExcel}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-300/60 dark:hover:bg-white/20 whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {t.excelBtn}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleRun}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="h-3.5 w-3.5" />
              {dryRun ? t.runDry : t.runReal}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-slate-200 dark:border-slate-800 pt-4 md:grid-cols-3">
          {t.modes.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`border p-3 text-left transition-colors ${
                mode === m.id
                  ? 'border-blue-700 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-300/60 dark:hover:bg-white/20'
              }`}
            >
              <div className="text-xs font-semibold text-slate-950 dark:text-slate-100">
                {m.label}
              </div>
              <div className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">{m.desc}</div>
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={dryRun}
            onChange={(e) => setDryRun(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
          />
          <span>{t.dryRunLabel}</span>
        </label>
      </section>

      {latestReport && (
        <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {t.reportTitle}
            </h3>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {latestReport.mode} · {latestReport.dryRun ? t.modeDry : t.modeReal}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-2.5 font-medium">{t.colDiscipline}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t.colUnique}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t.colCopied}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t.colRenamed}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t.colSkipped}</th>
                  <th className="px-4 py-2.5 text-right font-medium">{t.colMissingComment}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
                {Object.entries(latestReport.perDiscipline).map(([code, st]) => (
                  <tr key={code} className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                    <td className="px-5 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                      {code}
                    </td>
                    <td className="px-4 py-2.5 text-right">{st.uniqueFiles}</td>
                    <td className="px-4 py-2.5 text-right">{st.copied}</td>
                    <td className="px-4 py-2.5 text-right text-amber-700 dark:text-amber-400">
                      {st.renamedConflicts}
                    </td>
                    <td className="px-4 py-2.5 text-right text-slate-600 dark:text-slate-400">
                      {st.skippedConflicts}
                    </td>
                    <td className="px-4 py-2.5 text-right text-red-700 dark:text-red-400">
                      {st.missingComment}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {(latestReport.conflicts.length > 0 || latestReport.missingComments.length > 0) && (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border-t border-slate-200 dark:border-slate-800">
              {latestReport.conflicts.length > 0 && (
                <div className="p-4 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {t.conflictTitle(latestReport.conflicts.length)}
                  </div>
                  <div className="space-y-1 text-xs font-mono text-slate-700 dark:text-slate-300">
                    {latestReport.conflicts.map((c, idx) => (
                      <div
                        key={`${c.drawingCode}_${idx}`}
                        className="border-b border-slate-100 dark:border-slate-800/80 py-1.5 break-all"
                      >
                        {c.discipline} · {c.drawingCode} {t.conflictWord}{' '}
                        <strong>{c.fileName}</strong> {t.conflictWith} {c.collidesWithDrawing} →{' '}
                        <span className="text-blue-700 dark:text-blue-400">
                          {c.resolvedFileName}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {latestReport.missingComments.length > 0 && (
                <div className="p-4 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {t.missingTitle(latestReport.missingComments.length)}
                  </div>
                  <div className="space-y-1 text-xs font-mono text-slate-700 dark:text-slate-300">
                    {latestReport.missingComments.map((m, idx) => (
                      <div
                        key={`${m.drawingCode}_${idx}`}
                        className="border-b border-slate-100 dark:border-slate-800/80 py-1.5 break-words"
                      >
                        {m.discipline} · {m.drawingCode} · {m.slotLabel} · {m.folderName}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
            {t.scanHistoryTitle}
          </h3>
          <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
            <Download className="h-3.5 w-3.5" />
            {t.syncHint}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                <th className="px-5 py-2.5 font-medium">{t.colDiscipline}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t.colFolders}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t.colIfcFiles}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t.colUpdatedCells}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t.colPending}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t.colMissingFolders}</th>
                <th className="px-4 py-2.5 text-right font-medium">{t.colLongPaths}</th>
                <th className="px-5 py-2.5 text-right font-medium">{t.colElapsed}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono tabular-nums">
              {lastScans.map((s) => (
                <tr key={s.discipline} className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                  <td className="px-5 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                    {s.discipline}
                  </td>
                  <td className="px-4 py-2.5 text-right">{s.totalFolders}</td>
                  <td className="px-4 py-2.5 text-right">{s.totalFiles}</td>
                  <td className="px-4 py-2.5 text-right text-emerald-700 dark:text-emerald-400">
                    {s.updatedCells}
                  </td>
                  <td className="px-4 py-2.5 text-right text-blue-700 dark:text-blue-400">
                    {s.newPendingRows}
                  </td>
                  <td className="px-4 py-2.5 text-right text-red-700 dark:text-red-400">
                    {s.missingFolders}
                  </td>
                  <td className="px-4 py-2.5 text-right text-amber-700 dark:text-amber-400">
                    {s.longPathsHandled}
                  </td>
                  <td className="px-5 py-2.5 text-right text-slate-500 dark:text-slate-400">
                    {s.elapsedMs}ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
