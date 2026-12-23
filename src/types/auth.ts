import type { ViewId } from './ui';
import {
  createDefaultGuestPermissions,
  hasFeaturePermission,
  hasModuleAccess,
  type PermissionMatrix,
  type PermissionModuleId,
  type RoleId,
} from '../shared/permissionsRegistry';

export type { PermissionMatrix, PermissionModuleId, RoleId };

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
  isSystem: boolean;
  locked: boolean;
  userCount: number;
  permissions: PermissionMatrix;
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

export const DEFAULT_GUEST_PERMISSIONS: PermissionMatrix = createDefaultGuestPermissions();

export function canAccessView(view: ViewId, permissions: PermissionMatrix): boolean {
  if (view === 'overview') return true;
  return hasModuleAccess(permissions, view);
}

export function canUseFeature(
  permissions: PermissionMatrix,
  moduleId: PermissionModuleId,
  featureId: string,
): boolean {
  return hasFeaturePermission(permissions, moduleId, featureId);
}
