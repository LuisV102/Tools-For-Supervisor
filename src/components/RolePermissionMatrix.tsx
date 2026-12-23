import { useMemo, useState } from 'react';
import { Lock, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import {
  PERMISSION_REGISTRY,
  clonePermissionMatrix,
  countEnabledFeatures,
  type ModulePermissionDef,
  type PermissionModuleId,
} from '../shared/permissionsRegistry';
import type { RoleId, RolePermissionRow } from '../types/auth';
import type { LanguageCode } from '../types/preferences';
import RoleModal, { type RoleModalSubmitPayload } from './RoleModal';

type MatrixTabId = 'overview' | PermissionModuleId;

interface RolePermissionMatrixProps {
  language: LanguageCode;
  roles: RolePermissionRow[];
  savedRoles: RolePermissionRow[];
  loading: boolean;
  onChangeRoles: (next: RolePermissionRow[]) => void;
  onSaveMatrix: () => Promise<void>;
  onResetDraft: () => void;
  onCreateRole: (payload: RoleModalSubmitPayload) => Promise<void>;
  onUpdateRoleMeta: (roleId: RoleId, payload: RoleModalSubmitPayload) => Promise<void>;
  onDeleteRole: (roleId: RoleId) => Promise<void>;
}

function countDiffs(draft: RolePermissionRow[], saved: RolePermissionRow[]): number {
  let diffs = 0;
  const savedById = new Map(saved.map((r) => [r.role, r]));
  for (const row of draft) {
    if (row.locked) continue;
    const orig = savedById.get(row.role);
    if (!orig) continue;
    for (const mod of PERMISSION_REGISTRY) {
      if (Boolean(row.permissions.modules[mod.id]) !== Boolean(orig.permissions.modules[mod.id])) {
        diffs += 1;
      }
      for (const feat of mod.features) {
        if (
          Boolean(row.permissions.features[mod.id]?.[feat.id]) !==
          Boolean(orig.permissions.features[mod.id]?.[feat.id])
        ) {
          diffs += 1;
        }
      }
    }
  }
  return diffs;
}

export default function RolePermissionMatrix({
  language,
  roles,
  savedRoles,
  loading,
  onChangeRoles,
  onSaveMatrix,
  onResetDraft,
  onCreateRole,
  onUpdateRoleMeta,
  onDeleteRole,
}: RolePermissionMatrixProps) {
  const isEn = language === 'en';
  const [activeTab, setActiveTab] = useState<MatrixTabId>('server_drawing_sync');
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingRole, setEditingRole] = useState<RolePermissionRow | null>(null);
  const [confirmDeleteRoleId, setConfirmDeleteRoleId] = useState<string | null>(null);

  const dirtyCount = useMemo(() => countDiffs(roles, savedRoles), [roles, savedRoles]);
  const activeModuleDef: ModulePermissionDef | undefined =
    activeTab === 'overview'
      ? undefined
      : PERMISSION_REGISTRY.find((m) => m.id === activeTab);

  function toggleModuleAccess(roleId: RoleId, moduleId: PermissionModuleId) {
    onChangeRoles(
      roles.map((row) => {
        if (row.role !== roleId || row.locked) return row;
        const modDef = PERMISSION_REGISTRY.find((m) => m.id === moduleId);
        if (modDef?.isAdminModule) return row;
        const nextMatrix = clonePermissionMatrix(row.permissions);
        nextMatrix.modules[moduleId] = !nextMatrix.modules[moduleId];
        return { ...row, permissions: nextMatrix };
      }),
    );
  }

  function toggleFeature(roleId: RoleId, moduleId: PermissionModuleId, featureId: string) {
    onChangeRoles(
      roles.map((row) => {
        if (row.role !== roleId || row.locked) return row;
        const modDef = PERMISSION_REGISTRY.find((m) => m.id === moduleId);
        if (modDef?.isAdminModule) return row;
        if (!row.permissions.modules[moduleId]) return row;
        const nextMatrix = clonePermissionMatrix(row.permissions);
        nextMatrix.features[moduleId][featureId] = !nextMatrix.features[moduleId][featureId];
        return { ...row, permissions: nextMatrix };
      }),
    );
  }

  function setAllFeaturesInModule(roleId: RoleId, mod: ModulePermissionDef, enabled: boolean) {
    if (mod.isAdminModule) return;
    onChangeRoles(
      roles.map((row) => {
        if (row.role !== roleId || row.locked) return row;
        const nextMatrix = clonePermissionMatrix(row.permissions);
        nextMatrix.modules[mod.id] = enabled;
        for (const feat of mod.features) {
          nextMatrix.features[mod.id][feat.id] = enabled;
        }
        return { ...row, permissions: nextMatrix };
      }),
    );
  }

  function openCreateModal() {
    setModalMode('create');
    setEditingRole(null);
    setModalOpen(true);
  }

  function openEditModal(row: RolePermissionRow) {
    setModalMode('edit');
    setEditingRole(row);
    setModalOpen(true);
  }

  async function handleModalSubmit(payload: RoleModalSubmitPayload) {
    if (modalMode === 'create') {
      await onCreateRole(payload);
    } else if (editingRole) {
      await onUpdateRoleMeta(editingRole.role, payload);
    }
  }

  const orderedModules = useMemo(
    () => [...PERMISSION_REGISTRY].sort((a, b) => a.order - b.order),
    [],
  );

  return (
    <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      {/* Top Card Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn ? 'Role permission matrix' : 'Ma trận phân quyền 2 tầng theo vai trò'}
            </h2>
            {dirtyCount > 0 && (
              <span className="text-xs font-medium text-amber-700 dark:text-amber-400 tabular-nums">
                · {dirtyCount} {isEn ? 'unsaved changes' : 'thay đổi chưa lưu'}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Select a module tab to configure sub-features. Disabling module access automatically locks all its actions.'
              : 'Chọn tab từng module để bật/tắt chức năng con. Khi tắt quyền mở module, toàn bộ thao tác con tự động bị khóa.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openCreateModal}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{isEn ? 'New role' : 'Tạo vai trò'}</span>
          </button>

          {dirtyCount > 0 && (
            <button
              type="button"
              onClick={onResetDraft}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isEn ? 'Undo' : 'Hoàn tác'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void onSaveMatrix()}
            disabled={loading || dirtyCount === 0}
            className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
          >
            {isEn ? 'Save changes' : 'Lưu thay đổi'}
          </button>
        </div>
      </div>

      {/* Module Selector Tabs */}
      <div
        role="tablist"
        aria-label={isEn ? 'Permission modules' : 'Danh sách module phân quyền'}
        className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-4"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'overview'}
          onClick={() => setActiveTab('overview')}
          className={`border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            activeTab === 'overview'
              ? 'border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-400 font-semibold'
              : 'border-transparent text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
          }`}
        >
          {isEn ? 'Overview' : 'Tổng quan'}
        </button>

        {orderedModules.map((mod) => (
          <button
            key={mod.id}
            type="button"
            role="tab"
            aria-selected={activeTab === mod.id}
            onClick={() => setActiveTab(mod.id)}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === mod.id
                ? 'border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-400 font-semibold'
                : 'border-transparent text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <span>{isEn ? mod.shortLabelEn : mod.shortLabelVi}</span>
            <span className="font-mono text-[11px] tabular-nums opacity-65">
              {mod.features.length}
            </span>
          </button>
        ))}
      </div>

      {/* Contextual Module Summary Line */}
      {activeModuleDef && (
        <div className="flex flex-col gap-1 border-b border-slate-100 dark:border-slate-800/80 px-5 py-2.5 text-xs text-slate-600 dark:text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <span>{isEn ? activeModuleDef.descriptionEn : activeModuleDef.descriptionVi}</span>
          {activeModuleDef.isAdminModule && (
            <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 shrink-0">
              <Lock className="h-3 w-3" />
              <span>
                {isEn
                  ? 'Locked to Administrator role'
                  : 'Chỉ mở cho vai trò Quản trị viên'}
              </span>
            </span>
          )}
        </div>
      )}

      {/* Matrix Table */}
      <div className="overflow-x-auto">
        {loading && roles.length === 0 ? (
          <div className="space-y-3 p-5">
            <div className="h-9 bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
            <div className="h-12 bg-slate-100/70 dark:bg-slate-800/40 animate-pulse" />
            <div className="h-12 bg-slate-100/70 dark:bg-slate-800/40 animate-pulse" />
          </div>
        ) : activeTab === 'overview' ? (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 px-5 py-3 font-medium min-w-[240px]">
                  {isEn ? 'Role' : 'Vai trò'}
                </th>
                {orderedModules.map((mod) => (
                  <th
                    key={mod.id}
                    className="px-4 py-3 font-medium text-center whitespace-nowrap"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveTab(mod.id)}
                      className="hover:text-blue-700 dark:hover:text-blue-400 underline-offset-4 hover:underline cursor-pointer"
                    >
                      {isEn ? mod.shortLabelEn : mod.shortLabelVi}
                    </button>
                  </th>
                ))}
                <th className="px-5 py-3 font-medium text-right whitespace-nowrap">
                  {isEn ? 'Actions' : 'Thao tác'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
              {roles.map((row) => (
                <tr key={row.role} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                  <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-5 py-3.5 align-top">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {isEn ? row.labelEn : row.labelVi}
                      </span>
                      {row.locked && <Lock className="h-3.5 w-3.5 text-slate-400" />}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono">{row.role}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {row.userCount} {isEn ? 'accounts' : 'tài khoản'}
                      </span>
                      {!row.isSystem && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{isEn ? 'Custom' : 'Tùy chỉnh'}</span>
                        </>
                      )}
                    </div>
                  </td>

                  {orderedModules.map((mod) => {
                    const enabled = Boolean(row.permissions.modules[mod.id]);
                    const counts = countEnabledFeatures(row.permissions, mod.id);
                    const disabled = row.locked || Boolean(mod.isAdminModule);
                    return (
                      <td key={mod.id} className="px-4 py-3.5 text-center whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-2">
                          <input
                            type="checkbox"
                            checked={enabled}
                            disabled={disabled}
                            onChange={() => toggleModuleAccess(row.role, mod.id)}
                            aria-label={`${row.labelVi} - ${mod.labelVi}`}
                            className="h-4 w-4 rounded border-slate-300 text-blue-700 accent-blue-700 focus:ring-blue-700 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                          />
                          <button
                            type="button"
                            onClick={() => setActiveTab(mod.id)}
                            title={isEn ? 'Open sub-features' : 'Mở cấu hình chức năng con'}
                            className={`font-mono text-xs tabular-nums cursor-pointer hover:underline ${
                              enabled
                                ? 'text-slate-800 dark:text-slate-200'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {counts.enabled}/{counts.total}
                          </button>
                        </div>
                      </td>
                    );
                  })}

                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    {renderRowActions(
                      row,
                      isEn,
                      confirmDeleteRoleId,
                      setConfirmDeleteRoleId,
                      openEditModal,
                      onDeleteRole,
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : activeModuleDef ? (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                <th className="sticky left-0 z-10 bg-slate-50 dark:bg-slate-950 px-5 py-3 font-medium min-w-[230px]">
                  {isEn ? 'Role' : 'Vai trò'}
                </th>
                <th className="px-3.5 py-3 font-semibold text-center text-slate-800 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 whitespace-nowrap">
                  {isEn ? 'Open module' : 'Mở module'}
                </th>
                {activeModuleDef.features.map((feat) => (
                  <th
                    key={feat.id}
                    title={isEn ? feat.descriptionEn : feat.descriptionVi}
                    className="px-3.5 py-3 font-medium text-center whitespace-nowrap"
                  >
                    <span className={feat.sensitive ? 'text-slate-900 dark:text-slate-100' : ''}>
                      {isEn ? feat.labelEn : feat.labelVi}
                    </span>
                  </th>
                ))}
                <th className="px-5 py-3 font-medium text-right whitespace-nowrap">
                  {isEn ? 'Quick / Role' : 'Chọn nhanh / Vai trò'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
              {roles.map((row) => {
                const modEnabled = Boolean(row.permissions.modules[activeModuleDef.id]);
                const rowLocked = row.locked || Boolean(activeModuleDef.isAdminModule);
                const counts = countEnabledFeatures(row.permissions, activeModuleDef.id);
                const allOn = modEnabled && counts.enabled === counts.total;

                return (
                  <tr key={row.role} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-5 py-3.5 align-top">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {isEn ? row.labelEn : row.labelVi}
                        </span>
                        {row.locked && <Lock className="h-3.5 w-3.5 text-slate-400" />}
                        <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                          {counts.enabled}/{counts.total}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1 max-w-[260px]">
                        {row.description}
                      </div>
                    </td>

                    <td className="px-3.5 py-3.5 text-center border-r border-slate-100 dark:border-slate-800">
                      <input
                        type="checkbox"
                        checked={modEnabled}
                        disabled={rowLocked}
                        onChange={() => toggleModuleAccess(row.role, activeModuleDef.id)}
                        aria-label={`${row.labelVi} - ${isEn ? 'Open module' : 'Mở module'} ${activeModuleDef.labelVi}`}
                        className="h-4 w-4 rounded border-slate-300 text-blue-700 accent-blue-700 focus:ring-blue-700 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                      />
                    </td>

                    {activeModuleDef.features.map((feat) => {
                      const checked = Boolean(
                        row.permissions.features[activeModuleDef.id]?.[feat.id],
                      );
                      const disabled = rowLocked || !modEnabled;
                      return (
                        <td
                          key={feat.id}
                          className={`px-3.5 py-3.5 text-center transition-opacity ${
                            !modEnabled && !rowLocked ? 'opacity-40' : ''
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked && modEnabled}
                            disabled={disabled}
                            onChange={() =>
                              toggleFeature(row.role, activeModuleDef.id, feat.id)
                            }
                            title={
                              !modEnabled && !rowLocked
                                ? isEn
                                  ? 'Enable "Open module" first'
                                  : 'Hãy bật quyền "Mở module" trước'
                                : isEn
                                  ? feat.descriptionEn
                                  : feat.descriptionVi
                            }
                            aria-label={`${row.labelVi} - ${feat.labelVi}`}
                            className="h-4 w-4 rounded border-slate-300 text-blue-700 accent-blue-700 focus:ring-blue-700 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                      );
                    })}

                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-2">
                        {!rowLocked && (
                          <button
                            type="button"
                            onClick={() =>
                              setAllFeaturesInModule(row.role, activeModuleDef, !allOn)
                            }
                            className="rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 hover:text-slate-950 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer"
                          >
                            {allOn
                              ? isEn
                                ? 'Clear'
                                : 'Tắt hết'
                              : isEn
                                ? 'All'
                                : 'Bật hết'}
                          </button>
                        )}
                        {renderRowActions(
                          row,
                          isEn,
                          confirmDeleteRoleId,
                          setConfirmDeleteRoleId,
                          openEditModal,
                          onDeleteRole,
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </div>

      {/* Footer note */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 px-5 py-2.5 text-[11px] text-slate-500 dark:text-slate-400">
        <span>
          {isEn
            ? '3 system roles are protected from deletion. Custom roles appear immediately in the Accounts tab.'
            : '3 vai trò gốc được bảo vệ khỏi xóa. Vai trò mới tạo sẽ xuất hiện ngay trong danh sách chọn ở tab Tài khoản.'}
        </span>
        <span className="font-mono tabular-nums">
          {roles.length} {isEn ? 'roles' : 'vai trò'} · {orderedModules.length}{' '}
          {isEn ? 'modules' : 'module'}
        </span>
      </div>

      <RoleModal
        open={modalOpen}
        mode={modalMode}
        language={language}
        existingRoles={roles}
        initialRole={editingRole}
        onClose={() => setModalOpen(false)}
        onSubmit={handleModalSubmit}
      />
    </div>
  );
}

function renderRowActions(
  row: RolePermissionRow,
  isEn: boolean,
  confirmDeleteRoleId: string | null,
  setConfirmDeleteRoleId: (id: string | null) => void,
  openEditModal: (row: RolePermissionRow) => void,
  onDeleteRole: (roleId: RoleId) => Promise<void>,
) {
  if (row.locked) {
    return (
      <span className="text-[11px] text-slate-400 dark:text-slate-500">
        {isEn ? 'Protected' : 'Đã khóa'}
      </span>
    );
  }

  if (confirmDeleteRoleId === row.role) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => {
            setConfirmDeleteRoleId(null);
            void onDeleteRole(row.role);
          }}
          className="rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
        >
          {isEn ? 'Delete' : 'Xác nhận'}
        </button>
        <button
          type="button"
          onClick={() => setConfirmDeleteRoleId(null)}
          className="rounded-md border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          {isEn ? 'Cancel' : 'Hủy'}
        </button>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => openEditModal(row)}
        title={isEn ? 'Edit role info' : 'Sửa tên / mô tả vai trò'}
        aria-label={isEn ? 'Edit role info' : 'Sửa tên / mô tả vai trò'}
        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors cursor-pointer"
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>

      {!row.isSystem && (
        <button
          type="button"
          onClick={() => setConfirmDeleteRoleId(row.role)}
          title={
            row.userCount > 0
              ? isEn
                ? `Assigned to ${row.userCount} accounts`
                : `Đang gán cho ${row.userCount} tài khoản`
              : isEn
                ? 'Delete custom role'
                : 'Xóa vai trò tùy chỉnh'
          }
          aria-label={isEn ? 'Delete custom role' : 'Xóa vai trò tùy chỉnh'}
          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400 transition-colors cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
