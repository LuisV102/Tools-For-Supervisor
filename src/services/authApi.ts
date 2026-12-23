import type {
  AuditEntry,
  AuthUser,
  PermissionMatrix,
  RoleId,
  RolePermissionRow,
} from '../types/auth';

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

export async function fetchAuditLog(query = ''): Promise<{ entries: AuditEntry[] }> {
  const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : '';
  return apiRequest(`/api/admin/audit${qs}`);
}
