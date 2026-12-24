import { useEffect, useState } from 'react';
import { Globe, Moon, Sun, Trash2 } from 'lucide-react';
import {
  createRole,
  deleteManagedUser,
  deleteRole,
  fetchAuditLog,
  fetchRoles,
  fetchUsers,
  saveRoles,
  updateManagedUser,
  updateRoleMeta,
} from '../services/authApi';
import { clonePermissionMatrix } from '../shared/permissionsRegistry';
import type {
  AuditChainReport,
  AuditEntry,
  AuthUser,
  RoleId,
  RolePermissionRow,
} from '../types/auth';
import type { LanguageCode, ThemeMode } from '../types/preferences';
import type { AdminTab } from '../types/ui';
import RolePermissionMatrix from './RolePermissionMatrix';
import type { RoleModalSubmitPayload } from './RoleModal';
import StorageSecurityTab from './StorageSecurityTab';

interface AdminConfigViewProps {
  currentUsername: string;
  runtimeMode: 'intranet' | 'desktop';
  theme: ThemeMode;
  language: LanguageCode;
  onChangeRuntimeMode: (mode: 'intranet' | 'desktop') => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeLanguage: (lang: LanguageCode) => void;
  onPermissionsChanged: () => Promise<void>;
}

export default function AdminConfigView({
  currentUsername,
  runtimeMode,
  theme,
  language,
  onChangeRuntimeMode,
  onChangeTheme,
  onChangeLanguage,
  onPermissionsChanged,
}: AdminConfigViewProps) {
  const isEn = language === 'en';
  const [tab, setTab] = useState<AdminTab>('rbac');
  const [roles, setRoles] = useState<RolePermissionRow[]>([]);
  const [savedRoles, setSavedRoles] = useState<RolePermissionRow[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditIntegrity, setAuditIntegrity] = useState<AuditChainReport | null>(null);
  const [intranetPort, setIntranetPort] = useState('8080');
  const [bindHost, setBindHost] = useState('0.0.0.0');
  const [auditSearch, setAuditSearch] = useState('');
  const [confirmDeleteUsername, setConfirmDeleteUsername] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  function cloneRoleRows(rows: RolePermissionRow[]): RolePermissionRow[] {
    return rows.map((row) => ({
      ...row,
      permissions: clonePermissionMatrix(row.permissions),
    }));
  }

  function applyRolesFromServer(nextRoles: RolePermissionRow[]) {
    setRoles(cloneRoleRows(nextRoles));
    setSavedRoles(cloneRoleRows(nextRoles));
  }

  async function loadRolesData() {
    setLoading(true);
    try {
      const res = await fetchRoles();
      applyRolesFromServer(res.roles);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không tải được ma trận phân quyền.',
      });
    } finally {
      setLoading(false);
    }
  }

  async function loadUsersData() {
    setLoading(true);
    try {
      const res = await fetchUsers();
      setUsers(res.users);
      if (Array.isArray(res.roles)) {
        applyRolesFromServer(res.roles);
      }
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không tải được danh sách tài khoản.',
      });
    } finally {
      setLoading(false);
    }
  }

  async function loadAuditData(query = auditSearch) {
    setLoading(true);
    try {
      const res = await fetchAuditLog(query);
      setAuditEntries(res.entries);
      setAuditIntegrity(res.integrity || null);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không tải được nhật ký audit.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (tab === 'rbac') void loadRolesData();
    if (tab === 'users') void loadUsersData();
    if (tab === 'audit') void loadAuditData(auditSearch);
  }, [tab]);

  async function handleSaveRoles() {
    setNotice(null);
    try {
      const res = await saveRoles(
        roles.map((r) => ({ role: r.role, permissions: r.permissions })),
      );
      applyRolesFromServer(res.roles);
      await onPermissionsChanged();
      setNotice({
        type: 'ok',
        text: isEn
          ? 'Permissions saved and applied.'
          : 'Đã lưu và áp dụng ma trận phân quyền 2 tầng mới.',
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Lưu phân quyền thất bại.',
      });
    }
  }

  function handleResetDraft() {
    setRoles(cloneRoleRows(savedRoles));
    setNotice(null);
  }

  async function handleCreateRole(payload: RoleModalSubmitPayload) {
    setNotice(null);
    const res = await createRole({
      role: payload.role || '',
      labelVi: payload.labelVi,
      labelEn: payload.labelEn,
      description: payload.description,
      cloneFromRole: payload.cloneFromRole,
    });
    // Preserve any unsaved matrix edits for existing roles while adding the new role cleanly.
    const createdRow = res.role;
    setSavedRoles(cloneRoleRows(res.roles));
    setRoles((prev) => [...prev, { ...createdRow, permissions: clonePermissionMatrix(createdRow.permissions) }]);
    setNotice({
      type: 'ok',
      text: isEn
        ? `Created custom role "${createdRow.labelEn}".`
        : `Đã tạo vai trò tùy chỉnh "${createdRow.labelVi}".`,
    });
  }

  async function handleUpdateRoleMeta(roleId: RoleId, payload: RoleModalSubmitPayload) {
    setNotice(null);
    const res = await updateRoleMeta(roleId, {
      labelVi: payload.labelVi,
      labelEn: payload.labelEn,
      description: payload.description,
    });
    const updated = res.role;
    setSavedRoles((prev) =>
      prev.map((r) =>
        r.role === roleId
          ? { ...r, labelVi: updated.labelVi, labelEn: updated.labelEn, description: updated.description }
          : r,
      ),
    );
    setRoles((prev) =>
      prev.map((r) =>
        r.role === roleId
          ? { ...r, labelVi: updated.labelVi, labelEn: updated.labelEn, description: updated.description }
          : r,
      ),
    );
    await onPermissionsChanged();
    setNotice({
      type: 'ok',
      text: isEn
        ? `Updated role "${updated.labelEn}".`
        : `Đã cập nhật thông tin vai trò "${updated.labelVi}".`,
    });
  }

  async function handleDeleteRole(roleId: RoleId) {
    setNotice(null);
    try {
      const res = await deleteRole(roleId);
      setSavedRoles(cloneRoleRows(res.roles));
      setRoles((prev) => prev.filter((r) => r.role !== roleId));
      setNotice({
        type: 'ok',
        text: isEn
          ? `Deleted role "${roleId}".`
          : `Đã xóa vai trò "${roleId}".`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không xóa được vai trò.',
      });
    }
  }

  async function handleChangeUserRole(username: string, role: RoleId) {
    setNotice(null);
    try {
      const res = await updateManagedUser(username, { role });
      setUsers((prev) => prev.map((u) => (u.username === username ? res.user : u)));
      await onPermissionsChanged();
      setNotice({
        type: 'ok',
        text: isEn
          ? `Updated role for ${username}.`
          : `Đã cập nhật vai trò cho tài khoản ${username}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không cập nhật được vai trò.',
      });
    }
  }

  async function handleToggleUserActive(user: AuthUser) {
    setNotice(null);
    try {
      const res = await updateManagedUser(user.username, { active: !user.active });
      setUsers((prev) => prev.map((u) => (u.username === user.username ? res.user : u)));
      setNotice({
        type: 'ok',
        text: res.user.active
          ? `Đã mở khóa tài khoản ${user.username}.`
          : `Đã khóa tài khoản ${user.username}.`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thay đổi được trạng thái tài khoản.',
      });
    }
  }

  async function handleDeleteUser(username: string) {
    setNotice(null);
    try {
      await deleteManagedUser(username);
      setUsers((prev) => prev.filter((u) => u.username !== username));
      setConfirmDeleteUsername(null);
      setNotice({
        type: 'ok',
        text: isEn
          ? `Deleted account ${username}.`
          : `Đã xóa tài khoản ${username}.`,
      });
    } catch (err) {
      setConfirmDeleteUsername(null);
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không xóa được tài khoản.',
      });
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">00_Docs_&amp;_Config/</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">01_Core_System/</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">
            {isEn ? 'Settings & Access Control' : 'Cấu hình & Phân quyền'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? 'Manage role permissions, user accounts, audit logs, and runtime preferences.'
              : 'Quản lý ma trận phân quyền, tài khoản người dùng, nhật ký audit và chế độ vận hành.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 shrink-0">
          {(
            [
              { id: 'rbac', label: isEn ? 'Access' : 'Phân quyền' },
              { id: 'users', label: isEn ? 'Accounts' : 'Tài khoản' },
              { id: 'audit', label: isEn ? 'Audit Log' : 'Nhật ký Audit' },
              { id: 'storage', label: isEn ? 'Storage & Vault' : 'Lưu trữ & Bảo mật' },
              { id: 'environment', label: isEn ? 'Preferences' : 'Cài đặt chung' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setNotice(null);
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div
          className={`border px-4 py-3 text-xs font-medium ${
            notice.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300'
          }`}
        >
          {notice.text}
        </div>
      )}

      {tab === 'rbac' && (
        <RolePermissionMatrix
          language={language}
          roles={roles}
          savedRoles={savedRoles}
          loading={loading}
          onChangeRoles={setRoles}
          onSaveMatrix={handleSaveRoles}
          onResetDraft={handleResetDraft}
          onCreateRole={handleCreateRole}
          onUpdateRoleMeta={handleUpdateRoleMeta}
          onDeleteRole={handleDeleteRole}
        />
      )}

      {tab === 'users' && (
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn ? 'Registered accounts' : 'Danh sách tài khoản hệ thống'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Assign roles or lock/unlock accounts. Google sign-in accounts will appear here once integrated.'
                : 'Cấp/hạ vai trò hoặc khóa/mở khóa tài khoản. Tài khoản đăng nhập qua Google sẽ xuất hiện tại đây khi tích hợp sau.'}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-3 font-medium">
                    {isEn ? 'Account' : 'Tài khoản'}
                  </th>
                  <th className="px-4 py-3 font-medium">
                    {isEn ? 'Provider' : 'Nguồn'}
                  </th>
                  <th className="px-4 py-3 font-medium">
                    {isEn ? 'Role' : 'Vai trò'}
                  </th>
                  <th className="px-4 py-3 font-medium">
                    {isEn ? 'Password' : 'Mật khẩu'}
                  </th>
                  <th className="px-5 py-3 font-medium text-right">
                    {isEn ? 'Access' : 'Trạng thái'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                {users.map((u) => (
                  <tr key={u.username} className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                    <td className="px-5 py-3.5">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {u.fullName}
                      </div>
                      <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {u.username}
                        {u.email ? ` · ${u.email}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {u.authProvider === 'google' ? 'Google' : isEn ? 'Local' : 'Truyền thống'}
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        value={u.role}
                        onChange={(e) => handleChangeUserRole(u.username, e.target.value as RoleId)}
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                      >
                        {(savedRoles.length > 0 ? savedRoles : roles).map((roleRow) => (
                          <option key={roleRow.role} value={roleRow.role}>
                            {isEn ? roleRow.labelEn : roleRow.labelVi}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {u.hasPassword
                        ? isEn
                          ? 'Set'
                          : 'Đã đặt'
                        : isEn
                          ? 'Empty'
                          : 'Để trống'}
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        {confirmDeleteUsername === u.username ? (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleDeleteUser(u.username)}
                              className="rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white hover:bg-red-700 transition-colors cursor-pointer"
                            >
                              {isEn ? 'Confirm' : 'Xác nhận xóa'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUsername(null)}
                              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200/90 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
                            >
                              {isEn ? 'Cancel' : 'Hủy'}
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleUserActive(u)}
                              className={`rounded-md border px-3 py-1 text-xs font-medium transition-colors cursor-pointer ${
                                u.active
                                  ? 'border-slate-300 bg-white text-slate-700 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-amber-950/40 dark:hover:text-amber-400'
                                  : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                              }`}
                            >
                              {u.active
                                ? isEn
                                  ? 'Active · Lock'
                                  : 'Hoạt động · Khóa'
                                : isEn
                                  ? 'Locked · Unlock'
                                  : 'Đã khóa · Mở'}
                            </button>
                            <button
                              type="button"
                              disabled={u.username === currentUsername}
                              onClick={() => setConfirmDeleteUsername(u.username)}
                              title={
                                u.username === currentUsername
                                  ? isEn
                                    ? 'Cannot delete current account'
                                    : 'Không thể tự xóa tài khoản đang dùng'
                                  : isEn
                                    ? 'Delete account'
                                    : 'Xóa tài khoản'
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 hover:border-red-300 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-red-400 dark:hover:bg-red-950/40 dark:hover:border-red-800 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{isEn ? 'Delete' : 'Xóa'}</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                {isEn
                  ? 'Activity Audit Log'
                  : 'Bảng nhật ký thao tác (Audit Log)'}
              </h2>
              {auditIntegrity && (
                <div
                  className={`text-[11px] font-mono ${
                    auditIntegrity.intact
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {auditIntegrity.intact
                    ? isEn
                      ? `Hash chain intact · ${auditIntegrity.checkedCount} entries`
                      : `Chuỗi toàn vẹn · ${auditIntegrity.checkedCount} bản ghi`
                    : isEn
                      ? `Chain mismatch at #${auditIntegrity.brokenAtSeq}`
                      : `Cảnh báo sai lệch tại #${auditIntegrity.brokenAtSeq}`}
                </div>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void loadAuditData(auditSearch);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder={
                  isEn
                    ? 'Filter by user or action...'
                    : 'Lọc theo người dùng hoặc thao tác...'
                }
                className="w-full sm:w-64 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/90 dark:hover:bg-white/20 cursor-pointer"
              >
                {isEn ? 'Filter' : 'Lọc'}
              </button>
            </form>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-2.5 font-medium">
                    {isEn ? 'Time' : 'Thời gian'}
                  </th>
                  <th className="px-4 py-2.5 font-medium">
                    {isEn ? 'Account' : 'Tài khoản'}
                  </th>
                  <th className="px-4 py-2.5 font-medium">Module</th>
                  <th className="px-4 py-2.5 font-medium">
                    {isEn ? 'Detail' : 'Chi tiết'}
                  </th>
                  <th className="px-5 py-2.5 font-medium text-right">
                    {isEn ? 'Result' : 'Kết quả'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {auditEntries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-5 py-10 text-center text-slate-500 dark:text-slate-400"
                    >
                      {isEn ? 'No matching audit entries.' : 'Chưa có bản ghi phù hợp.'}
                    </td>
                  </tr>
                ) : (
                  auditEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                      <td className="px-5 py-2.5 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                      </td>
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {entry.username}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {entry.module}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">
                        {entry.detail}
                      </td>
                      <td
                        className={`px-5 py-2.5 text-right font-semibold whitespace-nowrap ${
                          entry.result === 'ok'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
                        }`}
                      >
                        {entry.result === 'ok' ? 'OK' : 'Denied'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'storage' && (
        <StorageSecurityTab language={language} onNotice={setNotice} />
      )}

      {tab === 'environment' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn ? 'Appearance & Language' : 'Giao diện & Ngôn ngữ hiển thị'}
            </h2>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                {theme === 'dark' ? (
                  <Moon className="h-3.5 w-3.5" />
                ) : (
                  <Sun className="h-3.5 w-3.5" />
                )}
                <span>{isEn ? 'Theme' : 'Chế độ giao diện'}</span>
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => onChangeTheme('light')}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    theme === 'light'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Light mode' : 'Giao diện Sáng (Light)'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTheme('dark')}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    theme === 'dark'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Dark mode' : 'Giao diện Tối (Dark)'}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <Globe className="h-3.5 w-3.5" />
                <span>{isEn ? 'Display language' : 'Ngôn ngữ hiển thị'}</span>
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => onChangeLanguage('vi')}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    language === 'vi'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Tiếng Việt
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLanguage('en')}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    language === 'en'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  English
                </button>
              </div>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn
                ? 'Default launcher mode'
                : 'Chế độ vỏ chạy & cổng nội bộ'}
            </h2>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => onChangeRuntimeMode('intranet')}
                className={`rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  runtimeMode === 'intranet'
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Hướng 1: Intranet
              </button>
              <button
                type="button"
                onClick={() => onChangeRuntimeMode('desktop')}
                className={`rounded-md px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  runtimeMode === 'desktop'
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Hướng 2: Desktop
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Bind host
                </label>
                <input
                  type="text"
                  value={bindHost}
                  onChange={(e) => setBindHost(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isEn ? 'Port' : 'Cổng nội bộ'}
                </label>
                <input
                  type="text"
                  value={intranetPort}
                  onChange={(e) => setIntranetPort(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setNotice({
                  type: 'ok',
                  text: isEn
                    ? `Noted config ${bindHost}:${intranetPort} for 04_Launchers/run_web_server.py.`
                    : `Đã ghi nhận cấu hình ${bindHost}:${intranetPort} cho 04_Launchers/run_web_server.py.`,
                })
              }
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-200/90 dark:hover:bg-white/25 cursor-pointer"
            >
              {isEn ? 'Apply config' : 'Áp dụng cấu hình'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
