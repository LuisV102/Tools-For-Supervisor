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
  seq?: number;
  timestamp: string;
  username: string;
  module: string;
  action: string;
  result: 'ok' | 'denied' | 'error';
  detail: string;
  prevHash?: string;
  hash?: string;
}

export interface AuditChainReport {
  intact: boolean;
  checkedCount: number;
  brokenAtSeq: number | null;
  tipHash: string;
  archivedFiles: number;
}

export type VaultFileCategory = 'pdf' | 'excel' | 'snapshot' | 'template' | 'other';

export interface VaultFileRecord {
  id: string;
  originalName: string;
  extension: string;
  mimeType: string;
  category: VaultFileCategory;
  module: string;
  discipline?: string;
  sizeBytes: number;
  encryptedBytes: number;
  sha256: string;
  uploadedBy: string;
  uploadedAt: string;
  downloadCount: number;
  lastDownloadedAt: string | null;
}

export interface BackupHealthRecord {
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  lastStatus: 'ok' | 'error' | 'never';
  lastDetail: string;
  lastSnapshotId: string | null;
  lastTarget: string | null;
  staleOver48Hours: boolean;
  hoursSinceLastSuccess: number | null;
}

export interface WriteLockStatus {
  locked: boolean;
  reason: string | null;
  lockedBy: string | null;
  lockedAt: string | null;
  expiresAt: string | null;
  lastRenewedAt: string | null;
  ttlSeconds: number;
  remainingSeconds: number;
  inFlightWrites: number;
  expiredWhileHeld: boolean;
  backupTokenConfigured: boolean;
}

export interface VaultIntegrityDrillReport {
  ok: boolean;
  keyCheckValid: boolean | null;
  checkedEncryptedCount: number;
  skippedNonEncryptedCount: number;
  failedFiles: Array<{ path: string; reason: string }>;
  checkedAt: string;
}

export interface VaultStorageStats {
  driver: 'local' | 'cloud';
  configuredDriver: 'local' | 'cloud';
  cloudReady: boolean;
  keyStatus: {
    algorithm: 'AES-256-GCM';
    persistentKeyConfigured: boolean;
    keySource: 'env_32b' | 'env_legacy_passphrase' | 'ephemeral';
    keyFingerprint: string;
    activeDataDir?: string;
    ephemeralIsolated?: boolean;
    firestorePushAllowed?: boolean;
    canaryStatus?:
      | 'verified'
      | 'created'
      | 'upgraded_verified'
      | 'upgraded_confirmed_no_enc'
      | 'ephemeral_skipped';
  };
  backupHealth?: BackupHealthRecord;
  structuredBytes: number;
  vaultBytes: number;
  auditBytes: number;
  archiveBytes: number;
  totalBytes: number;
  vaultFileCount: number;
  activeAuditCount: number;
  archivedAuditFiles: number;
  retentionPolicy: {
    hotAuditDays: number;
    maxSnapshotsPerDiscipline: number;
    maxUploadBytes: number;
  };
  lastSavedAt: string | null;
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
