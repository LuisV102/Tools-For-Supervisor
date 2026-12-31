import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  analyzeSuggestionsFromPaths,
  buildDisciplineNamingProfile,
  buildExcelBuffer,
  buildExportReport,
  createInitialSyncState,
  extractFullFolderNameFromPath,
  normalizeAlnum,
  parseExcelBuffer,
  resolveDrawingRowCells,
  scanUploadedFilesIntoState,
  upsertRowFromFolderLinkIntoState,
} from './server/drawingSyncEngine.ts';
import { buildDisciplineLauncherBat } from './server/launcherGenerator.ts';
import {
  buildResticScript,
  type ResticScriptMode,
  type ResticScriptPlatform,
} from './server/backupScriptGenerator.ts';
import {
  MAX_SNAPSHOTS_PER_DISCIPLINE,
  MAX_VAULT_UPLOAD_BYTES,
  VaultDecryptError,
  createChainedAuditEntry,
  decryptWithPassphrase,
  encryptWithPassphrase,
  maintenanceLock,
  startupCanarySummary,
  storage,
  verifyBackupToken,
  type ChainedAuditEntry,
  type VaultFileCategory,
} from './server/storage/index.ts';
import type {
  DisciplineConfig,
  DrawingRow,
  DrawingStatus,
  ExportConflictMode,
  RuleGroup,
  ScanInputFile,
  SyncState,
} from './src/types/drawingSync.ts';

import {
  ROLE_ID_PATTERN,
  clonePermissionMatrix,
  createDefaultEngineerPermissions,
  createDefaultGuestPermissions,
  createEmptyPermissions,
  createFullPermissions,
  hasFeaturePermission,
  hasModuleAccess,
  isBuiltinRoleId,
  normalizePermissionMatrix,
  type PermissionMatrix,
  type PermissionModuleId,
  type RoleId,
} from './src/shared/permissionsRegistry.ts';

dotenv.config();

interface RoleRecord {
  role: RoleId;
  labelVi: string;
  labelEn: string;
  description: string;
  isSystem: boolean;
  locked: boolean;
  permissions: PermissionMatrix;
}

