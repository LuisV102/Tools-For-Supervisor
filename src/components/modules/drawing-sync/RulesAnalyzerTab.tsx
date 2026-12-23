import { useState } from 'react';
import { Check, Edit3, Plus, ScanSearch, SlidersHorizontal, Trash2, X } from 'lucide-react';
import type {
  DisciplineConfig,
  PatternSuggestion,
  RuleGroup,
  RulePattern,
} from '../../../types/drawingSync';
import { getRuleGroupLabel } from '../../../types/drawingSync';
import type { LanguageCode } from '../../../types/preferences';

type RulesMode = 'auto' | 'manual';

interface RulesAnalyzerTabProps {
  language: LanguageCode;
  discipline: DisciplineConfig;
  suggestions: PatternSuggestion[];
  onAddRule: (rule: {
    group: RuleGroup;
    value: string;
    isRegex: boolean;
    note?: string;
  }) => Promise<void>;
  onUpdateRule: (ruleId: string, patch: Partial<RulePattern>) => Promise<void>;
  onToggleRule: (rule: RulePattern) => Promise<void>;
  onDeleteRule: (ruleId: string) => Promise<void>;
  onAnalyze: (samplePaths?: string[]) => Promise<void>;
  onReviewSuggestions: (acceptedIds: string[], rejectedIds: string[]) => Promise<void>;
}

const RULE_GROUPS: RuleGroup[] = ['must_have', 'include', 'exclude', 'uprev'];

