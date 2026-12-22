import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus, X } from 'lucide-react';
import type { LanguageCode } from '../../../types/preferences';

export interface CreateDisciplinePayload {
  code: string;
  label: string;
  sourcePaths: string[];
  exportPath: string;
  extensions: string[];
  issueFolderKeywords: string[];
  drawingCodePrefix: string;
}

interface AddDisciplineModalProps {
  open: boolean;
  language: LanguageCode;
  existingCodes: string[];
  onClose: () => void;
  onCreate: (payload: CreateDisciplinePayload) => Promise<void>;
}

const CODE_REGEX = /^[A-Z0-9]{2,12}$/;

const COPY = {
  vi: {
    title: 'Thêm bộ môn mới',
    subtitle:
      'Mở rộng linh hoạt ngoài ELE và INS (ví dụ: MEC, CIV, TEL, PIP) mà không cần sửa mã VBA hay Excel.',
    closeAria: 'Đóng hộp thoại',
    codeLabel: 'Mã bộ môn',
    codePlaceholder: 'Ví dụ: MEC',
    labelLabel: 'Tên hiển thị',
    labelPlaceholder: 'Mechanical (MEC)',
    prefixLabel: 'Tiền tố mã bản vẽ',
    prefixPlaceholder: 'F4-PTSC-MEC-DWG',
    sourceLabel: 'Đường dẫn nguồn (mỗi dòng 1 ổ/thư mục)',
    sourcePlaceholder: 'U:\\06. MEC',
    exportLabel: 'Thư mục Export đích',
    exportPlaceholder: 'D:\\Tambui\\7_Project\\Formosa\\Export_MEC',
    extLabel: 'Đuôi tệp',
    extPlaceholder: 'pdf, dwg',
    issueLabel: 'Từ khóa thư mục phát hành',
    issuePlaceholder: 'IFC',
    cancel: 'Hủy',
    submit: 'Thêm bộ môn',
    saving: 'Đang thêm...',
    errCodeInvalid: 'Mã bộ môn chỉ gồm 2–12 ký tự chữ in hoa hoặc số (ví dụ: MEC, PIP01).',
    errCodeExists: 'Mã bộ môn này đã tồn tại.',
  },
  en: {
    title: 'Add New Discipline',
    subtitle:
      'Extend beyond ELE and INS (e.g., MEC, CIV, TEL, PIP) without modifying VBA or Excel templates.',
    closeAria: 'Close dialog',
    codeLabel: 'Discipline code',
    codePlaceholder: 'e.g. MEC',
    labelLabel: 'Display name',
    labelPlaceholder: 'Mechanical (MEC)',
    prefixLabel: 'Drawing code prefix',
    prefixPlaceholder: 'F4-PTSC-MEC-DWG',
    sourceLabel: 'Source paths (one folder/drive per line)',
    sourcePlaceholder: 'U:\\06. MEC',
    exportLabel: 'Export destination folder',
    exportPlaceholder: 'D:\\Tambui\\7_Project\\Formosa\\Export_MEC',
    extLabel: 'File extensions',
    extPlaceholder: 'pdf, dwg',
    issueLabel: 'Issue folder keywords',
    issuePlaceholder: 'IFC',
    cancel: 'Cancel',
    submit: 'Add discipline',
    saving: 'Adding...',
    errCodeInvalid: 'Code must be 2–12 uppercase letters or digits (e.g., MEC, PIP01).',
    errCodeExists: 'This discipline code already exists.',
  },
} as const;

export default function AddDisciplineModal({
  open,
  language,
  existingCodes,
  onClose,
  onCreate,
}: AddDisciplineModalProps) {
  const t = COPY[language];
  const [code, setCode] = useState('');
  const [label, setLabel] = useState('');
  const [sourcePath, setSourcePath] = useState('');
  const [exportPath, setExportPath] = useState('');
  const [extensions, setExtensions] = useState('pdf');
  const [issueKeywords, setIssueKeywords] = useState('IFC');
  const [prefix, setPrefix] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const normalizedCode = code.trim().toUpperCase();
    if (!CODE_REGEX.test(normalizedCode)) {
      setError(t.errCodeInvalid);
      return;
    }
    if (existingCodes.some((c) => c.toUpperCase() === normalizedCode)) {
      setError(t.errCodeExists);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onCreate({
        code: normalizedCode,
        label: label.trim() || normalizedCode,
        sourcePaths: sourcePath
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        exportPath: exportPath.trim(),
        extensions: extensions
          .split(',')
          .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
          .filter(Boolean),
        issueFolderKeywords: issueKeywords
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        drawingCodePrefix: prefix.trim(),
      });
      setCode('');
      setLabel('');
      setSourcePath('');
      setExportPath('');
      setExtensions('pdf');
      setIssueKeywords('IFC');
      setPrefix('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errCodeInvalid);
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-discipline-modal-title"
    >
      {/* ~40% dimmed and blurred backdrop */}
      <div
        className="absolute inset-0 bg-slate-950/40 backdrop-blur-sm dark:bg-slate-950/60"
        onClick={() => {
          if (!busy) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
          <div className="space-y-1">
            <h2
              id="add-discipline-modal-title"
              className="text-sm font-semibold text-slate-950 dark:text-slate-100"
            >
              {t.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.subtitle}</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={t.closeAria}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-300/60 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-white/20 dark:hover:text-white disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div
              role="alert"
              className="border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-800 dark:text-red-200"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.codeLabel} *
              </label>
              <input
                type="text"
                autoFocus
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  if (error) setError(null);
                }}
                placeholder={t.codePlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.labelLabel}
              </label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={t.labelPlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.prefixLabel}
              </label>
              <input
                type="text"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                placeholder={t.prefixPlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.sourceLabel}
              </label>
              <textarea
                rows={2}
                value={sourcePath}
                onChange={(e) => setSourcePath(e.target.value)}
                placeholder={t.sourcePlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.exportLabel}
              </label>
              <input
                type="text"
                value={exportPath}
                onChange={(e) => setExportPath(e.target.value)}
                placeholder={t.exportPlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.extLabel}
              </label>
              <input
                type="text"
                value={extensions}
                onChange={(e) => setExtensions(e.target.value)}
                placeholder={t.extPlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.issueLabel}
              </label>
              <input
                type="text"
                value={issueKeywords}
                onChange={(e) => setIssueKeywords(e.target.value)}
                placeholder={t.issuePlaceholder}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="rounded-md border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-300/60 dark:hover:bg-white/20 disabled:opacity-50"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              disabled={busy || !code.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              {busy ? t.saving : t.submit}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