interface StoredUser {
  username: string;
  fullName: string;
  email: string;
  department: string;
  role: RoleId;
  active: boolean;
  authProvider: 'local' | 'google';
  salt: string;
  passwordHash: string;
  hasPassword: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

interface SessionRecord {
  username: string;
  runtimeMode: 'intranet' | 'desktop';
  expiresAt: number;
}

type AuditEntry = ChainedAuditEntry;

interface AuthenticatedRequest extends Request {
  authUser?: StoredUser;
  authToken?: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const USERNAME_PATTERN = /^[a-zA-Z0-9._@-]{3,64}$/;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24;

function hashPassword(password: string, salt: string): string {
  return scryptSync(password, salt, 64).toString('hex');
}

function createPasswordRecord(password: string): { salt: string; passwordHash: string; hasPassword: boolean } {
  const salt = randomBytes(16).toString('hex');
  return {
    salt,
    passwordHash: hashPassword(password, salt),
    hasPassword: password.length > 0,
  };
}

function verifyPassword(password: string, user: StoredUser): boolean {
  const expected = Buffer.from(user.passwordHash, 'hex');
  const actual = scryptSync(password, user.salt, 64);
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

/**
 * In-memory role store structured so future persistence (JSON file / Firestore)
 * only needs to replace get/save hooks here without touching route guards.
 */
const roleStore = new Map<RoleId, RoleRecord>([
  [
    'admin',
    {
      role: 'admin',
      labelVi: 'Quản trị viên',
      labelEn: 'Administrator',
      description: 'Toàn quyền sử dụng tất cả module, quản lý tài khoản, phân quyền và xem nhật ký audit.',
      isSystem: true,
      locked: true,
      permissions: createFullPermissions(),
    },
  ],
  [
    'engineer',
    {
      role: 'engineer',
      labelVi: 'Kỹ sư EI',
      labelEn: 'EI Engineer',
      description: 'Thực thi đầy đủ tác vụ xử lý PDF, mẫu biểu và đồng bộ bản vẽ (mặc định không tải file .bat).',
      isSystem: true,
      locked: false,
      permissions: createDefaultEngineerPermissions(),
    },
  ],
  [
    'guest',
    {
      role: 'guest',
      labelVi: 'Khách',
      labelEn: 'Guest',
      description: 'Quyền truy cập giới hạn theo ma trận phân quyền do Quản trị viên cấp.',
      isSystem: true,
      locked: false,
      permissions: createDefaultGuestPermissions(),
    },
  ],
]);

const users = new Map<string, StoredUser>();
const sessions = new Map<string, SessionRecord>();
let auditLog: ChainedAuditEntry[] = [];
let drawingSyncState: SyncState = createInitialSyncState();

const MAX_HOT_AUDIT_ENTRIES = 2000;
let lastKnownPersistedDisciplines = new Set<string>();

interface DrawingSyncMetaPayload {
  version: string;
  generatedAt: string;
  disciplines: DisciplineConfig[];
  suggestions: SyncState['suggestions'];
  lastScans: SyncState['lastScans'];
  exportHistory: SyncState['exportHistory'];
}

function persistRoles(): void {
  const list = Array.from(roleStore.values());
  storage.writeStructured('roles', list);
}

function persistUsers(): void {
  const list = Array.from(users.values());
  storage.writeStructured('users', list);
}

function persistDrawingSync(targetDisciplines?: string[]): void {
  const meta: DrawingSyncMetaPayload = {
    version: drawingSyncState.version,
    generatedAt: drawingSyncState.generatedAt,
    disciplines: drawingSyncState.disciplines,
    suggestions: drawingSyncState.suggestions,
    lastScans: drawingSyncState.lastScans,
    exportHistory: drawingSyncState.exportHistory,
  };
  storage.writeStructured('drawing_sync_meta', meta);

  const activeCodes = new Set(
    drawingSyncState.disciplines.map((d) => d.code.toUpperCase().replace(/[^A-Z0-9]/g, '')),
  );
  const rowsByCode = new Map<string, DrawingRow[]>();
  for (const row of drawingSyncState.rows) {
    const code = row.discipline.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) continue;
    const list = rowsByCode.get(code) || [];
    list.push(row);
    rowsByCode.set(code, list);
  }

  const codesToWrite = targetDisciplines && targetDisciplines.length > 0
    ? targetDisciplines.map((c) => c.toUpperCase().replace(/[^A-Z0-9]/g, '')).filter(Boolean)
    : Array.from(activeCodes);

  for (const code of codesToWrite) {
    if (activeCodes.has(code)) {
      storage.writeStructured(`drawing_rows_${code}`, rowsByCode.get(code) || []);
    }
  }

  // Delete orphaned row chunks when a discipline is removed
  for (const prevCode of lastKnownPersistedDisciplines) {
    if (!activeCodes.has(prevCode)) {
      storage.deleteStructured(`drawing_rows_${prevCode}`);
    }
  }
  lastKnownPersistedDisciplines = activeCodes;
}

let deferredAuditPendingFlush = false;

function archiveOverflowAuditEntries(): void {
  if (auditLog.length <= MAX_HOT_AUDIT_ENTRIES) return;
  const overflow = auditLog.slice(MAX_HOT_AUDIT_ENTRIES);
  if (overflow.length === 0) return;
  const archiveFile = storage.archiveAuditBatch(overflow);
  if (archiveFile) {
    auditLog.length = MAX_HOT_AUDIT_ENTRIES;
  }
}

function flushPendingAudit(): void {
  if (!deferredAuditPendingFlush || maintenanceLock.isWriteLocked()) return;
  try {
    archiveOverflowAuditEntries();
    storage.saveAuditEntries(auditLog);
    deferredAuditPendingFlush = false;
  } catch (err) {
    console.warn('[audit] Failed to flush deferred audit entries:', err instanceof Error ? err.message : err);
  }
}

function persistAudit(): void {
  if (maintenanceLock.isWriteLocked()) {
    deferredAuditPendingFlush = true;
    return;
  }
  storage.saveAuditEntries(auditLog);
  deferredAuditPendingFlush = false;
}

function recordAudit(
  username: string,
  module: string,
  action: string,
  result: 'ok' | 'denied' | 'error',
  detail: string,
): void {
  const prevEntry = auditLog.length > 0 ? auditLog[0] : null;
  const nextEntry = createChainedAuditEntry(prevEntry, {
    timestamp: new Date().toISOString(),
    username,
    module,
    action,
    result,
    detail,
  });
  auditLog.unshift(nextEntry);

  if (maintenanceLock.isWriteLocked()) {
    deferredAuditPendingFlush = true;
    return;
  }

  try {
    archiveOverflowAuditEntries();
    persistAudit();
  } catch (err) {
    console.warn('[audit] Failed to persist audit entry:', err instanceof Error ? err.message : err);
  }
}

function seedAccounts(): void {
  const isProduction = process.env.NODE_ENV === 'production';
  const configuredAdminPassword = (process.env.DEFAULT_ADMIN_PASSWORD || '').trim();

  if (isProduction && configuredAdminPassword.length < 12) {
    throw new Error(
      'Ở chế độ production (NODE_ENV=production), bắt buộc khai báo DEFAULT_ADMIN_PASSWORD tối thiểu 12 ký tự trước khi khởi tạo tài khoản quản trị mặc định.',
    );
  }

  const adminPassword = configuredAdminPassword || 'admin';
  if (!configuredAdminPassword) {
    console.warn(
      '[auth] CẢNH BÁO: đang dùng mật khẩu quản trị mặc định cho môi trường thử nghiệm. Hãy đặt DEFAULT_ADMIN_PASSWORD (>= 12 ký tự) trước khi chạy chính thức.',
    );
  }

  const adminCreds = createPasswordRecord(adminPassword);
  users.set('admin', {
    username: 'admin',
    fullName: 'Quản trị viên',
    email: 'admin@company.local',
    department: 'System Administration',
    role: 'admin',
    active: true,
    authProvider: 'local',
    salt: adminCreds.salt,
    passwordHash: adminCreds.passwordHash,
    hasPassword: adminCreds.hasPassword,
    createdAt: new Date().toISOString(),
    lastLoginAt: null,
  });

  if (!isProduction) {
    const guestCreds = createPasswordRecord('');
    users.set('guest', {
      username: 'guest',
      fullName: 'Tài khoản khách 1',
      email: 'guest@company.local',
      department: 'Guest Access',
      role: 'guest',
      active: true,
      authProvider: 'local',
      salt: guestCreds.salt,
      passwordHash: guestCreds.passwordHash,
      hasPassword: false,
      createdAt: new Date().toISOString(),
      lastLoginAt: null,
    });
  }

  persistUsers();
  recordAudit(
    'system',
    'auth',
    'seed_accounts',
    'ok',
    isProduction
      ? 'Khởi tạo tài khoản quản trị mặc định theo DEFAULT_ADMIN_PASSWORD (đã tắt tài khoản guest không mật khẩu).'
      : 'Khởi tạo 2 tài khoản kiểm thử: admin (Quản trị viên) và guest (Khách).',
  );
}

function hydrateStores(): void {
  const savedAudit = storage.loadAuditEntries();
  if (savedAudit.length > 0) {
    auditLog = savedAudit.sort((a, b) => b.seq - a.seq);
  }

  const savedRoles = storage.readStructured<RoleRecord[]>('roles');
  if (Array.isArray(savedRoles) && savedRoles.length > 0) {
    for (const item of savedRoles) {
      if (!item || typeof item.role !== 'string' || !ROLE_ID_PATTERN.test(item.role)) continue;
      if (item.role === 'admin') {
        roleStore.set('admin', {
          ...item,
          isSystem: true,
          locked: true,
          permissions: createFullPermissions(),
        });
      } else {
        roleStore.set(item.role, {
          role: item.role,
          labelVi: String(item.labelVi || item.role).slice(0, 60),
          labelEn: String(item.labelEn || item.labelVi || item.role).slice(0, 60),
          description: String(item.description || '').slice(0, 200),
          isSystem: isBuiltinRoleId(item.role),
          locked: false,
          permissions: normalizePermissionMatrix(item.permissions, {
            isAdminLocked: false,
            allowAdminModule: false,
          }),
        });
      }
    }
  } else {
    persistRoles();
  }

  const savedUsers = storage.readStructured<StoredUser[]>('users');
  if (Array.isArray(savedUsers) && savedUsers.length > 0) {
    for (const item of savedUsers) {
      if (!item || typeof item.username !== 'string' || !item.salt || !item.passwordHash) continue;
      users.set(item.username.toLowerCase(), item);
    }
  }
  if (users.size === 0) {
    seedAccounts();
  }

  const savedMeta = storage.readStructured<DrawingSyncMetaPayload>('drawing_sync_meta');
  if (savedMeta && Array.isArray(savedMeta.disciplines) && savedMeta.disciplines.length > 0) {
    const mergedRows: DrawingRow[] = [];
    const loadedCodes = new Set<string>();
    for (const disc of savedMeta.disciplines) {
      const code = disc.code.toUpperCase().replace(/[^A-Z0-9]/g, '');
      loadedCodes.add(code);
      const discRows = storage.readStructured<DrawingRow[]>(`drawing_rows_${code}`);
      if (Array.isArray(discRows)) {
        mergedRows.push(...discRows);
      }
    }
    drawingSyncState = {
      version: savedMeta.version || '2.0',
      generatedAt: savedMeta.generatedAt || new Date().toISOString(),
      disciplines: savedMeta.disciplines,
      rows: mergedRows,
      suggestions: Array.isArray(savedMeta.suggestions) ? savedMeta.suggestions : [],
      lastScans: Array.isArray(savedMeta.lastScans) ? savedMeta.lastScans : [],
      exportHistory: Array.isArray(savedMeta.exportHistory) ? savedMeta.exportHistory : [],
    };
    lastKnownPersistedDisciplines = loadedCodes;
  } else {
    persistDrawingSync();
  }
}

hydrateStores();

if (startupCanarySummary?.confirmedNoEncAuditNeeded) {
  recordAudit(
    'system',
    'storage_vault',
    'init_key_check_confirmed_no_enc',
    'ok',
    `Đã xác nhận một lần (CONFIRM_INIT_KEY_CHECK_WITHOUT_ENC=true) và tạo key_check.enc khi kho có ${startupCanarySummary.skippedNonEncryptedFiles} tệp thường và 0 tệp .enc. Cần gỡ cờ này ngay.`,
  );
}

function countUsersWithRole(roleId: RoleId): number {
  let count = 0;
  for (const user of users.values()) {
    if (user.role === roleId) count += 1;
  }
  return count;
}

function toPublicRoleRow(record: RoleRecord) {
  return {
    role: record.role,
    labelVi: record.labelVi,
    labelEn: record.labelEn,
    description: record.description,
    isSystem: record.isSystem,
    locked: record.locked,
    userCount: countUsersWithRole(record.role),
    permissions: clonePermissionMatrix(record.permissions),
  };
}

function listPublicRoles() {
  return Array.from(roleStore.values()).map(toPublicRoleRow);
}

function toPublicUser(user: StoredUser) {
  const roleMeta = roleStore.get(user.role);
  return {
    username: user.username,
    fullName: user.fullName,
    email: user.email,
    department: user.department,
    role: user.role,
    roleLabelVi: roleMeta?.labelVi ?? user.role,
    roleLabelEn: roleMeta?.labelEn ?? user.role,
    active: user.active,
    authProvider: user.authProvider,
    hasPassword: user.hasPassword,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

function getEffectivePermissions(role: RoleId): PermissionMatrix {
  const record = roleStore.get(role);
  if (!record) return createEmptyPermissions();
  return clonePermissionMatrix(record.permissions);
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
    return;
  }
  const session = sessions.get(token);
  if (!session || session.expiresAt < Date.now()) {
    if (session) sessions.delete(token);
    res.status(401).json({ error: 'Phiên đăng nhập đã hết hạn.' });
    return;
  }
  const user = users.get(session.username);
  if (!user || !user.active) {
    sessions.delete(token);
    res.status(403).json({ error: 'Tài khoản không khả dụng hoặc đã bị khóa.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

function requirePermission(
  moduleId: PermissionModuleId,
  featureId?: string,
  customError?: string,
) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
      return;
    }
    const perms = getEffectivePermissions(req.authUser.role);
    const allowed = featureId
      ? hasFeaturePermission(perms, moduleId, featureId)
      : hasModuleAccess(perms, moduleId);
    if (!allowed) {
      recordAudit(
        req.authUser.username,
        moduleId,
        featureId ? `denied:${featureId}` : 'access_denied',
        'denied',
        `Bị từ chối truy cập ${req.path} (thiếu quyền ${featureId ? `${moduleId}.${featureId}` : moduleId}).`,
      );
      res.status(403).json({
        error: customError || 'Tài khoản chưa được cấp quyền thực hiện thao tác này.',
      });
      return;
    }
    next();
  };
}

const requireAdminUsers = requirePermission(
  'admin_config',
  'manage_users',
  'Bạn không có quyền quản lý tài khoản.',
);
const requireAdminRoles = requirePermission(
  'admin_config',
  'manage_roles',
  'Bạn không có quyền quản lý phân quyền.',
);
const requireAdminAudit = requirePermission(
  'admin_config',
  'view_audit',
  'Bạn không có quyền xem nhật ký audit.',
);
const requireAdminStorage = requirePermission(
  'admin_config',
  'manage_settings',
  'Bạn không có quyền quản lý kho lưu trữ bảo mật và sao lưu.',
);
const requireSyncView = requirePermission(
  'server_drawing_sync',
  'view_tracking',
  'Tài khoản chưa được cấp quyền xem bảng theo dõi bản vẽ.',
);
const requireSyncReview = requirePermission(
  'server_drawing_sync',
  'review_rows',
  'Tài khoản chưa được cấp quyền duyệt/bỏ qua dòng bản vẽ.',
);
const requireSyncImport = requirePermission(
  'server_drawing_sync',
  'import_data',
  'Tài khoản chưa được cấp quyền nhập dữ liệu bản vẽ.',
);
const requireSyncExport = requirePermission(
  'server_drawing_sync',
  'export_data',
  'Tài khoản chưa được cấp quyền xuất báo cáo bản vẽ.',
);
const requireSyncRules = requirePermission(
  'server_drawing_sync',
  'manage_rules',
  'Tài khoản chưa được cấp quyền quản lý bộ luật tên bản vẽ.',
);
const requireSyncDisciplines = requirePermission(
  'server_drawing_sync',
  'manage_disciplines',
  'Tài khoản chưa được cấp quyền cấu hình bộ môn.',
);
const requireSyncLauncher = requirePermission(
  'server_drawing_sync',
  'download_launcher',
  'Tài khoản chưa được cấp quyền tải bộ quét Run_scan (.bat).',
);

function isValidRuleGroup(value: unknown): value is RuleGroup {
  return value === 'must_have' || value === 'include' || value === 'exclude' || value === 'uprev';
}

function isValidDrawingStatus(value: unknown): value is DrawingStatus {
  return value === 'active' || value === 'pending_review' || value === 'missing_folder' || value === 'ignored';
}

function isValidConflictMode(value: unknown): value is ExportConflictMode {
  return value === 'safe_rename' || value === 'report_only' || value === 'overwrite';
}

function mapPythonSnapshot(raw: Record<string, unknown>, fallback: SyncState): SyncState {
  const rawDiscs = Array.isArray(raw.disciplines) ? raw.disciplines : null;
  if (!rawDiscs || rawDiscs.length === 0) {
    throw new Error('File snapshot JSON thiếu danh sách bộ môn (disciplines).');
  }

  const disciplines: DisciplineConfig[] = rawDiscs.map((item) => {
    const d = item as Record<string, unknown>;
    const rawRules = Array.isArray(d.rules) ? d.rules : [];
    const code = String(d.code || '').toUpperCase().slice(0, 12);
    return {
      code,
      label: String(d.label || code),
      sourcePaths: Array.isArray(d.sourcePaths || d.source_paths)
        ? ((d.sourcePaths || d.source_paths) as unknown[]).map(String)
        : [],
      exportPath: String(d.exportPath ?? d.export_path ?? ''),
      extensions: Array.isArray(d.extensions) ? d.extensions.map((e) => String(e).toLowerCase().replace(/^\./, '')) : ['pdf'],
      issueFolderKeywords: Array.isArray(d.issueFolderKeywords || d.issue_folder_keywords)
        ? ((d.issueFolderKeywords || d.issue_folder_keywords) as unknown[]).map(String)
        : ['IFC'],
      drawingCodePrefix: String(d.drawingCodePrefix ?? d.drawing_code_prefix ?? ''),
      active: d.active !== false,
      sheetName: String(d.sheetName ?? d.sheet_name ?? `Files_${code}_Updating`),
      rules: rawRules.map((rr, idx) => {
        const r = rr as Record<string, unknown>;
        return {
          id: String(r.id || `${code.toLowerCase()}_imp_${idx}`),
          group: isValidRuleGroup(r.group) ? r.group : 'include',
          value: String(r.value || ''),
          isRegex: Boolean(r.isRegex ?? r.is_regex),
          enabled: r.enabled !== false,
          source: r.source === 'auto_approved' ? 'auto_approved' : 'manual',
          note: String(r.note || ''),
        };
      }),
    };
  });

  const rawRows = Array.isArray(raw.rows) ? raw.rows : [];
  const rows: DrawingRow[] = rawRows.map((rr, idx) => {
    const r = rr as Record<string, unknown>;
    const disc = String(r.discipline || '').toUpperCase();
    const cells = Array.isArray(r.cells) ? r.cells : [];
    return {
      id: String(r.id || `${disc.toLowerCase()}_row_${idx}`),
      discipline: disc,
      rowType: String(r.rowType ?? r.row_type ?? `${disc}_Drawing`),
      dwgCode: String(r.dwgCode ?? r.dwg_code ?? ''),
      folderName: String(r.folderName ?? r.folder_name ?? ''),
      displayName: String(r.displayName ?? r.display_name ?? r.folderName ?? r.folder_name ?? ''),
      status: isValidDrawingStatus(r.status) ? r.status : 'active',
      cells: resolveDrawingRowCells(
        cells.map((cc) => {
          const c = cc as Record<string, unknown>;
          return {
            key: String(c.key || ''),
            revNumber: Number(c.revNumber ?? c.rev_number ?? 1),
            slotLabel: String(c.slotLabel ?? c.slot_label ?? 'Rev01'),
            slotIndex: Number(c.slotIndex ?? c.slot_index ?? 0),
            date: String(c.date || ''),
            fullPath: String(c.fullPath ?? c.full_path ?? ''),
            fileName: String(c.fileName ?? c.file_name ?? ''),
            isUpRev: Boolean(c.isUpRev ?? c.is_uprev),
            isLatest: Boolean(c.isLatest ?? c.is_latest),
            sourceModifiedIso: String(c.sourceModifiedIso ?? c.source_modified_iso ?? ''),
            candidateCount:
              typeof (c.candidateCount ?? c.candidate_count) === 'number'
                ? Number(c.candidateCount ?? c.candidate_count)
                : undefined,
            mergedFromCount:
              typeof (c.mergedFromCount ?? c.merged_from_count) === 'number'
                ? Number(c.mergedFromCount ?? c.merged_from_count)
                : undefined,
            stampedOver:
              typeof (c.stampedOver ?? c.stamped_over) === 'boolean'
                ? Boolean(c.stampedOver ?? c.stamped_over)
                : undefined,
            overwrittenFileName:
              typeof (c.overwrittenFileName ?? c.overwritten_file_name) === 'string'
                ? String(c.overwrittenFileName ?? c.overwritten_file_name)
                : undefined,
            originLabel:
              typeof (c.originLabel ?? c.origin_label) === 'string'
                ? String(c.originLabel ?? c.origin_label)
                : undefined,
          };
        }),
      ),
      lastScannedAt: String(r.lastScannedAt ?? r.last_scanned_at ?? new Date().toISOString()),
      notes: String(r.notes || ''),
    };
  });

  // Always compute/refresh empirical naming habit profile for every imported discipline
  for (const disc of disciplines) {
    disc.namingProfile = buildDisciplineNamingProfile(
      rows.filter((r) => r.discipline.toUpperCase() === disc.code.toUpperCase()),
    );
  }

  const rawSugs = Array.isArray(raw.suggestions) ? raw.suggestions : [];
  const sugByKey = new Map<
    string,
    {
      id: string;
      discipline: string;
      group: RuleGroup;
      pattern: string;
      isRegex: boolean;
      frequency: number;
      maxVariantFreq: number;
      samples: string[];
      reason: string;
      status: 'pending' | 'accepted' | 'rejected';
    }
  >();
  const usedIds = new Set<string>();

  rawSugs.forEach((ss, idx) => {
    const s = ss as Record<string, unknown>;
    const discipline = String(s.discipline || 'ELE').toUpperCase();
    const group: RuleGroup = isValidRuleGroup(s.group) ? s.group : 'include';
    const pattern = String(s.pattern || '');
    const freq = Number(s.frequency || 0);
    const samples = Array.isArray(s.samples) ? s.samples.map(String) : [];
    const baseId = String(s.id || `sug_imp_${idx}`);
    const status = (s.status === 'accepted' || s.status === 'rejected' ? s.status : 'pending') as
      | 'pending'
      | 'accepted'
      | 'rejected';

    // Python analyzer can emit multiple casing variants with the same hash id (e.g. Up-rev / UP-REV).
    const dedupKey = `${discipline}:${group}:${normalizeAlnum(pattern) || baseId}`;
    const existing = sugByKey.get(dedupKey);
    if (existing) {
      existing.frequency += freq;
      if (freq > existing.maxVariantFreq) {
        existing.pattern = pattern;
        existing.maxVariantFreq = freq;
      }
      for (const sample of samples) {
        if (existing.samples.length >= 3) break;
        if (!existing.samples.includes(sample)) existing.samples.push(sample);
      }
      if (status === 'accepted') existing.status = 'accepted';
      return;
    }

    let uniqueId = baseId;
    let suffix = 1;
    while (usedIds.has(uniqueId)) {
      suffix += 1;
      uniqueId = `${baseId}_${suffix}`;
    }
    usedIds.add(uniqueId);

    sugByKey.set(dedupKey, {
      id: uniqueId,
      discipline,
      group,
      pattern,
      isRegex: Boolean(s.isRegex ?? s.is_regex),
      frequency: freq,
      maxVariantFreq: freq,
      samples: samples.slice(0, 3),
      reason: String(s.reason || ''),
      status,
    });
  });

  const suggestions = Array.from(sugByKey.values()).map(({ maxVariantFreq: _ignored, ...rest }) => rest);

  const rawLastScans = Array.isArray(raw.lastScans ?? raw.last_scans)
    ? ((raw.lastScans ?? raw.last_scans) as unknown[])
    : null;
  const lastScans = rawLastScans
    ? rawLastScans.map((ls) => {
        const entry = ls as Record<string, unknown>;
        return {
          discipline: String(entry.discipline || '').toUpperCase(),
          scannedAt: String(entry.scannedAt ?? entry.scanned_at ?? new Date().toISOString()),
          totalFolders: Number(entry.totalFolders ?? entry.total_folders ?? 0),
          totalFiles: Number(entry.totalFiles ?? entry.total_files ?? 0),
          updatedCells: Number(entry.updatedCells ?? entry.updated_cells ?? 0),
          newPendingRows: Number(entry.newPendingRows ?? entry.new_pending_rows ?? 0),
          missingFolders: Number(entry.missingFolders ?? entry.missing_folders ?? 0),
          skippedExcluded: Number(entry.skippedExcluded ?? entry.skipped_excluded ?? 0),
          longPathsHandled: Number(entry.longPathsHandled ?? entry.long_paths_handled ?? 0),
          elapsedMs: Number(entry.elapsedMs ?? entry.elapsed_ms ?? 0),
          unreachableRoots: Array.isArray(entry.unreachableRoots ?? entry.unreachable_roots)
            ? ((entry.unreachableRoots ?? entry.unreachable_roots) as unknown[]).map(String)
            : [],
        };
      })
    : fallback.lastScans;

  const isSingleDiscipline = disciplines.length === 1;
  if (isSingleDiscipline) {
    const targetCode = disciplines[0].code.toUpperCase();
    const mergedDisciplines = [
      ...fallback.disciplines.filter((d) => d.code.toUpperCase() !== targetCode),
      disciplines[0],
    ];
    const mergedRows = [
      ...fallback.rows.filter((r) => r.discipline.toUpperCase() !== targetCode),
      ...rows,
    ];
    const mergedSuggestions = [
      ...fallback.suggestions.filter((s) => s.discipline.toUpperCase() !== targetCode),
      ...suggestions,
    ];
    const incomingScans = rawLastScans ? lastScans : [];
    const mergedLastScans = [
      ...fallback.lastScans.filter((ls) => ls.discipline.toUpperCase() !== targetCode),
      ...incomingScans,
    ];

    return {
      version: String(raw.version || '2.0'),
      generatedAt: String(raw.generatedAt ?? raw.generated_at ?? new Date().toISOString()),
      disciplines: mergedDisciplines,
      rows: mergedRows,
      suggestions: mergedSuggestions,
      lastScans: mergedLastScans,
      exportHistory: fallback.exportHistory,
    };
  }

  return {
    version: String(raw.version || '2.0'),
    generatedAt: String(raw.generatedAt ?? raw.generated_at ?? new Date().toISOString()),
    disciplines,
    rows,
    suggestions,
    lastScans,
    exportHistory: fallback.exportHistory,
  };
}

function createSession(username: string, runtimeMode: 'intranet' | 'desktop'): string {
  const token = randomBytes(32).toString('hex');
  sessions.set(token, {
    username,
    runtimeMode,
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return token;
}

function countActiveAdmins(): number {
  let total = 0;
  for (const user of users.values()) {
    if (user.role === 'admin' && user.active) total += 1;
  }
  return total;
}

function isValidRole(value: unknown): value is RoleId {
  return typeof value === 'string' && roleStore.has(value);
}

function isValidRuntimeMode(value: unknown): value is 'intranet' | 'desktop' {
  return value === 'intranet' || value === 'desktop';
}

function createRateLimiter(maxHits: number, windowMs: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      if (buckets.size > 500) {
        for (const [k, v] of buckets.entries()) {
          if (v.resetAt <= now) buckets.delete(k);
        }
      }
      next();
      return;
    }
    if (existing.count >= maxHits) {
      res.status(429).json({
        error: 'Quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau ít phút.',
      });
      return;
    }
    existing.count += 1;
    next();
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  const loginRateLimit = createRateLimiter(25, 5 * 60 * 1000);
  const backupRateLimit = createRateLimiter(12, 5 * 60 * 1000);
  const vaultDownloadRateLimit = createRateLimiter(60, 60 * 1000);

  const WRITE_LOCK_EXEMPT_PATHS = new Set([
    '/api/auth/logout',
    '/api/admin/storage/write-lock/acquire',
    '/api/admin/storage/write-lock/renew',
    '/api/admin/storage/write-lock/release',
    '/api/admin/storage/backup-status',
  ]);
  const WRITE_LOCK_GET_PATTERNS = [
    /^\/api\/admin\/vault\/files\/[^/]+\/download$/,
    /^\/api\/drawing-sync\/excel\/export$/,
    /^\/api\/drawing-sync\/disciplines\/[^/]+\/launcher$/,
    /^\/api\/admin\/storage\/restic-script$/,
  ];
  const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

  app.use('/api', (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');

    const fullApiPath = req.baseUrl + req.path;
    const isDiskWritingGet =
      req.method === 'GET' && WRITE_LOCK_GET_PATTERNS.some((pattern) => pattern.test(fullApiPath));
    const requiresWriteSlot =
      (MUTATING_METHODS.has(req.method) && !WRITE_LOCK_EXEMPT_PATHS.has(fullApiPath)) ||
      isDiskWritingGet;

    if (requiresWriteSlot) {
      if (!maintenanceLock.beginWrite()) {
        res.status(503).json({
          error: 'Kho dữ liệu đang tạm khóa ghi để sao lưu 3-2-1. Vui lòng thử lại sau ít phút.',
          writeLock: maintenanceLock.getStatus(),
        });
        return;
      }
      flushPendingAudit();
      let released = false;
      const releaseSlot = () => {
        if (released) return;
        released = true;
        maintenanceLock.endWrite();
      };
      res.once('finish', releaseSlot);
      res.once('close', releaseSlot);
    }

    next();
  });

  function requireAdminOrBackupToken(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
    const rawBackupToken = typeof req.headers['x-backup-token'] === 'string' ? req.headers['x-backup-token'] : '';
    if (rawBackupToken) {
      if (verifyBackupToken(rawBackupToken)) {
        (req as AuthenticatedRequest & { backupActor?: string; isBackupTokenAuth?: boolean }).backupActor = 'restic_backup_token';
        (req as AuthenticatedRequest & { isBackupTokenAuth?: boolean }).isBackupTokenAuth = true;
        next();
        return;
      }
      recordAudit('backup_token', 'storage_vault', 'backup_auth_denied', 'denied', `Từ chối X-Backup-Token không hợp lệ tại ${req.path}.`);
      res.status(401).json({ error: 'Token sao lưu (X-Backup-Token) không hợp lệ hoặc chưa cấu hình BACKUP_LOCK_TOKEN.' });
      return;
    }
    requireAuth(req, res, () => {
      requireAdminStorage(req, res, () => {
        (req as AuthenticatedRequest & { backupActor?: string; isBackupTokenAuth?: boolean }).backupActor = req.authUser?.username || 'admin';
        (req as AuthenticatedRequest & { isBackupTokenAuth?: boolean }).isBackupTokenAuth = false;
        next();
      });
    });
  }

  const smallJson = express.json({ limit: '256kb' });
  const largeJsonRoutes = new Set([
    '/api/drawing-sync/scan',
    '/api/drawing-sync/analyze',
    '/api/drawing-sync/snapshot/import',
  ]);
  const rawBodyRoutes = new Set([
    '/api/drawing-sync/excel/import',
    '/api/admin/vault/files',
    '/api/admin/storage/backup/restore',
  ]);
  app.use((req, res, next) => {
    if (largeJsonRoutes.has(req.path) || rawBodyRoutes.has(req.path)) {
      next();
      return;
    }
    smallJson(req, res, next);
  });

  app.get('/api/auth/google/status', (_req, res) => {
    res.json({
      enabled: false,
      status: 'coming_soon',
      message: 'Đăng nhập Google đang để trống và sẽ được tích hợp ở bước sau.',
    });
  });

  app.post('/api/auth/login', loginRateLimit, (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const runtimeMode: 'intranet' | 'desktop' = isValidRuntimeMode(req.body?.runtimeMode)
      ? req.body.runtimeMode
      : 'intranet';

    if (!rawUsername) {
      res.status(400).json({ error: 'Vui lòng nhập tên tài khoản.' });
      return;
    }

    const user = users.get(rawUsername);
    if (!user || !verifyPassword(password, user)) {
      recordAudit(rawUsername || 'unknown', 'auth', 'login_failed', 'denied', 'Sai tài khoản hoặc mật khẩu.');
      res.status(401).json({ error: 'Tài khoản hoặc mật khẩu không chính xác.' });
      return;
    }

    if (!user.active) {
      recordAudit(user.username, 'auth', 'login_blocked', 'denied', 'Tài khoản đang bị khóa.');
      res.status(403).json({ error: 'Tài khoản này đã bị quản trị viên khóa.' });
      return;
    }

    user.lastLoginAt = new Date().toISOString();
    persistUsers();
    const token = createSession(user.username, runtimeMode);
    recordAudit(user.username, 'auth', 'login', 'ok', `Đăng nhập thành công (${runtimeMode}).`);

    res.json({
      token,
      runtimeMode,
      user: toPublicUser(user),
      permissions: getEffectivePermissions(user.role),
    });
  });

  app.post('/api/auth/register', (req, res) => {
    const rawUsername = typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 80) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 120) : '';
    const department = typeof req.body?.department === 'string' ? req.body.department.trim().slice(0, 80) : '';
    const runtimeMode: 'intranet' | 'desktop' = isValidRuntimeMode(req.body?.runtimeMode)
      ? req.body.runtimeMode
      : 'intranet';

    if (!rawUsername) {
      res.status(400).json({ error: 'Vui lòng nhập tên tài khoản.' });
      return;
    }
    if (!USERNAME_PATTERN.test(rawUsername)) {
      res.status(400).json({
        error: 'Tên tài khoản cần 3–64 ký tự không dấu, không chứa khoảng trắng (cho phép chữ, số, . _ - @).',
      });
      return;
    }
    if (users.has(rawUsername)) {
      res.status(409).json({ error: 'Tên tài khoản này đã tồn tại. Hãy chọn tên khác hoặc chuyển sang tab Đăng nhập.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Mật khẩu đăng ký mới cần tối thiểu 6 ký tự.' });
      return;
    }

    const creds = createPasswordRecord(password);
    const newUser: StoredUser = {
      username: rawUsername,
      fullName: fullName || rawUsername,
      email,
      department: department || 'Khách / Chưa phân bổ',
      role: 'guest',
      active: true,
      authProvider: 'local',
      salt: creds.salt,
      passwordHash: creds.passwordHash,
      hasPassword: true,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };

    users.set(rawUsername, newUser);
    persistUsers();
    const token = createSession(rawUsername, runtimeMode);
    recordAudit(rawUsername, 'auth', 'register', 'ok', 'Đăng ký tài khoản truyền thống (quyền mặc định: Khách).');

    res.status(201).json({
      token,
      runtimeMode,
      user: toPublicUser(newUser),
      permissions: getEffectivePermissions(newUser.role),
    });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) {
      const session = sessions.get(token);
      if (session) {
        sessions.delete(token);
        recordAudit(session.username, 'auth', 'logout', 'ok', 'Đăng xuất phiên làm việc.');
      }
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const session = req.authToken ? sessions.get(req.authToken) : undefined;
    res.json({
      runtimeMode: session?.runtimeMode ?? 'intranet',
      user: toPublicUser(user),
      permissions: getEffectivePermissions(user.role),
    });
  });

  app.patch('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim().slice(0, 80) : user.fullName;
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().slice(0, 120) : user.email;
    const department = typeof req.body?.department === 'string' ? req.body.department.trim().slice(0, 80) : user.department;

    user.fullName = fullName || user.username;
    user.email = email;
    user.department = department;
    persistUsers();

    recordAudit(user.username, 'account', 'update_profile', 'ok', 'Cập nhật thông tin hồ sơ cá nhân.');
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.authUser!;
    const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

    if (user.hasPassword && !verifyPassword(currentPassword, user)) {
      recordAudit(user.username, 'account', 'change_password_failed', 'denied', 'Mật khẩu hiện tại không đúng.');
      res.status(400).json({ error: 'Mật khẩu hiện tại không chính xác.' });
      return;
    }
    if (!user.hasPassword && currentPassword.length > 0 && !verifyPassword(currentPassword, user)) {
      res.status(400).json({ error: 'Mật khẩu hiện tại không chính xác.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'Mật khẩu mới cần tối thiểu 6 ký tự.' });
      return;
    }

    const nextCreds = createPasswordRecord(newPassword);
    user.salt = nextCreds.salt;
    user.passwordHash = nextCreds.passwordHash;
    user.hasPassword = true;
    persistUsers();

    recordAudit(user.username, 'account', 'change_password', 'ok', 'Đổi mật khẩu thành công.');
    res.json({ ok: true, user: toPublicUser(user) });
  });

  app.get('/api/admin/roles', requireAuth, requireAdminRoles, (_req, res) => {
    res.json({ roles: listPublicRoles() });
  });

  app.post('/api/admin/roles', requireAuth, requireAdminRoles, (req: AuthenticatedRequest, res) => {
    const rawCode = typeof req.body?.role === 'string' ? req.body.role.trim().toLowerCase() : '';
    const labelVi = typeof req.body?.labelVi === 'string' ? req.body.labelVi.trim().slice(0, 60) : '';
    const labelEn = typeof req.body?.labelEn === 'string' ? req.body.labelEn.trim().slice(0, 60) : '';
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim().slice(0, 200) : '';
    const cloneFromRole = typeof req.body?.cloneFromRole === 'string' ? req.body.cloneFromRole.trim() : '';

    if (!ROLE_ID_PATTERN.test(rawCode)) {
      res.status(400).json({
        error: 'Mã vai trò cần 2–32 ký tự chữ thường, số hoặc dấu gạch dưới (ví dụ: lead_ei).',
      });
      return;
    }
    if (roleStore.has(rawCode)) {
      res.status(409).json({ error: `Mã vai trò "${rawCode}" đã tồn tại.` });
      return;
    }
    if (!labelVi) {
      res.status(400).json({ error: 'Vui lòng nhập tên hiển thị cho vai trò.' });
      return;
    }

    const sourceRole = cloneFromRole ? roleStore.get(cloneFromRole) : undefined;
    const initialPermissions = sourceRole
      ? normalizePermissionMatrix(sourceRole.permissions, { allowAdminModule: false })
      : createEmptyPermissions();

    const record: RoleRecord = {
      role: rawCode,
      labelVi,
      labelEn: labelEn || labelVi,
      description: description || 'Vai trò tùy chỉnh do Quản trị viên tạo.',
      isSystem: false,
      locked: false,
      permissions: initialPermissions,
    };
    roleStore.set(rawCode, record);
    persistRoles();
    recordAudit(
      req.authUser!.username,
      'admin_config',
      'create_role',
      'ok',
      `Tạo vai trò tùy chỉnh "${rawCode}" (${labelVi})${sourceRole ? `, sao chép từ ${sourceRole.role}` : ''}.`,
    );
    res.status(201).json({ role: toPublicRoleRow(record), roles: listPublicRoles() });
  });

  app.patch('/api/admin/roles/:roleId', requireAuth, requireAdminRoles, (req: AuthenticatedRequest, res) => {
    const roleId = String(req.params.roleId || '').trim().toLowerCase();
    const record = roleStore.get(roleId);
    if (!record) {
      res.status(404).json({ error: 'Không tìm thấy vai trò.' });
      return;
    }
    if (record.locked) {
      res.status(400).json({ error: 'Không thể chỉnh sửa vai trò Quản trị viên mặc định.' });
      return;
    }
    if (typeof req.body?.labelVi === 'string' && req.body.labelVi.trim()) {
      record.labelVi = req.body.labelVi.trim().slice(0, 60);
    }
    if (typeof req.body?.labelEn === 'string' && req.body.labelEn.trim()) {
      record.labelEn = req.body.labelEn.trim().slice(0, 60);
    }
    if (typeof req.body?.description === 'string') {
      record.description = req.body.description.trim().slice(0, 200);
    }
    persistRoles();
    recordAudit(
      req.authUser!.username,
      'admin_config',
      'update_role_meta',
      'ok',
      `Cập nhật thông tin vai trò "${roleId}" (${record.labelVi}).`,
    );
    res.json({ role: toPublicRoleRow(record), roles: listPublicRoles() });
  });

  app.delete('/api/admin/roles/:roleId', requireAuth, requireAdminRoles, (req: AuthenticatedRequest, res) => {
    const roleId = String(req.params.roleId || '').trim().toLowerCase();
    const record = roleStore.get(roleId);
    if (!record) {
      res.status(404).json({ error: 'Không tìm thấy vai trò.' });
      return;
    }
    if (record.isSystem || isBuiltinRoleId(roleId)) {
      res.status(400).json({ error: 'Không thể xóa 3 vai trò gốc của hệ thống.' });
      return;
    }
    const assigned = countUsersWithRole(roleId);
    if (assigned > 0) {
      res.status(400).json({
        error: `Vai trò đang được gán cho ${assigned} tài khoản. Hãy chuyển các tài khoản đó sang vai trò khác trước khi xóa.`,
      });
      return;
    }
    roleStore.delete(roleId);
    persistRoles();
    recordAudit(
      req.authUser!.username,
      'admin_config',
      'delete_role',
      'ok',
      `Đã xóa vai trò tùy chỉnh "${roleId}" (${record.labelVi}).`,
    );
    res.json({ ok: true, roles: listPublicRoles() });
  });

  app.put('/api/admin/roles', requireAuth, requireAdminRoles, (req: AuthenticatedRequest, res) => {
    const incomingRoles = Array.isArray(req.body?.roles) ? req.body.roles : null;
    if (!incomingRoles) {
      res.status(400).json({ error: 'Dữ liệu phân quyền không hợp lệ.' });
      return;
    }

    for (const item of incomingRoles) {
      const role = typeof item?.role === 'string' ? item.role : '';
      const perms = item?.permissions;
      const record = roleStore.get(role);
      if (!record || !perms || typeof perms !== 'object') continue;
      if (record.locked) {
        record.permissions = createFullPermissions();
        continue;
      }
      record.permissions = normalizePermissionMatrix(perms, {
        isAdminLocked: false,
        allowAdminModule: false,
      });
    }

    persistRoles();
    recordAudit(
      req.authUser!.username,
      'admin_config',
      'update_roles',
      'ok',
      'Cập nhật ma trận phân quyền 2 tầng theo vai trò.',
    );
    res.json({ roles: listPublicRoles() });
  });

  app.get('/api/admin/users', requireAuth, requireAdminUsers, (_req, res) => {
    const list = Array.from(users.values()).map(toPublicUser);
    res.json({ users: list, roles: listPublicRoles() });
  });

  app.patch('/api/admin/users/:username', requireAuth, requireAdminUsers, (req: AuthenticatedRequest, res) => {
    const targetKey = String(req.params.username || '').trim().toLowerCase();
    const target = users.get(targetKey);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }

    const nextRole = req.body?.role;
    const nextActive = req.body?.active;

    if (nextRole !== undefined) {
      if (!isValidRole(nextRole)) {
        res.status(400).json({ error: 'Vai trò không hợp lệ.' });
        return;
      }
      if (target.role === 'admin' && nextRole !== 'admin' && countActiveAdmins() <= 1) {
        res.status(400).json({ error: 'Không thể hạ quyền tài khoản Quản trị viên hoạt động cuối cùng.' });
        return;
      }
      target.role = nextRole;
    }

    if (nextActive !== undefined) {
      if (typeof nextActive !== 'boolean') {
        res.status(400).json({ error: 'Trạng thái kích hoạt không hợp lệ.' });
        return;
      }
      if (target.role === 'admin' && !nextActive && countActiveAdmins() <= 1) {
        res.status(400).json({ error: 'Không thể khóa tài khoản Quản trị viên hoạt động cuối cùng.' });
        return;
      }
      target.active = nextActive;
      if (!nextActive) {
        for (const [token, session] of sessions.entries()) {
          if (session.username === target.username) sessions.delete(token);
        }
      }
    }

    persistUsers();
    recordAudit(
      req.authUser!.username,
      'admin_config',
      'update_user',
      'ok',
      `Cập nhật ${target.username}: role=${target.role}, active=${target.active}.`,
    );
    res.json({ user: toPublicUser(target) });
  });

  app.delete('/api/admin/users/:username', requireAuth, requireAdminUsers, (req: AuthenticatedRequest, res) => {
    const targetKey = String(req.params.username || '').trim().toLowerCase();
    const target = users.get(targetKey);
    if (!target) {
      res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
      return;
    }
    if (target.username === req.authUser!.username) {
      res.status(400).json({ error: 'Không thể tự xóa tài khoản đang đăng nhập.' });
      return;
    }
    if (target.role === 'admin' && target.active && countActiveAdmins() <= 1) {
      res.status(400).json({ error: 'Không thể xóa tài khoản Quản trị viên hoạt động cuối cùng.' });
      return;
    }

    for (const [token, session] of sessions.entries()) {
      if (session.username === target.username) sessions.delete(token);
    }
    users.delete(targetKey);
    persistUsers();

    recordAudit(
      req.authUser!.username,
      'admin_config',
      'delete_user',
      'ok',
      `Đã xóa tài khoản ${target.username}.`,
    );
    res.json({ ok: true, username: target.username });
  });

  app.get('/api/admin/audit', requireAuth, requireAdminAudit, (req, res) => {
    const query = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const entries = query
      ? auditLog.filter(
          (entry) =>
            entry.username.toLowerCase().includes(query) ||
            entry.module.toLowerCase().includes(query) ||
            entry.action.toLowerCase().includes(query) ||
            entry.detail.toLowerCase().includes(query),
        )
      : auditLog;
    const chainReport = storage.verifyAuditChain(auditLog);
    res.json({ entries, integrity: chainReport });
  });

  // =====================================================================
  // Encrypted 3-Tier Storage, Binary Vault & Backup/Restore APIs (Admin)
  // =====================================================================
  app.get('/api/admin/storage/status', requireAuth, requireAdminStorage, (_req, res) => {
    res.json({
      stats: storage.getStats(auditLog.length),
      integrity: storage.verifyAuditChain(auditLog),
      writeLock: maintenanceLock.getStatus(),
    });
  });

  app.post('/api/admin/storage/vault/verify-all', backupRateLimit, requireAuth, requireAdminStorage, (req: AuthenticatedRequest, res) => {
    const report = storage.verifyAllVaultFiles();
    recordAudit(
      req.authUser!.username,
      'storage_vault',
      'verify_all_vault_files',
      report.ok ? 'ok' : 'error',
      `Kiểm tra toàn vẹn kho: ${report.checkedEncryptedCount} tệp .enc, bỏ qua ${report.skippedNonEncryptedCount} tệp thường, lỗi=${report.failedFiles.length}.`,
    );
    res.json({ report });
  });

  app.get('/api/admin/storage/write-lock', requireAuth, requireAdminStorage, (_req, res) => {
    res.json({ writeLock: maintenanceLock.getStatus() });
  });

  app.post('/api/admin/storage/write-lock/acquire', requireAdminOrBackupToken, async (req: AuthenticatedRequest, res) => {
    const actor = (req as AuthenticatedRequest & { backupActor?: string }).backupActor || 'backup';
    const result = await maintenanceLock.acquire({
      ttlSeconds: req.body?.ttlSeconds,
      reason: req.body?.reason,
      actor,
      drainTimeoutMs: req.body?.drainTimeoutMs,
    });
    if (!result.ok) {
      res.status(result.code === 'already_locked' ? 409 : 503).json({
        error: result.error,
        code: result.code,
        writeLock: result.status,
      });
      return;
    }
    recordAudit(
      actor,
      'storage_vault',
      'write_lock_acquire',
      'ok',
      `Tạm khóa ghi kho để sao lưu (TTL ${result.status.ttlSeconds}s, lý do: ${result.status.reason}).`,
    );
    res.json({ ok: true, lockId: result.lockId, writeLock: result.status });
  });

  app.post('/api/admin/storage/write-lock/renew', requireAdminOrBackupToken, (req: AuthenticatedRequest, res) => {
    const lockId = typeof req.body?.lockId === 'string' ? req.body.lockId : '';
    const result = maintenanceLock.renew({
      lockId,
      ttlSeconds: req.body?.ttlSeconds,
    });
    if (!result.ok) {
      const actor = (req as AuthenticatedRequest & { backupActor?: string }).backupActor || 'backup';
      recordAudit(actor, 'storage_vault', 'write_lock_renew_failed', 'error', result.error);
      res.status(409).json({
        error: result.error,
        code: result.code,
        writeLock: result.status,
      });
      return;
    }
    res.json({ ok: true, writeLock: result.status });
  });

  app.post('/api/admin/storage/write-lock/release', requireAdminOrBackupToken, (req: AuthenticatedRequest, res) => {
    const isBackupTokenAuth = Boolean((req as AuthenticatedRequest & { isBackupTokenAuth?: boolean }).isBackupTokenAuth);
    const actor = (req as AuthenticatedRequest & { backupActor?: string }).backupActor || 'backup';
    const lockId = typeof req.body?.lockId === 'string' ? req.body.lockId : '';
    const forceAdmin = !isBackupTokenAuth && req.body?.forceAdmin === true;
    const result = maintenanceLock.release({ lockId, forceAdmin });
    if (!result.ok) {
      res.status(409).json({
        error: result.error,
        code: result.code,
        writeLock: result.status,
      });
      return;
    }
    flushPendingAudit();
    recordAudit(
      actor,
      'storage_vault',
      'write_lock_release',
      result.expiredBeforeRelease ? 'error' : 'ok',
      result.expiredBeforeRelease
        ? 'Khóa ghi đã tự hết hạn trước khi script yêu cầu mở — cần đánh dấu bản sao lưu KHÔNG đạt.'
        : 'Đã mở khóa ghi tạm sau khi hoàn tất chặng sao lưu.',
    );
    res.json({
      ok: true,
      expiredBeforeRelease: result.expiredBeforeRelease,
      writeLock: result.status,
    });
  });

  app.post('/api/admin/storage/backup-status', requireAdminOrBackupToken, (req: AuthenticatedRequest, res) => {
    const actor = (req as AuthenticatedRequest & { backupActor?: string }).backupActor || 'backup';
    const status = req.body?.status === 'ok' ? 'ok' : 'error';
    const detail = typeof req.body?.detail === 'string' ? req.body.detail : '';
    const snapshotId = typeof req.body?.snapshotId === 'string' ? req.body.snapshotId : null;
    const target = typeof req.body?.target === 'string' ? req.body.target : null;
    const backupHealth = storage.recordBackupOutcome({
      status,
      detail,
      snapshotId,
      target,
    });
    recordAudit(
      actor,
      'storage_vault',
      status === 'ok' ? 'restic_backup_ok' : 'restic_backup_failed',
      status,
      detail || (status === 'ok' ? 'Sao lưu restic thành công.' : 'Sao lưu restic thất bại.'),
    );
    res.json({ ok: true, backupHealth });
  });

  app.get('/api/admin/storage/restic-script', requireAuth, requireAdminStorage, (req: AuthenticatedRequest, res) => {
    const rawPlatform = String(req.query.platform || 'linux').toLowerCase();
    const rawMode = String(req.query.mode || 'backup').toLowerCase();
    const platform: ResticScriptPlatform = rawPlatform === 'windows' ? 'windows' : 'linux';
    const mode: ResticScriptMode = rawMode === 'restore' ? 'restore' : 'backup';
    const { filename, contentType, content } = buildResticScript(platform, mode);
    recordAudit(
      req.authUser!.username,
      'storage_vault',
      'download_restic_script',
      'ok',
      `Tải script restic (${platform}/${mode}): ${filename}.`,
    );
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(Buffer.from(content, 'utf8'));
  });

  app.get('/api/admin/storage/audit/verify', requireAuth, requireAdminAudit, (_req, res) => {
    res.json({ integrity: storage.verifyAuditChain(auditLog) });
  });

  app.post('/api/admin/storage/audit/rotate', requireAuth, requireAdminStorage, (req: AuthenticatedRequest, res) => {
    const rawDays = Number(req.body?.maxAgeDays);
    const maxAgeDays = Number.isFinite(rawDays) && rawDays >= 1 ? Math.min(3650, Math.floor(rawDays)) : 90;
    try {
      const result = storage.rotateAuditEntries(maxAgeDays);
      auditLog = storage.loadAuditEntries().sort((a, b) => b.seq - a.seq);
      recordAudit(
        req.authUser!.username,
        'admin_config',
        'rotate_audit',
        'ok',
        result.archivedCount > 0
          ? `Đóng gói nén & mã hóa ${result.archivedCount} bản ghi audit cũ hơn ${maxAgeDays} ngày.`
          : `Chưa có bản ghi audit nào cũ hơn ${maxAgeDays} ngày để lưu trữ lạnh.`,
      );
      res.json({
        result,
        stats: storage.getStats(auditLog.length),
        integrity: storage.verifyAuditChain(auditLog),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Không thể xoay vòng nhật ký.' });
    }
  });

  app.get('/api/admin/vault/files', requireAuth, requireAdminStorage, (req, res) => {
    const moduleFilter = typeof req.query.module === 'string' ? req.query.module.trim() : undefined;
    const categoryRaw = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const validCategories = new Set<VaultFileCategory>(['pdf', 'excel', 'snapshot', 'template', 'other']);
    const category = validCategories.has(categoryRaw as VaultFileCategory)
      ? (categoryRaw as VaultFileCategory)
      : undefined;
    const files = storage.listVaultFiles({
      module: moduleFilter || undefined,
      category,
    });
    res.json({ files });
  });

  app.post(
    '/api/admin/vault/files',
    express.raw({ type: 'application/octet-stream', limit: MAX_VAULT_UPLOAD_BYTES }),
    requireAuth,
    requireAdminStorage,
    (req: AuthenticatedRequest, res) => {
      try {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'Chưa nhận được nội dung tệp tải lên.' });
          return;
        }
        const rawHeaderName = String(req.headers['x-vault-filename'] || 'upload.bin');
        let originalName = rawHeaderName;
        try {
          originalName = decodeURIComponent(rawHeaderName);
        } catch {
          originalName = rawHeaderName;
        }
        const moduleName = String(req.headers['x-vault-module'] || 'general').trim();
        const discipline = String(req.headers['x-vault-discipline'] || '').trim() || undefined;
        const rawCategory = String(req.headers['x-vault-category'] || 'other').trim().toLowerCase();
        const allowedCategories = new Set<VaultFileCategory>(['pdf', 'excel', 'snapshot', 'template', 'other']);
        const category: VaultFileCategory = allowedCategories.has(rawCategory as VaultFileCategory)
          ? (rawCategory as VaultFileCategory)
          : 'other';

        const meta = storage.putVaultFile({
          buffer: req.body,
          originalName,
          mimeType: String(req.headers['x-vault-mime'] || 'application/octet-stream'),
          category,
          module: moduleName,
          discipline,
          uploadedBy: req.authUser!.username,
        });
        recordAudit(
          req.authUser!.username,
          'storage_vault',
          'upload_file',
          'ok',
          `Mã hóa AES-256-GCM và lưu tệp "${meta.originalName}" (${meta.sizeBytes} bytes, kho ${meta.category}).`,
        );
        res.status(201).json({ file: meta, stats: storage.getStats(auditLog.length) });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Không thể lưu tệp vào kho mã hóa.' });
      }
    },
  );

  app.get(
    '/api/admin/vault/files/:id/download',
    vaultDownloadRateLimit,
    requireAuth,
    requireAdminStorage,
    (req: AuthenticatedRequest, res) => {
      try {
        const result = storage.readVaultFile(String(req.params.id || ''));
        if (!result) {
          res.status(404).json({ error: 'Không tìm thấy tệp trong kho lưu trữ.' });
          return;
        }
        recordAudit(
          req.authUser!.username,
          'storage_vault',
          'download_file',
          'ok',
          `Giải mã & tải tệp "${result.meta.originalName}" (${result.meta.sizeBytes} bytes).`,
        );
        const encoded = encodeURIComponent(result.meta.originalName);
        res.setHeader('Content-Type', result.meta.mimeType || 'application/octet-stream');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${result.meta.originalName.replace(/[^\x20-\x7E]/g, '_')}"; filename*=UTF-8''${encoded}`,
        );
        res.send(result.buffer);
      } catch (err) {
        if (err instanceof VaultDecryptError) {
          res.status(500).json({ error: err.message });
          return;
        }
        res.status(500).json({ error: 'Lỗi giải mã tệp từ kho lưu trữ.' });
      }
    },
  );

