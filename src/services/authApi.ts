import type {
  AuditChainReport,
  AuditEntry,
  AuthUser,
  PermissionMatrix,
  RoleId,
  RolePermissionRow,
  VaultFileCategory,
  VaultFileRecord,
  VaultIntegrityDrillReport,
  VaultStorageStats,
  WriteLockStatus,
} from '../types/auth';
import type { CloudSyncBundle } from './cloudSyncService';

export interface AuthSessionResponse {
  token: string;
  runtimeMode: 'intranet' | 'desktop';
  user: AuthUser;
  permissions: PermissionMatrix;
}

// Keep session bearer token strictly in memory (never written to localStorage/sessionStorage).
let memoryToken: string | null = null;

export function setSessionToken(token: string | null): void {
  memoryToken = token;
}

export function getSessionToken(): string | null {
  return memoryToken;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }

  const response = await fetch(path, { ...init, headers });
  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  if (!response.ok) {
    const message = typeof payload.error === 'string' ? payload.error : `Yêu cầu thất bại (${response.status})`;
    throw new Error(message);
  }
  return payload as T;
}

export async function login(
  username: string,
  password: string,
  runtimeMode: 'intranet' | 'desktop',
): Promise<AuthSessionResponse> {
  const data = await apiRequest<AuthSessionResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password, runtimeMode }),
  });
  setSessionToken(data.token);
  return data;
}

export async function registerAccount(input: {
  username: string;
  password: string;
  fullName: string;
  email: string;
  department: string;
  runtimeMode: 'intranet' | 'desktop';
}): Promise<AuthSessionResponse> {
  const data = await apiRequest<AuthSessionResponse>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  setSessionToken(data.token);
  return data;
}

export async function logout(): Promise<void> {
  try {
    if (memoryToken) {
      await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    }
  } catch {
    // Session may already be expired or cleared after a server restart; proceed with local sign-out.
  } finally {
    setSessionToken(null);
  }
}

export async function fetchMe(): Promise<{
  runtimeMode: 'intranet' | 'desktop';
  user: AuthUser;
  permissions: PermissionMatrix;
}> {
  return apiRequest('/api/auth/me');
}