const COPY = {
  vi: {
    modeAuto: 'Tự động phân tích (Máy)',
    modeManual: 'Tùy chỉnh thủ công (Người dùng)',
    autoTitle: 'Phân tích & Gợi ý quy tắc tên tự động',
    autoDesc:
      'Máy tự phát hiện mẫu đặt tên lặp lại từ đường dẫn hoặc dữ liệu bảng hiện có để bạn duyệt trước khi lưu vào bộ luật.',
    sampleLabel: 'Dán nhanh các đường dẫn mẫu (để trống nếu muốn phân tích từ bảng hiện có)',
    samplePlaceholder:
      'Ví dụ:\nU:\\02. ELE\\94. F4-PTSC-ELE-DWG-50002\\IFC\\04. Rev.04\\RLMK_01\\file.pdf\nU:\\02. ELE\\94. F4-PTSC-ELE-DWG-50002\\IFC\\Comment Sheet.pdf',
    pendingCount: (n: number) => `${n} gợi ý đang chờ duyệt`,
    analyzing: 'Đang phân tích...',
    runAnalyze: 'Chạy phân tích',
    freqSuffix: 'lần',
    approveOne: 'Lưu vào bộ luật',
    rejectOne: 'Bỏ qua',
    emptyAutoTitle: 'Không còn gợi ý quy tắc nào chờ duyệt',
    emptyAutoDesc: 'Bấm "Chạy phân tích" sau khi dán đường dẫn hoặc quét thư mục thiết kế mới.',
    selectedCount: (n: number) => `Đã chọn ${n} gợi ý`,
    rejectSelected: 'Bỏ qua đã chọn',
    approveSelected: 'Áp dụng vào bộ luật',
    manualTitle: 'Bộ luật đặt tên đang áp dụng',
    manualDesc:
      'Tùy chỉnh trực tiếp 4 nhóm luật (thêm, sửa, bật/tắt hoặc xóa) thay thế các cột rời rạc trên Config_Files_Updating_V2.',
    valuePlaceholder: 'Ví dụ: RLMK_0* hoặc Transmittal',
    regexLabel: 'Biểu thức Regex',
    notePlaceholder: 'Ghi chú ngắn (tùy chọn)',
    addRuleBtn: 'Thêm luật',
    rulesUnit: 'quy tắc',
    approvedTag: 'đã duyệt',
    emptyGroup: 'Chưa có quy tắc nào trong nhóm này.',
    editTitle: 'Sửa quy tắc',
    saveTitle: 'Lưu thay đổi',
    cancelTitle: 'Hủy',
    deleteTitle: 'Xóa quy tắc',
    habitTitle: 'Thói quen đặt tên đã nhận diện',
    habitModeFolder: 'Thư mục con đánh số (RLMK/RLMU 1..3)',
    habitModeFlat: 'Thư mục chung phẳng (xếp theo modified)',
    habitModeMixed: 'Hỗn hợp (thư mục số & phẳng)',
    habitModeUnknown: 'Chưa đủ dữ liệu',
    habitPrefixes: 'Tiền tố:',
    habitDates: 'Ngày sau RLMU (đã lọc bỏ):',
    habitUpRev: 'Up-Rev đè tem RLMU3 *:',
    habitMixed: 'Rev trộn tên:',
    habitOver3: 'Rev >3 file (đã gộp 3 mới nhất):',
    habitNone: 'Không phát hiện',
  },
  en: {
    modeAuto: 'Auto Analyze (Machine)',
    modeManual: 'Custom Rules (Manual)',
    autoTitle: 'Automatic Naming Pattern Analysis',
    autoDesc:
      'Let the analyzer detect recurring folder/file naming patterns from sample paths or existing rows for you to review and approve.',
    sampleLabel: 'Paste sample paths (leave empty to analyze from current table rows)',
    samplePlaceholder:
      'Example:\nU:\\02. ELE\\94. F4-PTSC-ELE-DWG-50002\\IFC\\04. Rev.04\\RLMK_01\\file.pdf\nU:\\02. ELE\\94. F4-PTSC-ELE-DWG-50002\\IFC\\Comment Sheet.pdf',
    pendingCount: (n: number) => `${n} suggestions pending review`,
    analyzing: 'Analyzing...',
    runAnalyze: 'Run analysis',
    freqSuffix: 'hits',
    approveOne: 'Save to rules',
    rejectOne: 'Dismiss',
    emptyAutoTitle: 'No rule suggestions pending review',
    emptyAutoDesc: 'Click "Run analysis" after pasting sample paths or scanning new folders.',
    selectedCount: (n: number) => `${n} selected`,
    rejectSelected: 'Dismiss selected',
    approveSelected: 'Apply to rules',
    manualTitle: 'Active Naming Rules',
    manualDesc:
      'Directly customize all 4 rule groups (add, edit, toggle, or delete) replacing scattered columns in Config_Files_Updating_V2.',
    valuePlaceholder: 'e.g. RLMK_0* or Transmittal',
    regexLabel: 'Regex pattern',
    notePlaceholder: 'Short note (optional)',
    addRuleBtn: 'Add rule',
    rulesUnit: 'rules',
    approvedTag: 'approved',
    emptyGroup: 'No rules in this group yet.',
    editTitle: 'Edit rule',
    saveTitle: 'Save changes',
    cancelTitle: 'Cancel',
    deleteTitle: 'Delete rule',
    habitTitle: 'Detected Naming Habit Profile',
    habitModeFolder: 'Numbered subfolders (RLMK/RLMU 1..3)',
    habitModeFlat: 'Flat shared folder (ranked by modified)',
    habitModeMixed: 'Mixed (numbered & flat folders)',
    habitModeUnknown: 'Not enough data',
    habitPrefixes: 'Prefixes:',
    habitDates: 'Date tokens after RLMU (ignored):',
    habitUpRev: 'Up-Rev stamped on RLMU3 *:',
    habitMixed: 'Mixed unnumbered Revs:',
    habitOver3: 'Revs >3 files (kept newest 3):',
    habitNone: 'None',
  },
} as const;

