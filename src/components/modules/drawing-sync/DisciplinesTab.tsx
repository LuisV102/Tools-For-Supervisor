import { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import type { DisciplineConfig } from '../../../types/drawingSync';
import type { LanguageCode } from '../../../types/preferences';

interface DisciplinesTabProps {
  language: LanguageCode;
  disciplines: DisciplineConfig[];
  onOpenAddModal: () => void;
  onUpdate: (code: string, payload: Partial<DisciplineConfig>) => Promise<void>;
  onDelete: (code: string) => Promise<void>;
}

const COPY = {
  vi: {
    heading: 'Cấu hình bộ môn',
    subtitle: 'Quản lý đường dẫn nguồn, thư mục Export đích, đuôi tệp và từ khóa phát hành cho từng bộ môn.',
    addBtnTitle: 'Thêm bộ môn mới',
    sheetLabel: 'Sheet',
    rulesUnit: 'quy tắc',
    active: 'Đang kích hoạt',
    paused: 'Tạm ngưng',
    pauseBtn: 'Tạm ngưng',
    resumeBtn: 'Kích hoạt lại',
    saveBtn: 'Lưu thay đổi',
    confirmDelete: 'Xác nhận xóa',
    cancel: 'Hủy',
    deleteBtn: 'Xóa',
    deleteTitle: 'Xóa bộ môn',
    sourceLabel: 'Đường dẫn nguồn (mỗi dòng 1 thư mục)',
    exportLabel: 'Thư mục Export đích',
    extLabel: 'Đuôi tệp',
    kwLabel: 'Từ khóa thư mục phát hành',
  },
  en: {
    heading: 'Discipline Configuration',
    subtitle: 'Manage source paths, export targets, file extensions, and issue folder keywords per discipline.',
    addBtnTitle: 'Add new discipline',
    sheetLabel: 'Sheet',
    rulesUnit: 'rules',
    active: 'Active',
    paused: 'Paused',
    pauseBtn: 'Pause',
    resumeBtn: 'Activate',
    saveBtn: 'Save changes',
    confirmDelete: 'Confirm delete',
    cancel: 'Cancel',
    deleteBtn: 'Delete',
    deleteTitle: 'Delete discipline',
    sourceLabel: 'Source paths (one folder per line)',
    exportLabel: 'Export destination folder',
    extLabel: 'File extensions',
    kwLabel: 'Issue folder keywords',
  },
} as const;

export default function DisciplinesTab({
  language,
  disciplines,
  onOpenAddModal,
  onUpdate,
  onDelete,
}: DisciplinesTabProps) {
  const t = COPY[language];
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Partial<DisciplineConfig>>>({});
  const [busy, setBusy] = useState(false);

  function updateDraft(discCode: string, patch: Partial<DisciplineConfig>) {
    setDrafts((prev) => ({
      ...prev,
      [discCode]: { ...prev[discCode], ...patch },
    }));
  }

  async function handleSaveExisting(disc: DisciplineConfig) {
    const patch = drafts[disc.code];
    if (!patch) return;
    setBusy(true);
    try {
      await onUpdate(disc.code, patch);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[disc.code];
        return next;
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 py-4">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
            {t.heading}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onOpenAddModal}
          title={t.addBtnTitle}
          aria-label={t.addBtnTitle}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-700 text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>

      <div className="divide-y divide-slate-200 dark:divide-slate-800">
        {disciplines.map((disc) => {
          const draft = drafts[disc.code] || {};
          const sourceVal = (draft.sourcePaths ?? disc.sourcePaths).join('\n');
          const exportVal = draft.exportPath ?? disc.exportPath;
          const extVal = (draft.extensions ?? disc.extensions).join(', ');
          const kwVal = (draft.issueFolderKeywords ?? disc.issueFolderKeywords).join(', ');
          const hasChanges = Boolean(drafts[disc.code]);

          return (
            <div key={disc.code} className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                    {disc.label}
                  </h3>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {t.sheetLabel}: {disc.sheetName} · {disc.rules.length} {t.rulesUnit} ·{' '}
                    {disc.active ? t.active : t.paused}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdate(disc.code, { active: !disc.active })}
                    className="rounded-md border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-300/60 dark:hover:bg-white/20"
                  >
                    {disc.active ? t.pauseBtn : t.resumeBtn}
                  </button>
                  {hasChanges && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSaveExisting(disc)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {t.saveBtn}
                    </button>
                  )}
                  {confirmDelete === disc.code ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          await onDelete(disc.code);
                          setConfirmDelete(null);
                        }}
                        className="rounded-md bg-red-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-800"
                      >
                        {t.confirmDelete}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(null)}
                        className="rounded-md border border-slate-300 dark:border-slate-600 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-white/20"
                      >
                        {t.cancel}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={disciplines.length <= 1}
                      onClick={() => setConfirmDelete(disc.code)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/20 disabled:opacity-40"
                      title={t.deleteTitle}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t.deleteBtn}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <label className="block text-xs text-slate-500 dark:text-slate-400">
                    {t.sourceLabel}
                  </label>
                  <textarea
                    rows={2}
                    value={sourceVal}
                    onChange={(e) =>
                      updateDraft(disc.code, {
                        sourcePaths: e.target.value
                          .split('\n')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                  />
                </div>
                <div className="space-y-2">
                  <div className="space-y-1">
                    <label className="block text-xs text-slate-500 dark:text-slate-400">
                      {t.exportLabel}
                    </label>
                    <input
                      type="text"
                      value={exportVal}
                      onChange={(e) => updateDraft(disc.code, { exportPath: e.target.value })}
                      className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                        {t.extLabel}
                      </label>
                      <input
                        type="text"
                        value={extVal}
                        onChange={(e) =>
                          updateDraft(disc.code, {
                            extensions: e.target.value
                              .split(',')
                              .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
                              .filter(Boolean),
                          })
                        }
                        placeholder="pdf, dwg"
                        className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                        {t.kwLabel}
                      </label>
                      <input
                        type="text"
                        value={kwVal}
                        onChange={(e) =>
                          updateDraft(disc.code, {
                            issueFolderKeywords: e.target.value
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="IFC"
                        className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