  app.delete('/api/admin/vault/files/:id', requireAuth, requireAdminStorage, (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id || '');
    const meta = storage.getVaultFileMeta(id);
    if (!meta || !storage.deleteVaultFile(id)) {
      res.status(404).json({ error: 'Không tìm thấy tệp để xóa.' });
      return;
    }
    recordAudit(
      req.authUser!.username,
      'storage_vault',
      'delete_file',
      'ok',
      `Xóa tệp đã mã hóa "${meta.originalName}" khỏi kho lưu trữ.`,
    );
    res.json({ ok: true, id, stats: storage.getStats(auditLog.length) });
  });

  app.post(
    '/api/admin/storage/backup/export',
    backupRateLimit,
    requireAuth,
    requireAdminStorage,
    (req: AuthenticatedRequest, res) => {
      const passphrase = typeof req.body?.passphrase === 'string' ? req.body.passphrase : '';
      if (passphrase.length < 8) {
        res.status(400).json({ error: 'Mật khẩu bảo vệ bản sao lưu cần ít nhất 8 ký tự.' });
        return;
      }
      try {
        const bundle = {
          format: 'ei-encrypted-backup-v1',
          exportedAt: new Date().toISOString(),
          exportedBy: req.authUser!.username,
          roles: Array.from(roleStore.values()),
          users: Array.from(users.values()),
          drawingSync: drawingSyncState,
          auditLog,
        };
        const encrypted = encryptWithPassphrase(Buffer.from(JSON.stringify(bundle), 'utf8'), passphrase);
        const filename = `EI_Backup_${new Date().toISOString().slice(0, 10)}.eibak`;
        recordAudit(
          req.authUser!.username,
          'storage_vault',
          'export_backup',
          'ok',
          `Xuất bản sao lưu mã hóa ${filename} (${encrypted.length} bytes).`,
        );
        res.setHeader('Content-Type', 'application/octet-stream');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.send(encrypted);
      } catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Không thể tạo bản sao lưu.' });
      }
    },
  );

  app.post(
    '/api/admin/storage/backup/restore',
    backupRateLimit,
    express.raw({ type: 'application/octet-stream', limit: '40mb' }),
    requireAuth,
    requireAdminStorage,
    (req: AuthenticatedRequest, res) => {
      try {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'Chưa nhận được tệp sao lưu (.eibak).' });
          return;
        }
        const rawPassHeader = String(req.headers['x-backup-passphrase'] || '');
        let passphrase = rawPassHeader;
        try {
          passphrase = decodeURIComponent(rawPassHeader);
        } catch {
          passphrase = rawPassHeader;
        }
        if (passphrase.length < 8) {
          res.status(400).json({ error: 'Vui lòng nhập mật khẩu giải mã sao lưu (tối thiểu 8 ký tự).' });
          return;
        }
        const plain = decryptWithPassphrase(req.body, passphrase);
        const bundle = JSON.parse(plain.toString('utf8')) as {
          format?: string;
          roles?: RoleRecord[];
          users?: StoredUser[];
          drawingSync?: SyncState;
          auditLog?: ChainedAuditEntry[];
        };
        if (bundle.format !== 'ei-encrypted-backup-v1' || !bundle.drawingSync || !Array.isArray(bundle.users)) {
          res.status(400).json({ error: 'Cấu trúc tệp sao lưu không hợp lệ.' });
          return;
        }
        if (!Array.isArray(bundle.drawingSync.disciplines) || !Array.isArray(bundle.drawingSync.rows)) {
          res.status(400).json({ error: 'Dữ liệu đồng bộ bản vẽ trong tệp sao lưu không hợp lệ.' });
          return;
        }

        // Prepare and validate all target state in memory before touching disk.
        let nextRoles: Map<RoleId, RoleRecord> | null = null;
        if (Array.isArray(bundle.roles) && bundle.roles.length > 0) {
          const builtRoles = new Map<RoleId, RoleRecord>();
          for (const role of bundle.roles) {
            if (!role || typeof role.role !== 'string' || !ROLE_ID_PATTERN.test(role.role)) continue;
            builtRoles.set(
              role.role,
              role.role === 'admin'
                ? { ...role, isSystem: true, locked: true, permissions: createFullPermissions() }
                : {
                    ...role,
                    isSystem: isBuiltinRoleId(role.role),
                    locked: false,
                    permissions: normalizePermissionMatrix(role.permissions, {
                      isAdminLocked: false,
                      allowAdminModule: false,
                    }),
                  },
            );
          }
          if (builtRoles.size > 0) {
            nextRoles = builtRoles;
          }
        }

        const nextUsers = new Map<string, StoredUser>();
        for (const u of bundle.users) {
          if (!u || typeof u.username !== 'string' || !u.salt || !u.passwordHash) continue;
          nextUsers.set(u.username.toLowerCase(), u);
        }
        if (nextUsers.size === 0) {
          res.status(400).json({ error: 'Tệp sao lưu không chứa tài khoản hợp lệ nào.' });
          return;
        }

        const nextDrawingSync: SyncState = {
          version: bundle.drawingSync.version || '2.0',
          generatedAt: bundle.drawingSync.generatedAt || new Date().toISOString(),
          disciplines: bundle.drawingSync.disciplines,
          rows: bundle.drawingSync.rows,
          suggestions: Array.isArray(bundle.drawingSync.suggestions) ? bundle.drawingSync.suggestions : [],
          lastScans: Array.isArray(bundle.drawingSync.lastScans) ? bundle.drawingSync.lastScans : [],
          exportHistory: Array.isArray(bundle.drawingSync.exportHistory) ? bundle.drawingSync.exportHistory : [],
        };

        const activeCodes = new Set(
          nextDrawingSync.disciplines.map((d) => d.code.toUpperCase().replace(/[^A-Z0-9]/g, '')).filter(Boolean),
        );
        const rowsByCode = new Map<string, DrawingRow[]>();
        for (const row of nextDrawingSync.rows) {
          const code = row.discipline.toUpperCase().replace(/[^A-Z0-9]/g, '');
          if (!code) continue;
          const list = rowsByCode.get(code) || [];
          list.push(row);
          rowsByCode.set(code, list);
        }

        const structuredWrites: Array<{ domain: string; value: unknown }> = [];
        if (nextRoles) {
          structuredWrites.push({ domain: 'roles', value: Array.from(nextRoles.values()) });
        }
        structuredWrites.push({ domain: 'users', value: Array.from(nextUsers.values()) });
        structuredWrites.push({
          domain: 'drawing_sync_meta',
          value: {
            version: nextDrawingSync.version,
            generatedAt: nextDrawingSync.generatedAt,
            disciplines: nextDrawingSync.disciplines,
            suggestions: nextDrawingSync.suggestions,
            lastScans: nextDrawingSync.lastScans,
            exportHistory: nextDrawingSync.exportHistory,
          },
        });
        for (const code of activeCodes) {
          structuredWrites.push({ domain: `drawing_rows_${code}`, value: rowsByCode.get(code) || [] });
        }

        const structuredDeletes: string[] = [];
        for (const prevCode of lastKnownPersistedDisciplines) {
          if (!activeCodes.has(prevCode)) {
            structuredDeletes.push(`drawing_rows_${prevCode}`);
          }
        }

        const nextAuditLog = Array.isArray(bundle.auditLog)
          ? [...bundle.auditLog].sort((a, b) => b.seq - a.seq)
          : undefined;

        try {
          storage.commitTransactionalState({
            structuredWrites,
            structuredDeletes,
            auditEntries: nextAuditLog,
          });
        } catch (commitErr) {
          console.error('[restore] Transactional restore failed and was rolled back:', commitErr);
          res.status(500).json({
            error: 'Khôi phục thất bại giữa chừng; toàn bộ dữ liệu cũ trên đĩa và trong RAM đã được giữ nguyên.',
          });
          return;
        }

        // Disk commit succeeded — atomically swap in-memory stores.
        if (nextRoles) {
          roleStore.clear();
          for (const [k, v] of nextRoles.entries()) {
            roleStore.set(k, v);
          }
        }
        users.clear();
        for (const [k, v] of nextUsers.entries()) {
          users.set(k, v);
        }
        drawingSyncState = nextDrawingSync;
        lastKnownPersistedDisciplines = activeCodes;
        if (nextAuditLog !== undefined) {
          auditLog = nextAuditLog;
        }

        recordAudit(
          req.authUser!.username,
          'storage_vault',
          'restore_backup',
          'ok',
          `Khôi phục nguyên tử bản sao lưu mã hóa (${drawingSyncState.rows.length} dòng bản vẽ, ${users.size} tài khoản).`,
        );
        res.json({
          ok: true,
          stats: storage.getStats(auditLog.length),
          integrity: storage.verifyAuditChain(auditLog),
        });
      } catch (err) {
        if (err instanceof VaultDecryptError) {
          res.status(400).json({ error: err.message });
          return;
        }
        res.status(400).json({ error: err instanceof Error ? err.message : 'Không thể khôi phục tệp sao lưu.' });
      }
    },
  );

  app.get('/api/admin/storage/cloud-bundle', backupRateLimit, requireAuth, requireAdminStorage, (_req, res) => {
    if (!storage.firestorePushAllowed) {
      res.status(403).json({
        error:
          'Máy chủ đang chạy ở chế độ khóa tạm (.ei_vault_ephemeral/). Đã tắt đẩy dữ liệu lên Firestore để tránh ghi đè dữ liệu thật.',
      });
      return;
    }
    const chainReport = storage.verifyAuditChain(auditLog);
    const bundle = {
      format: 'ei-cloud-sync-v1',
      exportedAt: new Date().toISOString(),
      // Strictly exclude local user password hashes/salts and session tokens from cloud sync bundles.
      roles: Array.from(roleStore.values()),
      drawingSync: drawingSyncState,
      vaultCatalog: storage.listVaultFiles(),
      auditSummary: {
        activeCount: auditLog.length,
        archivedFiles: chainReport.archivedFiles,
        intact: chainReport.intact,
        tipHash: chainReport.tipHash,
      },
    };
    res.json({ bundle });
  });

  app.post(
    '/api/admin/storage/cloud-bundle',
    backupRateLimit,
    express.json({ limit: '25mb' }),
    requireAuth,
    requireAdminStorage,
    (req: AuthenticatedRequest, res) => {
      const bundle = req.body?.bundle as {
        format?: string;
        roles?: RoleRecord[];
        drawingSync?: SyncState;
      } | undefined;
      if (!bundle || bundle.format !== 'ei-cloud-sync-v1' || !bundle.drawingSync) {
        res.status(400).json({ error: 'Gói đồng bộ đám mây không hợp lệ.' });
        return;
      }
      if (!Array.isArray(bundle.drawingSync.disciplines) || !Array.isArray(bundle.drawingSync.rows)) {
        res.status(400).json({ error: 'Cấu trúc dữ liệu bản vẽ từ đám mây không hợp lệ.' });
        return;
      }

      if (Array.isArray(bundle.roles) && bundle.roles.length > 0) {
        roleStore.clear();
        for (const role of bundle.roles) {
          if (!role || typeof role.role !== 'string' || !ROLE_ID_PATTERN.test(role.role)) continue;
          roleStore.set(
            role.role,
            role.role === 'admin'
              ? { ...role, isSystem: true, locked: true, permissions: createFullPermissions() }
              : {
                  ...role,
                  isSystem: isBuiltinRoleId(role.role),
                  locked: false,
                  permissions: normalizePermissionMatrix(role.permissions, {
                    isAdminLocked: false,
                    allowAdminModule: false,
                  }),
                },
          );
        }
        persistRoles();
      }

      drawingSyncState = bundle.drawingSync;
      persistDrawingSync();

      recordAudit(
        req.authUser!.username,
        'storage_vault',
        'cloud_sync_pull',
        'ok',
        `Đồng bộ dữ liệu mã hóa từ đám mây về máy chủ (${drawingSyncState.rows.length} dòng bản vẽ, ${roleStore.size} vai trò).`,
      );
      res.json({
        ok: true,
        stats: storage.getStats(auditLog.length),
        integrity: storage.verifyAuditChain(auditLog),
      });
    },
  );

  // =====================================================================
  // Drawing Sync & Status Updating APIs (mod_server_drawing_sync)
  // =====================================================================
  const largeJson = express.json({ limit: '25mb' });

  app.get('/api/drawing-sync/state', requireAuth, requireSyncView, (_req, res) => {
    res.json(drawingSyncState);
  });

  app.post('/api/drawing-sync/disciplines', requireAuth, requireSyncDisciplines, (req: AuthenticatedRequest, res) => {
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    if (!/^[A-Z0-9]{2,12}$/.test(rawCode)) {
      res.status(400).json({ error: 'Mã bộ môn cần 2–12 ký tự chữ/số không dấu (ví dụ: MEC, CIV, TEL).' });
      return;
    }
    if (drawingSyncState.disciplines.some((d) => d.code.toUpperCase() === rawCode)) {
      res.status(409).json({ error: `Bộ môn ${rawCode} đã tồn tại.` });
      return;
    }
    const label = typeof req.body?.label === 'string' && req.body.label.trim() ? req.body.label.trim().slice(0, 60) : rawCode;
    const sourcePaths = Array.isArray(req.body?.sourcePaths)
      ? req.body.sourcePaths.map((p: unknown) => String(p).trim()).filter(Boolean)
      : [];
    const exportPath = typeof req.body?.exportPath === 'string' ? req.body.exportPath.trim() : '';
    const extensions = Array.isArray(req.body?.extensions)
      ? req.body.extensions.map((e: unknown) => String(e).trim().toLowerCase().replace(/^\./, '')).filter(Boolean)
      : ['pdf'];
    const issueFolderKeywords = Array.isArray(req.body?.issueFolderKeywords)
      ? req.body.issueFolderKeywords.map((k: unknown) => String(k).trim()).filter(Boolean)
      : ['IFC'];
    const drawingCodePrefix = typeof req.body?.drawingCodePrefix === 'string' ? req.body.drawingCodePrefix.trim() : '';

    const discipline: DisciplineConfig = {
      code: rawCode,
      label,
      sourcePaths: sourcePaths.length > 0 ? sourcePaths : [`U:\\${rawCode}`],
      exportPath,
      extensions: extensions.length > 0 ? extensions : ['pdf'],
      issueFolderKeywords: issueFolderKeywords.length > 0 ? issueFolderKeywords : ['IFC'],
      drawingCodePrefix,
      active: true,
      sheetName: `Files_${rawCode}_Updating`,
      rules: drawingCodePrefix
        ? [
            {
              id: `${rawCode.toLowerCase()}_r_${randomBytes(3).toString('hex')}`,
              group: 'must_have',
              value: drawingCodePrefix,
              isRegex: false,
              enabled: true,
              source: 'manual',
              note: 'Tiền tố mặc định khi tạo bộ môn',
            },
          ]
        : [],
    };
    drawingSyncState.disciplines.push(discipline);
    drawingSyncState.generatedAt = new Date().toISOString();
    persistDrawingSync([rawCode]);
    recordAudit(req.authUser!.username, 'server_drawing_sync', 'add_discipline', 'ok', `Thêm bộ môn mới: ${rawCode} (${label}).`);
    res.status(201).json({ discipline, state: drawingSyncState });
  });

  app.patch('/api/drawing-sync/disciplines/:code', requireAuth, requireSyncDisciplines, (req: AuthenticatedRequest, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const disc = drawingSyncState.disciplines.find((d) => d.code.toUpperCase() === code);
    if (!disc) {
      res.status(404).json({ error: `Không tìm thấy bộ môn ${code}.` });
      return;
    }
    if (typeof req.body?.label === 'string' && req.body.label.trim()) disc.label = req.body.label.trim().slice(0, 60);
    if (Array.isArray(req.body?.sourcePaths)) {
      disc.sourcePaths = req.body.sourcePaths.map((p: unknown) => String(p).trim()).filter(Boolean);
    }
    if (typeof req.body?.exportPath === 'string') disc.exportPath = req.body.exportPath.trim();
    if (Array.isArray(req.body?.extensions)) {
      disc.extensions = req.body.extensions.map((e: unknown) => String(e).trim().toLowerCase().replace(/^\./, '')).filter(Boolean);
    }
    if (Array.isArray(req.body?.issueFolderKeywords)) {
      disc.issueFolderKeywords = req.body.issueFolderKeywords.map((k: unknown) => String(k).trim()).filter(Boolean);
    }
    if (typeof req.body?.drawingCodePrefix === 'string') disc.drawingCodePrefix = req.body.drawingCodePrefix.trim();
    if (typeof req.body?.active === 'boolean') disc.active = req.body.active;

    drawingSyncState.generatedAt = new Date().toISOString();
    persistDrawingSync([]);
    recordAudit(req.authUser!.username, 'server_drawing_sync', 'update_discipline', 'ok', `Cập nhật cấu hình bộ môn ${code}.`);
    res.json({ discipline: disc, state: drawingSyncState });
  });

  app.delete('/api/drawing-sync/disciplines/:code', requireAuth, requireSyncDisciplines, (req: AuthenticatedRequest, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    if (drawingSyncState.disciplines.length <= 1) {
      res.status(400).json({ error: 'Cần giữ lại ít nhất một bộ môn.' });
      return;
    }
    const idx = drawingSyncState.disciplines.findIndex((d) => d.code.toUpperCase() === code);
    if (idx === -1) {
      res.status(404).json({ error: `Không tìm thấy bộ môn ${code}.` });
      return;
    }
    drawingSyncState.disciplines.splice(idx, 1);
    drawingSyncState.rows = drawingSyncState.rows.filter((r) => r.discipline.toUpperCase() !== code);
    drawingSyncState.suggestions = drawingSyncState.suggestions.filter((s) => s.discipline.toUpperCase() !== code);
    drawingSyncState.generatedAt = new Date().toISOString();
    persistDrawingSync();
    recordAudit(req.authUser!.username, 'server_drawing_sync', 'delete_discipline', 'ok', `Đã xóa bộ môn ${code}.`);
    res.json({ ok: true, state: drawingSyncState });
  });

  app.get(
    '/api/drawing-sync/disciplines/:code/launcher',
    requireAuth,
    requireSyncLauncher,
    (req: AuthenticatedRequest, res) => {
      const rawCode = String(req.params.code || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{2,12}$/.test(rawCode)) {
        res.status(400).json({ error: 'Mã bộ môn không hợp lệ.' });
        return;
      }
      const disc = drawingSyncState.disciplines.find((d) => d.code.toUpperCase() === rawCode);
      if (!disc) {
        res.status(404).json({ error: `Không tìm thấy bộ môn ${rawCode}.` });
        return;
      }
      const { filename, content } = buildDisciplineLauncherBat(disc);
      recordAudit(
        req.authUser!.username,
        'server_drawing_sync',
        'download_launcher',
        'ok',
        `Tải xuống trình quét Windows độc lập: ${filename}.`,
      );
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.send(Buffer.from(content, 'utf8'));
    },
  );

  app.post('/api/drawing-sync/disciplines/:code/rules', requireAuth, requireSyncRules, (req: AuthenticatedRequest, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const disc = drawingSyncState.disciplines.find((d) => d.code.toUpperCase() === code);
    if (!disc) {
      res.status(404).json({ error: `Không tìm thấy bộ môn ${code}.` });
      return;
    }
    const group = req.body?.group;
    const value = typeof req.body?.value === 'string' ? req.body.value.trim() : '';
    if (!isValidRuleGroup(group) || !value) {
      res.status(400).json({ error: 'Nhóm quy tắc hoặc giá trị mẫu không hợp lệ.' });
      return;
    }
    const rule = {
      id: `${code.toLowerCase()}_r_${randomBytes(3).toString('hex')}`,
      group,
      value: value.slice(0, 120),
      isRegex: Boolean(req.body?.isRegex),
      enabled: true,
      source: 'manual' as const,
      note: typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 160) : '',
    };
    disc.rules.push(rule);
    drawingSyncState.generatedAt = new Date().toISOString();
    persistDrawingSync([]);
    recordAudit(req.authUser!.username, 'server_drawing_sync', 'add_rule', 'ok', `Thêm luật ${group}="${value}" cho ${code}.`);
    res.status(201).json({ rule, state: drawingSyncState });
  });

  app.patch('/api/drawing-sync/disciplines/:code/rules/:ruleId', requireAuth, requireSyncRules, (req: AuthenticatedRequest, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const ruleId = String(req.params.ruleId || '');
    const disc = drawingSyncState.disciplines.find((d) => d.code.toUpperCase() === code);
    const rule = disc?.rules.find((r) => r.id === ruleId);
    if (!disc || !rule) {
      res.status(404).json({ error: 'Không tìm thấy quy tắc.' });
      return;
    }
    if (typeof req.body?.enabled === 'boolean') rule.enabled = req.body.enabled;
    if (typeof req.body?.isRegex === 'boolean') rule.isRegex = req.body.isRegex;
    if (typeof req.body?.value === 'string' && req.body.value.trim()) rule.value = req.body.value.trim().slice(0, 120);
    if (isValidRuleGroup(req.body?.group)) rule.group = req.body.group;
    drawingSyncState.generatedAt = new Date().toISOString();
    persistDrawingSync([]);
    res.json({ state: drawingSyncState });
  });

  app.delete('/api/drawing-sync/disciplines/:code/rules/:ruleId', requireAuth, requireSyncRules, (req: AuthenticatedRequest, res) => {
    const code = String(req.params.code || '').trim().toUpperCase();
    const ruleId = String(req.params.ruleId || '');
    const disc = drawingSyncState.disciplines.find((d) => d.code.toUpperCase() === code);
    if (!disc) {
      res.status(404).json({ error: `Không tìm thấy bộ môn ${code}.` });
      return;
    }
    disc.rules = disc.rules.filter((r) => r.id !== ruleId);
    drawingSyncState.generatedAt = new Date().toISOString();
    persistDrawingSync([]);
    recordAudit(req.authUser!.username, 'server_drawing_sync', 'delete_rule', 'ok', `Xóa luật ${ruleId} khỏi ${code}.`);
    res.json({ state: drawingSyncState });
  });

  app.post('/api/drawing-sync/scan', largeJson, requireAuth, requireSyncImport, (req: AuthenticatedRequest, res) => {
    const code = typeof req.body?.discipline === 'string' ? req.body.discipline.trim().toUpperCase() : '';
    const files: ScanInputFile[] = Array.isArray(req.body?.files)
      ? req.body.files
          .filter((f: unknown) => f && typeof (f as { relativePath?: unknown }).relativePath === 'string')
          .map((f: unknown) => {
            const entry = f as { relativePath: string; lastModified?: number };
            return {
              relativePath: entry.relativePath,
              lastModified: typeof entry.lastModified === 'number' ? entry.lastModified : undefined,
            };
          })
      : [];
    if (!code || files.length === 0) {
      res.status(400).json({ error: 'Vui lòng chọn bộ môn và nạp ít nhất một thư mục/tệp để quét.' });
      return;
    }
    try {
      const summary = scanUploadedFilesIntoState(drawingSyncState, code, files);
      persistDrawingSync([code]);
      recordAudit(
        req.authUser!.username,
        'server_drawing_sync',
        'scan',
        'ok',
        `Quét ${code}: ${summary.totalFolders} thư mục, ${summary.updatedCells} ô cập nhật, ${summary.newPendingRows} dòng mới chờ duyệt.`,
      );
      res.json({ summary, state: drawingSyncState });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Không thể quét dữ liệu.' });
    }
  });

  app.post('/api/drawing-sync/analyze', largeJson, requireAuth, requireSyncRules, (req: AuthenticatedRequest, res) => {
    const code = typeof req.body?.discipline === 'string' ? req.body.discipline.trim().toUpperCase() : '';
    const disc = drawingSyncState.disciplines.find((d) => d.code.toUpperCase() === code);
    if (!disc) {
      res.status(404).json({ error: `Không tìm thấy bộ môn ${code}.` });
      return;
    }
    const rawSamples: string[] = Array.isArray(req.body?.samplePaths)
      ? req.body.samplePaths.map((p: unknown) => String(p).trim()).filter(Boolean)
      : drawingSyncState.rows
          .filter((r) => r.discipline === code)
          .flatMap((r) => [r.folderName, ...r.cells.map((c) => c.fullPath)])
          .filter(Boolean);

    const discovered = analyzeSuggestionsFromPaths(disc, rawSamples);
    const existingKeys = new Set(
      drawingSyncState.suggestions.map((s) => `${s.discipline}:${s.group}:${normalizeAlnum(s.pattern)}`),
    );
    let added = 0;
    for (const sug of discovered) {
      const key = `${sug.discipline}:${sug.group}:${normalizeAlnum(sug.pattern)}`;
      if (!existingKeys.has(key)) {
        drawingSyncState.suggestions.unshift(sug);
        existingKeys.add(key);
        added += 1;
      }
    }
    persistDrawingSync([]);
    recordAudit(req.authUser!.username, 'server_drawing_sync', 'analyze_patterns', 'ok', `Phân tích quy tắc tên ${code}: thêm ${added} gợi ý mới.`);
    res.json({ added, state: drawingSyncState });
  });

  app.post('/api/drawing-sync/suggestions/review', requireAuth, requireSyncRules, (req: AuthenticatedRequest, res) => {
    const accepted = new Set<string>(Array.isArray(req.body?.acceptedIds) ? req.body.acceptedIds.map(String) : []);
    const rejected = new Set<string>(Array.isArray(req.body?.rejectedIds) ? req.body.rejectedIds.map(String) : []);
    let applied = 0;

    for (const sug of drawingSyncState.suggestions) {
      if (accepted.has(sug.id)) {
        sug.status = 'accepted';
        const disc = drawingSyncState.disciplines.find((d) => d.code === sug.discipline);
        if (disc) {
          const exists = disc.rules.some(
            (r) => r.group === sug.group && normalizeAlnum(r.value) === normalizeAlnum(sug.pattern),
          );
          if (!exists) {
            disc.rules.push({
              id: `rule_${sug.id}`,
              group: sug.group,
              value: sug.pattern,
              isRegex: sug.isRegex,
              enabled: true,
              source: 'auto_approved',
              note: sug.reason,
            });
            applied += 1;
          }
        }
      } else if (rejected.has(sug.id)) {
        sug.status = 'rejected';
      }
    }
    drawingSyncState.generatedAt = new Date().toISOString();
    persistDrawingSync([]);
    recordAudit(req.authUser!.username, 'server_drawing_sync', 'review_suggestions', 'ok', `Duyệt gợi ý quy tắc: áp dụng ${applied} luật, từ chối ${rejected.size}.`);
    res.json({ applied, state: drawingSyncState });
  });

  app.post('/api/drawing-sync/rows/from-link', requireAuth, requireSyncReview, (req: AuthenticatedRequest, res) => {
    const discipline = typeof req.body?.discipline === 'string' ? req.body.discipline.trim().toUpperCase() : '';
    const folderPath = typeof req.body?.folderPath === 'string' ? req.body.folderPath.trim() : '';
    if (!discipline || !folderPath) {
      res.status(400).json({ error: 'Vui lòng chọn bộ môn và nhập đường dẫn thư mục bản vẽ.' });
      return;
    }
    try {
      const result = upsertRowFromFolderLinkIntoState(drawingSyncState, discipline, folderPath);
      persistDrawingSync([discipline]);
      recordAudit(
        req.authUser!.username,
        'server_drawing_sync',
        'upsert_row_from_link',
        'ok',
        `${result.action === 'created' ? 'Thêm mới' : 'Cập nhật full tên'} ${result.row.displayName}.`,
      );
      res.status(result.action === 'created' ? 201 : 200).json({ ...result, state: drawingSyncState });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Không xử lý được đường dẫn thư mục.' });
    }
  });

  app.patch('/api/drawing-sync/rows/bulk', requireAuth, requireSyncReview, (req: AuthenticatedRequest, res) => {
    const status = req.body?.status;
    if (status !== 'active' && status !== 'ignored' && status !== 'pending_review') {
      res.status(400).json({ error: 'Trạng thái cập nhật hàng loạt không hợp lệ.' });
      return;
    }
    const rawIds = Array.isArray(req.body?.rowIds) ? req.body.rowIds : [];
    const targetIds = new Set<string>(
      rawIds
        .slice(0, 5000)
        .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0 && id.length <= 160),
    );
    if (targetIds.size === 0) {
      res.status(400).json({ error: 'Chưa chọn dòng bản vẽ nào để cập nhật.' });
      return;
    }
    let updated = 0;
    for (const row of drawingSyncState.rows) {
      if (targetIds.has(row.id)) {
        row.status = status;
        updated += 1;
      }
    }
    drawingSyncState.generatedAt = new Date().toISOString();
    persistDrawingSync();
    recordAudit(
      req.authUser!.username,
      'server_drawing_sync',
      'bulk_update_rows',
      'ok',
      `Cập nhật hàng loạt ${updated} dòng bản vẽ -> ${status}.`,
    );
    res.json({ updated, state: drawingSyncState });
  });

  app.patch('/api/drawing-sync/rows/:rowId', requireAuth, requireSyncReview, (req: AuthenticatedRequest, res) => {
    const rowId = String(req.params.rowId || '');
    const row = drawingSyncState.rows.find((r) => r.id === rowId);
    if (!row) {
      res.status(404).json({ error: 'Không tìm thấy dòng bản vẽ.' });
      return;
    }
    const disc = drawingSyncState.disciplines.find((d) => d.code === row.discipline);
    if (isValidDrawingStatus(req.body?.status)) row.status = req.body.status;
    if (typeof req.body?.folderName === 'string' && req.body.folderName.trim()) {
      const rawFolder = req.body.folderName.trim();
      const extracted = rawFolder.includes('\\') || rawFolder.includes('/')
        ? extractFullFolderNameFromPath(rawFolder, disc?.issueFolderKeywords, disc?.sourcePaths)
        : rawFolder;
      if (extracted) {
        row.folderName = extracted.slice(0, 500);
        if (!req.body?.displayName) {
          row.displayName = row.folderName;
        }
      }
    }
    if (typeof req.body?.displayName === 'string' && req.body.displayName.trim()) {
      const rawName = req.body.displayName.trim();
      const extracted = rawName.includes('\\') || rawName.includes('/')
        ? extractFullFolderNameFromPath(rawName, disc?.issueFolderKeywords, disc?.sourcePaths)
        : rawName;
      row.displayName = (extracted || rawName).slice(0, 500);
      row.folderName = row.displayName;
    }
    if (typeof req.body?.notes === 'string') row.notes = req.body.notes.trim().slice(0, 500);
    drawingSyncState.generatedAt = new Date().toISOString();
    persistDrawingSync([row.discipline]);
    recordAudit(req.authUser!.username, 'server_drawing_sync', 'update_row', 'ok', `Cập nhật dòng ${row.dwgCode || row.id} -> ${row.status}.`);
    res.json({ row, state: drawingSyncState });
  });

  app.post('/api/drawing-sync/export', requireAuth, requireSyncExport, (req: AuthenticatedRequest, res) => {
    const mode: ExportConflictMode = isValidConflictMode(req.body?.mode) ? req.body.mode : 'safe_rename';
    const dryRun = req.body?.dryRun !== false;
    const report = buildExportReport(drawingSyncState, mode, dryRun);
    recordAudit(
      req.authUser!.username,
      'server_drawing_sync',
      'export_plan',
      'ok',
      `Export (${mode}, dryRun=${dryRun}): ${report.conflicts.length} trùng tên, ${report.missingComments.length} thiếu comment.`,
    );
    res.json({ report, state: drawingSyncState });
  });

  app.get('/api/drawing-sync/excel/export', requireAuth, requireSyncExport, async (req: AuthenticatedRequest, res) => {
    try {
      const buffer = await buildExcelBuffer(drawingSyncState);
      const filename = `EI_Drawing_Status_${new Date().toISOString().slice(0, 10)}.xlsx`;
      drawingSyncState.generatedAt = new Date().toISOString();
      persistDrawingSync([]);
      recordAudit(req.authUser!.username, 'server_drawing_sync', 'export_excel', 'ok', `Xuất tệp Excel chuẩn ${filename}.`);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(buffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Lỗi xuất file Excel.' });
    }
  });

  app.post(
    '/api/drawing-sync/excel/import',
    express.raw({ type: 'application/octet-stream', limit: '15mb' }),
    requireAuth,
    requireSyncImport,
    async (req: AuthenticatedRequest, res) => {
      try {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'Chưa nhận được nội dung tệp .xlsx.' });
          return;
        }
        drawingSyncState = await parseExcelBuffer(req.body, drawingSyncState);
        persistDrawingSync();
        try {
          storage.putVaultFile({
            buffer: req.body,
            originalName: `import_${new Date().toISOString().slice(0, 10)}.xlsx`,
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            category: 'excel',
            module: 'server_drawing_sync',
            uploadedBy: req.authUser!.username,
            maxPerScope: 20,
          });
        } catch (vaultErr) {
          console.warn('[vault] Skipped archiving imported Excel:', vaultErr instanceof Error ? vaultErr.message : vaultErr);
        }
        recordAudit(
          req.authUser!.username,
          'server_drawing_sync',
          'import_excel',
          'ok',
          `Nhập Excel: ${drawingSyncState.disciplines.length} bộ môn, ${drawingSyncState.rows.length} dòng bản vẽ.`,
        );
        res.json(drawingSyncState);
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Không đọc được tệp Excel.' });
      }
    },
  );

  app.post('/api/drawing-sync/snapshot/import', largeJson, requireAuth, requireSyncImport, (req: AuthenticatedRequest, res) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({ error: 'Dữ liệu snapshot JSON không hợp lệ.' });
      return;
    }
    try {
      drawingSyncState = mapPythonSnapshot(req.body as Record<string, unknown>, drawingSyncState);
      persistDrawingSync();
      try {
        const snapshotRaw = Buffer.from(JSON.stringify(req.body), 'utf8');
        const firstDisc = Array.isArray((req.body as { disciplines?: Array<{ code?: string }> }).disciplines)
          ? (req.body as { disciplines: Array<{ code?: string }> }).disciplines[0]?.code
          : undefined;
        storage.putVaultFile({
          buffer: snapshotRaw,
          originalName: `snapshot_${firstDisc || 'all'}_${new Date().toISOString().slice(0, 10)}.json`,
          mimeType: 'application/json',
          category: 'snapshot',
          module: 'server_drawing_sync',
          discipline: firstDisc,
          uploadedBy: req.authUser!.username,
          maxPerScope: MAX_SNAPSHOTS_PER_DISCIPLINE,
        });
      } catch (vaultErr) {
        console.warn('[vault] Skipped archiving imported snapshot:', vaultErr instanceof Error ? vaultErr.message : vaultErr);
      }
      recordAudit(
        req.authUser!.username,
        'server_drawing_sync',
        'import_snapshot',
        'ok',
        `Nạp JSON snapshot Python: ${drawingSyncState.disciplines.length} bộ môn, ${drawingSyncState.rows.length} dòng.`,
      );
      res.json(drawingSyncState);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Không đọc được cấu trúc snapshot JSON.' });
    }
  });

  app.use('/api', (err: { type?: string; status?: number; message?: string }, _req: Request, res: Response, next: NextFunction) => {
    const status = typeof err?.status === 'number' ? err.status : 0;
    if (err?.type === 'entity.too.large' || status === 413) {
      res.status(413).json({ error: 'Dung lượng dữ liệu gửi lên vượt giới hạn cho phép (tối đa 25MB).' });
      return;
    }
    if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && status === 400)) {
      res.status(400).json({ error: 'Nội dung JSON không hợp lệ hoặc bị lỗi cú pháp.' });
      return;
    }
    next(err);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`EI Automation Suite running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
