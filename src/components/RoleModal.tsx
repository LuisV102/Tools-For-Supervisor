import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { ROLE_ID_PATTERN } from '../shared/permissionsRegistry';
import type { RolePermissionRow } from '../types/auth';
import type { LanguageCode } from '../types/preferences';

export interface RoleModalSubmitPayload {
  role?: string;
  labelVi: string;
  labelEn: string;
  description: string;
  cloneFromRole?: string;
}

interface RoleModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  language: LanguageCode;
  existingRoles: RolePermissionRow[];
  initialRole?: RolePermissionRow | null;
  onClose: () => void;
  onSubmit: (payload: RoleModalSubmitPayload) => Promise<void>;
}

export default function RoleModal({
  open,
  mode,
  language,
  existingRoles,
  initialRole,
  onClose,
  onSubmit,
}: RoleModalProps) {
  const isEn = language === 'en';
  const [roleCode, setRoleCode] = useState('');
  const [labelVi, setLabelVi] = useState('');
  const [labelEn, setLabelEn] = useState('');
  const [description, setDescription] = useState('');
  const [cloneFromRole, setCloneFromRole] = useState('engineer');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (mode === 'edit' && initialRole) {
      setRoleCode(initialRole.role);
      setLabelVi(initialRole.labelVi);
      setLabelEn(initialRole.labelEn);
      setDescription(initialRole.description);
    } else {
      setRoleCode('');
      setLabelVi('');
      setLabelEn('');
      setDescription('');
      const fallbackClone = existingRoles.find((r) => !r.locked)?.role || 'engineer';
      setCloneFromRole(fallbackClone);
    }
  }, [open, mode, initialRole, existingRoles]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const cloneableRoles = existingRoles.filter((r) => !r.locked);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedCode = roleCode.trim().toLowerCase();
    const trimmedVi = labelVi.trim();
    const trimmedEn = labelEn.trim();

    if (mode === 'create') {
      if (!ROLE_ID_PATTERN.test(trimmedCode)) {
        setError(
          isEn
            ? 'Role code must be 2–32 lowercase letters, digits, or underscores (e.g. lead_ei).'
            : 'Mã vai trò cần 2–32 ký tự chữ thường, số hoặc gạch dưới (ví dụ: lead_ei).',
        );
        return;
      }
      if (existingRoles.some((r) => r.role === trimmedCode)) {
        setError(
          isEn
            ? `Role code "${trimmedCode}" already exists.`
            : `Mã vai trò "${trimmedCode}" đã tồn tại.`,
        );
        return;
      }
    }

    if (!trimmedVi) {
      setError(isEn ? 'Please enter a display name.' : 'Vui lòng nhập tên hiển thị cho vai trò.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        role: mode === 'create' ? trimmedCode : undefined,
        labelVi: trimmedVi,
        labelEn: trimmedEn || trimmedVi,
        description: description.trim(),
        cloneFromRole: mode === 'create' ? cloneFromRole || undefined : undefined,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Unable to save role.'
            : 'Không thể lưu vai trò.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 backdrop-blur-[2px] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="role-modal-title"
        className="w-full max-w-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <h3
            id="role-modal-title"
            className="text-sm font-semibold text-slate-950 dark:text-slate-100"
          >
            {mode === 'create'
              ? isEn
                ? 'Create custom role'
                : 'Tạo vai trò mới'
              : isEn
                ? 'Edit role details'
                : 'Chỉnh sửa thông tin vai trò'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? 'Close' : 'Đóng'}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="role-code-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {isEn ? 'Role code' : 'Mã vai trò'}
            </label>
            <input
              id="role-code-input"
              type="text"
              value={roleCode}
              disabled={mode === 'edit'}
              onChange={(e) => setRoleCode(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              placeholder="lead_ei"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none disabled:bg-slate-100 dark:disabled:bg-slate-800 disabled:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="role-label-vi"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isEn ? 'Name (Vietnamese)' : 'Tên tiếng Việt'}
              </label>
              <input
                id="role-label-vi"
                type="text"
                value={labelVi}
                onChange={(e) => setLabelVi(e.target.value)}
                placeholder="Trưởng bộ môn EI"
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="role-label-en"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isEn ? 'Name (English)' : 'Tên tiếng Anh'}
              </label>
              <input
                id="role-label-en"
                type="text"
                value={labelEn}
                onChange={(e) => setLabelEn(e.target.value)}
                placeholder="EI Lead Engineer"
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="role-desc-input"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              {isEn ? 'Description' : 'Mô tả ngắn'}
            </label>
            <textarea
              id="role-desc-input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                isEn
                  ? 'Briefly describe what this role can do.'
                  : 'Mô tả ngắn phạm vi công việc của vai trò này.'
              }
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
            />
          </div>

          {mode === 'create' && (
            <div className="space-y-1.5">
              <label
                htmlFor="role-clone-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isEn ? 'Copy permissions from' : 'Sao chép quyền từ'}
              </label>
              <select
                id="role-clone-select"
                value={cloneFromRole}
                onChange={(e) => setCloneFromRole(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              >
                <option value="">
                  {isEn ? 'Start empty (no permissions)' : 'Khởi tạo trống (chưa cấp quyền nào)'}
                </option>
                {cloneableRoles.map((r) => (
                  <option key={r.role} value={r.role}>
                    {isEn ? r.labelEn : r.labelVi} ({r.role})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Custom roles never inherit Admin panel access automatically.'
                  : 'Vai trò tùy chỉnh mặc định không kế thừa quyền truy cập khu vực Quản trị.'}
              </p>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
            >
              {isEn ? 'Cancel' : 'Hủy'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors cursor-pointer"
            >
              {submitting
                ? isEn
                  ? 'Saving...'
                  : 'Đang lưu...'
                : mode === 'create'
                  ? isEn
                    ? 'Create role'
                    : 'Tạo vai trò'
                  : isEn
                    ? 'Save details'
                    : 'Lưu thông tin'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