export async function updateProfile(input: {
  fullName: string;
  email: string;
  department: string;
}): Promise<{ user: AuthUser }> {
  return apiRequest('/api/auth/profile', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean; user: AuthUser }> {
  return apiRequest('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchRoles(): Promise<{ roles: RolePermissionRow[] }> {
  return apiRequest('/api/admin/roles');
}

export async function createRole(input: {
  role: RoleId;
  labelVi: string;
  labelEn: string;
  description: string;
  cloneFromRole?: RoleId;
}): Promise<{ role: RolePermissionRow; roles: RolePermissionRow[] }> {
  return apiRequest('/api/admin/roles', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateRoleMeta(
  roleId: RoleId,
  patch: { labelVi?: string; labelEn?: string; description?: string },
): Promise<{ role: RolePermissionRow; roles: RolePermissionRow[] }> {
  return apiRequest(`/api/admin/roles/${encodeURIComponent(roleId)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function deleteRole(
  roleId: RoleId,
): Promise<{ ok: boolean; roles: RolePermissionRow[] }> {
  return apiRequest(`/api/admin/roles/${encodeURIComponent(roleId)}`, {
    method: 'DELETE',
  });
}

export async function saveRoles(
  roles: Array<{ role: RoleId; permissions: PermissionMatrix }>,
): Promise<{ roles: RolePermissionRow[] }> {
  return apiRequest('/api/admin/roles', {
    method: 'PUT',
    body: JSON.stringify({ roles }),
  });
}

export async function fetchUsers(): Promise<{ users: AuthUser[]; roles: RolePermissionRow[] }> {
  return apiRequest('/api/admin/users');
}

export async function updateManagedUser(
  username: string,
  patch: { role?: RoleId; active?: boolean },
): Promise<{ user: AuthUser }> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(username)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export async function deleteManagedUser(
  username: string,
): Promise<{ ok: boolean; username: string }> {
  return apiRequest(`/api/admin/users/${encodeURIComponent(username)}`, {
    method: 'DELETE',
  });
}

export async function fetchAuditLog(query = ''): Promise<{
  entries: AuditEntry[];
  integrity?: AuditChainReport;
}> {
  const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  return apiRequest(`/api/admin/audit${qs}`);
}

export async function fetchStorageStatus(): Promise<{
  stats: VaultStorageStats;
  integrity: AuditChainReport;
  writeLock?: WriteLockStatus;
}> {
  return apiRequest('/api/admin/storage/status');
}

export async function verifyAllVaultFiles(): Promise<{ report: VaultIntegrityDrillReport }> {
  return apiRequest('/api/admin/storage/vault/verify-all', { method: 'POST' });
}

export async function forceReleaseWriteLock(): Promise<{
  ok: boolean;
  expiredBeforeRelease: boolean;
  writeLock: WriteLockStatus;
}> {
  return apiRequest('/api/admin/storage/write-lock/release', {
    method: 'POST',
    body: JSON.stringify({ forceAdmin: true }),
  });
}

export async function downloadResticScript(
  platform: 'windows' | 'linux',
  mode: 'backup' | 'restore',
): Promise<string> {
  const headers = new Headers();
  if (memoryToken) headers.set('Authorization', `Bearer ${memoryToken}`);
  const response = await fetch(
    `/api/admin/storage/restic-script?platform=${encodeURIComponent(platform)}&mode=${encodeURIComponent(mode)}`,
    { method: 'GET', headers },
  );
  if (!response.ok) {
    let msg = `Tải script thất bại (${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson.error) msg = errJson.error;
    } catch {
      // ignore non-JSON body
    }
    throw new Error(msg);
  }
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename =
    match?.[1] || `ei_restic_${mode}.${platform === 'windows' ? 'ps1' : 'sh'}`;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return filename;
}

export async function verifyAuditIntegrity(): Promise<{ integrity: AuditChainReport }> {
  return apiRequest('/api/admin/storage/audit/verify');
}

export async function rotateAuditArchive(maxAgeDays = 90): Promise<{
  result: { archivedCount: number; remainingCount: number; archiveFile: string | null };
  stats: VaultStorageStats;
  integrity: AuditChainReport;
}> {
  return apiRequest('/api/admin/storage/audit/rotate', {
    method: 'POST',
    body: JSON.stringify({ maxAgeDays }),
  });
}

export async function fetchVaultFiles(filter?: {
  module?: string;
  category?: VaultFileCategory;
}): Promise<{ files: VaultFileRecord[] }> {
  const params = new URLSearchParams();
  if (filter?.module) params.set('module', filter.module);
  if (filter?.category) params.set('category', filter.category);
  const qs = params.toString() ? `?${params.toString()}` : '';
  return apiRequest(`/api/admin/vault/files${qs}`);
}

export async function uploadVaultFile(
  file: File,
  options: { module: string; category: VaultFileCategory; discipline?: string },
): Promise<{ file: VaultFileRecord; stats: VaultStorageStats }> {
  const headers = new Headers();
  headers.set('Content-Type', 'application/octet-stream');
  headers.set('X-Vault-Filename', encodeURIComponent(file.name));
  headers.set('X-Vault-Module', options.module);
  headers.set('X-Vault-Category', options.category);
  headers.set('X-Vault-Mime', file.type || 'application/octet-stream');
  if (options.discipline) headers.set('X-Vault-Discipline', options.discipline);
  if (memoryToken) headers.set('Authorization', `Bearer ${memoryToken}`);

  const response = await fetch('/api/admin/vault/files', {
    method: 'POST',
    headers,
    body: await file.arrayBuffer(),
  });
  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }
  if (!response.ok) {
    throw new Error(typeof payload.error === 'string' ? payload.error : `Tải lên thất bại (${response.status})`);
  }
  return payload as { file: VaultFileRecord; stats: VaultStorageStats };
}

export async function downloadVaultFile(id: string, fallbackName: string): Promise<void> {
  const headers = new Headers();
  if (memoryToken) headers.set('Authorization', `Bearer ${memoryToken}`);
  const response = await fetch(`/api/admin/vault/files/${encodeURIComponent(id)}/download`, {
    method: 'GET',
    headers,
  });
  if (!response.ok) {
    let msg = `Tải xuống thất bại (${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson.error) msg = errJson.error;
    } catch {
      // ignore non-JSON error
    }
    throw new Error(msg);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function deleteVaultFile(id: string): Promise<{ ok: boolean; stats: VaultStorageStats }> {
  return apiRequest(`/api/admin/vault/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function exportEncryptedBackup(passphrase: string): Promise<string> {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (memoryToken) headers.set('Authorization', `Bearer ${memoryToken}`);
  const response = await fetch('/api/admin/storage/backup/export', {
    method: 'POST',
    headers,
    body: JSON.stringify({ passphrase }),
  });
  if (!response.ok) {
    let msg = `Xuất sao lưu thất bại (${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson.error) msg = errJson.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : `EI_Backup_${new Date().toISOString().slice(0, 10)}.eibak`;
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  return filename;
}

export async function restoreEncryptedBackup(
  file: File,
  passphrase: string,
): Promise<{ ok: boolean; stats: VaultStorageStats; integrity: AuditChainReport }> {
  const headers = new Headers({
    'Content-Type': 'application/octet-stream',
    'X-Backup-Passphrase': encodeURIComponent(passphrase),
  });
  if (memoryToken) headers.set('Authorization', `Bearer ${memoryToken}`);
  const response = await fetch('/api/admin/storage/backup/restore', {
    method: 'POST',
    headers,
    body: await file.arrayBuffer(),
  });
  let payload: Record<string, unknown> = {};
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }
  if (!response.ok) {
    throw new Error(typeof payload.error === 'string' ? payload.error : `Khôi phục thất bại (${response.status})`);
  }
  return payload as { ok: boolean; stats: VaultStorageStats; integrity: AuditChainReport };
}

export async function fetchCloudSyncBundle(): Promise<{
  bundle: CloudSyncBundle;
}> {
  return apiRequest('/api/admin/storage/cloud-bundle');
}

export async function applyCloudSyncBundle(
  bundle: CloudSyncBundle,
): Promise<{ ok: boolean; stats: VaultStorageStats; integrity: AuditChainReport }> {
  return apiRequest('/api/admin/storage/cloud-bundle', {
    method: 'POST',
    body: JSON.stringify({ bundle }),
  });
}

