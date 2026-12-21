import type { ViewId } from './ui';

export type RoleId = 'admin' | 'engineer' | 'guest';

export interface PermissionMap {
  pdf_highlight: boolean;
  pdf_splitting: boolean;
  template_space: boolean;
  server_drawing_sync: boolean;
  admin_config: boolean;
}

export interface AuthUser {
  username: string;
  fullName: string;
  email: string;
  department: string;
  role: RoleId;
  roleLabelVi: string;
  roleLabelEn: string;
  active: boolean;
  authProvider: 'local' | 'google';
  hasPassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface RolePermissionRow {
  role: RoleId;
  labelVi: string;
  labelEn: string;
  description: string;
  locked: boolean;
  permissions: PermissionMap;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  username: string;
  module: string;
  action: string;
  result: 'ok' | 'denied' | 'error';
  detail: string;
}

export const DEFAULT_GUEST_PERMISSIONS: PermissionMap = {
  pdf_highlight: false,
  pdf_splitting: false,
  template_space: true,
  server_drawing_sync: false,
  admin_config: false,
};

export function canAccessView(view: ViewId, permissions: PermissionMap): boolean {
  if (view === 'overview') return true;
  if (view === 'admin_config') return Boolean(permissions.admin_config);
  return Boolean(permissions[view]);
}