export default function RulesAnalyzerTab({
  language,
  discipline,
  suggestions,
  onAddRule,
  onUpdateRule,
  onToggleRule,
  onDeleteRule,
  onAnalyze,
  onReviewSuggestions,
}: RulesAnalyzerTabProps) {
  const t = COPY[language];
  const [mode, setMode] = useState<RulesMode>('auto');
  const [newGroup, setNewGroup] = useState<RuleGroup>('include');
  const [newValue, setNewValue] = useState('');
  const [newIsRegex, setNewIsRegex] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [sampleInput, setSampleInput] = useState('');
  const [selectedSugIds, setSelectedSugIds] = useState<string[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [editGroup, setEditGroup] = useState<RuleGroup>('include');
  const [editValue, setEditValue] = useState('');
  const [editIsRegex, setEditIsRegex] = useState(false);
  const [editNote, setEditNote] = useState('');

  const pendingSuggestions = suggestions.filter(
    (s) => s.discipline === discipline.code && s.status === 'pending',
  );

  function toggleSuggestion(id: string) {
    setSelectedSugIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function startEditRule(rule: RulePattern) {
    setEditingRuleId(rule.id);
    setEditGroup(rule.group);
    setEditValue(rule.value);
    setEditIsRegex(rule.isRegex);
    setEditNote(rule.note || '');
  }

  async function saveEditRule(ruleId: string) {
    if (!editValue.trim()) return;
    setSaving(true);
    try {
      await onUpdateRule(ruleId, {
        group: editGroup,
        value: editValue.trim(),
        isRegex: editIsRegex,
        note: editNote.trim(),
      });
      setEditingRuleId(null);
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmitRule(e: React.FormEvent) {
    e.preventDefault();
    if (!newValue.trim()) return;
    setSaving(true);
    try {
      await onAddRule({
        group: newGroup,
        value: newValue.trim(),
        isRegex: newIsRegex,
        note: newNote.trim(),
      });
      setNewValue('');
      setNewNote('');
      setNewIsRegex(false);
    } finally {
      setSaving(false);
    }
  }

  async function handleRunAnalysis() {
    setAnalyzing(true);
    try {
      const lines = sampleInput
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      await onAnalyze(lines.length > 0 ? lines : undefined);
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleApproveSelected() {
    if (selectedSugIds.length === 0) return;
    setSaving(true);
    try {
      await onReviewSuggestions(selectedSugIds, []);
      setSelectedSugIds([]);
    } finally {
      setSaving(false);
    }
  }

  async function handleRejectSelected() {
    if (selectedSugIds.length === 0) return;
    setSaving(true);
    try {
      await onReviewSuggestions([], selectedSugIds);
      setSelectedSugIds([]);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* 2-option segmented mode switch */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
        <button
          type="button"
          onClick={() => setMode('auto')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            mode === 'auto'
              ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
              : 'text-slate-600 hover:bg-slate-200/90 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/20 dark:hover:text-white'
          }`}
        >
          <ScanSearch className="h-3.5 w-3.5" />
          {t.modeAuto}
          {pendingSuggestions.length > 0 && (
            <span className="font-mono tabular-nums">({pendingSuggestions.length})</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setMode('manual')}
          className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
            mode === 'manual'
              ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
              : 'text-slate-600 hover:bg-slate-200/90 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-white/20 dark:hover:text-white'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          {t.modeManual}
          <span className="font-mono tabular-nums">({discipline.rules.length})</span>
        </button>
      </div>

      {/* Option 1: Auto Analyze (Machine) */}
      {mode === 'auto' && (
        <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col">
          <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-4 space-y-1">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {t.autoTitle} · {discipline.code}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.autoDesc}</p>
          </div>

          {discipline.namingProfile && (
            <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-5 py-3 text-xs space-y-1.5">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                {t.habitTitle}:{' '}
                <span className="font-medium text-blue-700 dark:text-blue-400">
                  {discipline.namingProfile.dominantMode === 'folder_numbered'
                    ? t.habitModeFolder
                    : discipline.namingProfile.dominantMode === 'flat_folder'
                      ? t.habitModeFlat
                      : discipline.namingProfile.dominantMode === 'mixed'
                        ? t.habitModeMixed
                        : t.habitModeUnknown}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400">
                <span>
                  {t.habitPrefixes}{' '}
                  <span className="font-mono text-slate-900 dark:text-slate-200">
                    {discipline.namingProfile.prefixesDetected.length > 0
                      ? discipline.namingProfile.prefixesDetected.join(', ')
                      : t.habitNone}
                  </span>
                </span>
                <span>
                  {t.habitDates}{' '}
                  <span className="font-mono text-slate-900 dark:text-slate-200">
                    {discipline.namingProfile.datePatternsDetected.length > 0
                      ? discipline.namingProfile.datePatternsDetected.join(', ')
                      : t.habitNone}
                  </span>
                </span>
                <span>
                  {t.habitUpRev}{' '}
                  <span className="font-mono tabular-nums text-violet-800 dark:text-violet-300">
                    {discipline.namingProfile.upRevStampedCount}
                  </span>
                </span>
                {discipline.namingProfile.mixedUnnumberedRevs > 0 && (
                  <span>
                    {t.habitMixed}{' '}
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-200">
                      {discipline.namingProfile.mixedUnnumberedRevs}
                    </span>
                  </span>
                )}
                {discipline.namingProfile.overThreeRevs > 0 && (
                  <span>
                    {t.habitOver3}{' '}
                    <span className="font-mono tabular-nums text-amber-700 dark:text-amber-300">
                      {discipline.namingProfile.overThreeRevs}
                    </span>
                  </span>
                )}
              </div>
            </div>
          )}

          <div className="space-y-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <label
              htmlFor="sample-paths-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {t.sampleLabel}
            </label>
            <textarea
              id="sample-paths-input"
              rows={4}
              value={sampleInput}
              onChange={(e) => setSampleInput(e.target.value)}
              placeholder={t.samplePlaceholder}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {t.pendingCount(pendingSuggestions.length)}
              </span>
              <button
                type="button"
                disabled={analyzing}
                onClick={handleRunAnalysis}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50"
              >
                <ScanSearch className="h-3.5 w-3.5" />
                {analyzing ? t.analyzing : t.runAnalyze}
              </button>
            </div>
          </div>

          <div className="flex-1 divide-y divide-slate-200 dark:divide-slate-800">
            {pendingSuggestions.length > 0 ? (
              pendingSuggestions.map((sug) => {
                const checked = selectedSugIds.includes(sug.id);
                return (
                  <div
                    key={sug.id}
                    className="p-4 hover:bg-slate-300/60 dark:hover:bg-white/20 transition-colors"
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSuggestion(sug.id)}
                        className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 cursor-pointer shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-slate-950 dark:text-slate-100">
                            {sug.pattern}
                          </span>
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {getRuleGroupLabel(sug.group, language)} · {sug.frequency} {t.freqSuffix}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400">{sug.reason}</p>
                        {sug.samples.length > 0 && (
                          <div className="space-y-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            {sug.samples.map((s) => (
                              <div key={s} className="break-all">
                                {s}
                              </div>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => onReviewSuggestions([sug.id], [])}
                            className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-emerald-800"
                          >
                            <Check className="h-3 w-3" />
                            {t.approveOne}
                          </button>
                          <button
                            type="button"
                            onClick={() => onReviewSuggestions([], [sug.id])}
                            className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-600 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-white/20"
                          >
                            <X className="h-3 w-3" />
                            {t.rejectOne}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {t.emptyAutoTitle}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{t.emptyAutoDesc}</p>
              </div>
            )}
          </div>

          {selectedSugIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 px-4 py-3 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                {t.selectedCount(selectedSugIds.length)}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleRejectSelected}
                  className="rounded-md border border-slate-300 dark:border-slate-600 px-3 py-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-300/60 dark:hover:bg-white/20"
                >
                  {t.rejectSelected}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleApproveSelected}
                  className="rounded-md bg-blue-700 dark:bg-blue-600 px-3.5 py-1.5 font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500"
                >
                  {t.approveSelected}
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Option 2: Custom Rules (Manual) */}
      {mode === 'manual' && (
        <section className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {t.manualTitle} · {discipline.code}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{t.manualDesc}</p>
          </div>

          <form
            onSubmit={handleSubmitRule}
            className="space-y-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4"
          >
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <select
                value={newGroup}
                onChange={(e) => setNewGroup(e.target.value as RuleGroup)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              >
                {RULE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {getRuleGroupLabel(g, language)}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newValue}
                onChange={(e) => setNewValue(e.target.value)}
                placeholder={t.valuePlaceholder}
                className="sm:col-span-3 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newIsRegex}
                    onChange={(e) => setNewIsRegex(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
                  />
                  <span>{t.regexLabel}</span>
                </label>
                <input
                  type="text"
                  value={newNote}
                  onChange={(e) => setNewNote(e.target.value)}
                  placeholder={t.notePlaceholder}
                  className="w-56 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={saving || !newValue.trim()}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {t.addRuleBtn}
              </button>
            </div>
          </form>

          <div className="grid grid-cols-1 divide-y divide-slate-200 dark:divide-slate-800 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
            {RULE_GROUPS.map((group) => {
              const items = discipline.rules.filter((r) => r.group === group);
              return (
                <div
                  key={group}
                  className="p-4 space-y-2 border-b border-slate-200 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {getRuleGroupLabel(group, language)}
                    </span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {items.length} {t.rulesUnit}
                    </span>
                  </div>
                  {items.length > 0 ? (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border border-slate-200 dark:border-slate-800">
                      {items.map((rule) => {
                        const isEditing = editingRuleId === rule.id;
                        if (isEditing) {
                          return (
                            <div
                              key={rule.id}
                              className="space-y-2 bg-slate-50 dark:bg-slate-950/70 p-3 text-xs"
                            >
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                <select
                                  value={editGroup}
                                  onChange={(e) => setEditGroup(e.target.value as RuleGroup)}
                                  className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                                >
                                  {RULE_GROUPS.map((g) => (
                                    <option key={g} value={g}>
                                      {getRuleGroupLabel(g, language)}
                                    </option>
                                  ))}
                                </select>
                                <input
                                  type="text"
                                  value={editValue}
                                  onChange={(e) => setEditValue(e.target.value)}
                                  className="sm:col-span-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 font-mono text-xs text-slate-900 dark:text-slate-100"
                                />
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <label className="flex items-center gap-1 cursor-pointer text-slate-600 dark:text-slate-300">
                                    <input
                                      type="checkbox"
                                      checked={editIsRegex}
                                      onChange={(e) => setEditIsRegex(e.target.checked)}
                                      className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
                                    />
                                    <span>Regex</span>
                                  </label>
                                  <input
                                    type="text"
                                    value={editNote}
                                    onChange={(e) => setEditNote(e.target.value)}
                                    placeholder={t.notePlaceholder}
                                    className="w-40 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
                                  />
                                </div>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={saving || !editValue.trim()}
                                    onClick={() => saveEditRule(rule.id)}
                                    className="rounded bg-blue-700 px-2 py-1 text-white hover:bg-blue-800 disabled:opacity-50"
                                    title={t.saveTitle}
                                  >
                                    <Check className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingRuleId(null)}
                                    className="rounded border border-slate-300 dark:border-slate-600 px-2 py-1 text-slate-600 dark:text-slate-300 hover:bg-slate-300/60 dark:hover:bg-white/20"
                                    title={t.cancelTitle}
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <div
                            key={rule.id}
                            className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-300/60 dark:hover:bg-white/20"
                          >
                            <label className="flex flex-1 items-center gap-2.5 cursor-pointer min-w-0">
                              <input
                                type="checkbox"
                                checked={rule.enabled}
                                onChange={() => onToggleRule(rule)}
                                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700 shrink-0"
                              />
                              <div className="min-w-0">
                                <div
                                  className={`font-mono break-all ${
                                    rule.enabled
                                      ? 'text-slate-900 dark:text-slate-100'
                                      : 'text-slate-400 line-through'
                                  }`}
                                >
                                  {rule.value}
                                  {rule.isRegex ? ' · regex' : ''}
                                  {rule.source === 'auto_approved' ? ` · ${t.approvedTag}` : ''}
                                </div>
                                {rule.note && (
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                                    {rule.note}
                                  </div>
                                )}
                              </div>
                            </label>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEditRule(rule)}
                                className="rounded p-1 text-slate-400 hover:bg-slate-300/70 hover:text-slate-900 dark:hover:bg-white/20 dark:hover:text-white"
                                title={t.editTitle}
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteRule(rule.id)}
                                className="rounded p-1 text-slate-400 hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-500/20 dark:hover:text-red-300"
                                title={t.deleteTitle}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{t.emptyGroup}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
