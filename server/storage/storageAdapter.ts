import { randomBytes, randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  KEY_CHECK_FORMAT,
  VaultDecryptError,
  VaultStartupError,
  decryptBuffer,
  decryptJson,
  encryptBuffer,
  encryptJson,
  getVaultKeyStatus,
  sha256Hex,
  type VaultCanaryStatus,
  type VaultKeyStatus,
} from './cryptoVault.ts';

export type StorageDriver = 'local' | 'cloud';

export interface ChainedAuditEntry {
  id: string;
  seq: number;
  timestamp: string;
  username: string;
  module: string;
  action: string;
  result: 'ok' | 'denied' | 'error';
  detail: string;
  prevHash: string;
  hash: string;
}

export interface AuditChainReport {
  intact: boolean;
  checkedCount: number;
  brokenAtSeq: number | null;
  tipHash: string;
  archivedFiles: number;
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

export interface CanaryCheckResult {
  status: Exclude<VaultCanaryStatus, 'ephemeral_skipped'>;
  checkedEncryptedFiles: number;
  skippedNonEncryptedFiles: number;
  confirmedNoEncAuditNeeded: boolean;
}

export interface VaultIntegrityDrillReport {
  ok: boolean;
  keyCheckValid: boolean | null;
  checkedEncryptedCount: number;
  skippedNonEncryptedCount: number;
  failedFiles: Array<{ path: string; reason: string }>;
  checkedAt: string;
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

interface StoredVaultIndexEntry extends VaultFileRecord {
  blobFile: string;
}

export interface VaultStorageStats {
  driver: StorageDriver;
  configuredDriver: StorageDriver;
  cloudReady: boolean;
  keyStatus: VaultKeyStatus;
  backupHealth: BackupHealthRecord;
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

export interface StorageAdapter {
  readonly driver: StorageDriver;
  readonly baseDir: string;
  readonly ephemeralIsolated: boolean;
  readonly firestorePushAllowed: boolean;
  getCanaryStatus(): VaultCanaryStatus;
  setCanaryStatus(status: VaultCanaryStatus): void;
  verifyOrInitKeyCanary(options?: { confirmInitWithoutEnc?: boolean }): CanaryCheckResult;
  verifyAllVaultFiles(): VaultIntegrityDrillReport;
  getBackupHealth(): BackupHealthRecord;
  recordBackupOutcome(input: {
    status: 'ok' | 'error';
    detail: string;
    snapshotId?: string | null;
    target?: string | null;
  }): BackupHealthRecord;
  readStructured<T>(domain: string): T | null;
  writeStructured(domain: string, value: unknown): void;
  deleteStructured(domain: string): void;
  listStructuredDomains(prefix?: string): string[];

  putVaultFile(input: {
    buffer: Buffer;
    originalName: string;
    mimeType: string;
    category: VaultFileCategory;
    module: string;
    discipline?: string;
    uploadedBy: string;
    maxPerScope?: number;
  }): VaultFileRecord;
  listVaultFiles(filter?: { module?: string; category?: VaultFileCategory; discipline?: string }): VaultFileRecord[];
  getVaultFileMeta(id: string): VaultFileRecord | null;
  readVaultFile(id: string): { meta: VaultFileRecord; buffer: Buffer } | null;
  deleteVaultFile(id: string): boolean;

  loadAuditEntries(): ChainedAuditEntry[];
  saveAuditEntries(entries: ChainedAuditEntry[]): void;
  archiveAuditBatch(entries: ChainedAuditEntry[]): string | null;
  commitTransactionalState(input: {
    structuredWrites: Array<{ domain: string; value: unknown }>;
    structuredDeletes?: string[];
    auditEntries?: ChainedAuditEntry[];
  }): void;
  rotateAuditEntries(maxAgeDays?: number): {
    archivedCount: number;
    remainingCount: number;
    archiveFile: string | null;
  };
  verifyAuditChain(entries: ChainedAuditEntry[]): AuditChainReport;
  getStats(activeAuditCount: number): VaultStorageStats;
}

const DOMAIN_KEY_PATTERN = /^[a-zA-Z0-9_-]{1,64}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ALLOWED_VAULT_EXTENSIONS = new Set([
  'pdf',
  'xlsx',
  'xls',
  'csv',
  'json',
  'zip',
]);

export const MAX_VAULT_UPLOAD_BYTES = 50 * 1024 * 1024;
export const HOT_AUDIT_RETENTION_DAYS = 90;
export const MAX_SNAPSHOTS_PER_DISCIPLINE = 30;
export const STALE_BACKUP_HOURS = 48;
export const KEY_CHECK_FILENAME = 'key_check.enc';
export const EPHEMERAL_VAULT_DIR_NAME = '.ei_vault_ephemeral';
const GENESIS_HASH = '0'.repeat(64);
const TEMP_FILE_MARKER = '.tmp-';

interface StoredBackupStatus {
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  lastStatus: 'ok' | 'error' | 'never';
  lastDetail: string;
  lastSnapshotId: string | null;
  lastTarget: string | null;
}

function canonicalizePath(targetPath: string): string {
  const abs = path.resolve(targetPath);
  const tail: string[] = [];
  let cursor = abs;
  while (true) {
    if (fs.existsSync(cursor)) {
      const real = fs.realpathSync(cursor);
      return tail.length > 0 ? path.join(real, ...tail.reverse()) : real;
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) return abs;
    tail.push(path.basename(cursor));
    cursor = parent;
  }
}

/**
 * Safely wipes and recreates the fixed ephemeral vault directory.
 * Strictly refuses symlinks and any path that resolves to, inside, or around the real vault directory.
 */
export function safeResetEphemeralDir(ephemeralDir: string, realVaultDir: string): string {
  const resolvedEph = path.resolve(ephemeralDir);
  const resolvedReal = path.resolve(realVaultDir);
  const cwd = path.resolve(process.cwd());
  const fsRoot = path.parse(resolvedEph).root;

  if (path.basename(resolvedEph) !== EPHEMERAL_VAULT_DIR_NAME) {
    throw new VaultStartupError(
      `Từ chối xóa thư mục tạm vì tên thư mục không cố định là "${EPHEMERAL_VAULT_DIR_NAME}".`,
    );
  }
  if (resolvedEph === fsRoot || resolvedEph === cwd) {
    throw new VaultStartupError('Từ chối xóa thư mục tạm vì đường dẫn trỏ tới thư mục gốc hoặc thư mục làm việc.');
  }

  if (fs.existsSync(resolvedEph)) {
    const stat = fs.lstatSync(resolvedEph);
    if (stat.isSymbolicLink()) {
      throw new VaultStartupError(
        `Từ chối xóa "${resolvedEph}" vì đây là liên kết mềm (symlink) có thể trỏ tới kho thật.`,
      );
    }
    if (!stat.isDirectory()) {
      throw new VaultStartupError(`Đường dẫn thư mục tạm "${resolvedEph}" không phải thư mục.`);
    }
  }

  const canonEph = canonicalizePath(resolvedEph);
  const canonReal = canonicalizePath(resolvedReal);
  const overlap =
    canonEph === canonReal ||
    canonEph.startsWith(canonReal + path.sep) ||
    canonReal.startsWith(canonEph + path.sep);
  if (overlap) {
    throw new VaultStartupError(
      `Từ chối xóa thư mục tạm "${canonEph}" vì trùng hoặc chồng lấn với kho thật "${canonReal}".`,
    );
  }

  fs.rmSync(resolvedEph, { recursive: true, force: true });
  fs.mkdirSync(resolvedEph, { recursive: true, mode: 0o700 });
  return resolvedEph;
}

function sanitizeDisplayFilename(name: string): string {
  const base = path.basename(String(name || 'file')).replace(/[\r\n\0"\\/:*?<>|]/g, '_').trim();
  if (!base) return 'unnamed_file';
  return base.length > 160 ? base.slice(0, 160) : base;
}

function safeJoin(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (!resolvedTarget.startsWith(resolvedBase + path.sep)) {
    throw new Error('Truy cập đường dẫn ngoài vùng lưu trữ bị từ chối.');
  }
  return resolvedTarget;
}

function atomicWriteFile(filePath: string, data: Buffer): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tempPath = `${filePath}.tmp-${randomBytes(6).toString('hex')}`;
  const fd = fs.openSync(tempPath, 'w', 0o600);
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tempPath, filePath);
}

function getDirSizeBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isFile()) {
      try {
        total += fs.statSync(full).size;
      } catch {
        // ignore transient file races
      }
    }
  }
  return total;
}

export function computeAuditHash(entry: Omit<ChainedAuditEntry, 'hash'>): string {
  const payload = [
    entry.seq,
    entry.prevHash,
    entry.timestamp,
    entry.username,
    entry.module,
    entry.action,
    entry.result,
    entry.detail,
  ].join('|');
  return sha256Hex(payload);
}

export function createChainedAuditEntry(
  prevEntry: ChainedAuditEntry | null,
  input: Omit<ChainedAuditEntry, 'id' | 'seq' | 'prevHash' | 'hash'>,
): ChainedAuditEntry {
  const seq = prevEntry ? prevEntry.seq + 1 : 1;
  const prevHash = prevEntry ? prevEntry.hash : GENESIS_HASH;
  const core: Omit<ChainedAuditEntry, 'hash'> = {
    id: randomBytes(6).toString('hex'),
    seq,
    timestamp: input.timestamp,
    username: input.username,
    module: input.module,
    action: input.action,
    result: input.result,
    detail: input.detail,
    prevHash,
  };
  return { ...core, hash: computeAuditHash(core) };
}

export class LocalEncryptedStorageAdapter implements StorageAdapter {
  public readonly driver: StorageDriver = 'local';
  public readonly baseDir: string;
  public readonly ephemeralIsolated: boolean;
  public readonly firestorePushAllowed: boolean;
  private readonly structuredDir: string;
  private readonly vaultDir: string;
  private readonly auditDir: string;
  private readonly archiveDir: string;
  private readonly keyCheckPath: string;
  private readonly configuredDriver: StorageDriver;
  private canaryStatus: VaultCanaryStatus = 'verified';
  private lastSavedAt: string | null = null;
  private vaultIndexCache: StoredVaultIndexEntry[] | null = null;

  constructor(
    baseDir: string,
    configuredDriver: StorageDriver = 'local',
    options?: { ephemeralIsolated?: boolean; firestorePushAllowed?: boolean },
  ) {
    this.baseDir = path.resolve(baseDir);
    this.ephemeralIsolated = Boolean(options?.ephemeralIsolated);
    this.firestorePushAllowed = options?.firestorePushAllowed ?? !this.ephemeralIsolated;
    this.structuredDir = safeJoin(this.baseDir, 'structured');
    this.vaultDir = safeJoin(this.baseDir, 'vault');
    this.auditDir = safeJoin(this.baseDir, 'audit');
    this.archiveDir = safeJoin(this.baseDir, 'audit', 'archive');
    this.keyCheckPath = safeJoin(this.baseDir, KEY_CHECK_FILENAME);
    this.configuredDriver = configuredDriver;

    for (const dir of [this.baseDir, this.structuredDir, this.vaultDir, this.auditDir, this.archiveDir]) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
  }

  public getCanaryStatus(): VaultCanaryStatus {
    return this.canaryStatus;
  }

  public setCanaryStatus(status: VaultCanaryStatus): void {
    this.canaryStatus = status;
  }

  private collectVaultDataFiles(): { encryptedFiles: string[]; otherFiles: string[] } {
    const dirsToScan = [this.structuredDir, this.vaultDir, this.auditDir, this.archiveDir];
    const encryptedFiles: string[] = [];
    const otherFiles: string[] = [];

    for (const dir of dirsToScan) {
      if (!fs.existsSync(dir)) continue;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        if (entry.name.includes(TEMP_FILE_MARKER)) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.name.endsWith('.enc')) {
          encryptedFiles.push(fullPath);
        } else {
          otherFiles.push(fullPath);
        }
      }
    }
    encryptedFiles.sort();
    otherFiles.sort();
    return { encryptedFiles, otherFiles };
  }

  private writeKeyCheckCanaryAtomically(): void {
    const payload = encryptJson({
      format: KEY_CHECK_FORMAT,
      createdAt: new Date().toISOString(),
      purpose: 'canary',
    });
    atomicWriteFile(this.keyCheckPath, payload);
  }

  private validateExistingKeyCheck(): void {
    const envelope = fs.readFileSync(this.keyCheckPath);
    const decoded = decryptJson<{ format?: string }>(envelope);
    if (!decoded || decoded.format !== KEY_CHECK_FORMAT) {
      throw new VaultDecryptError('Nội dung tệp kiểm tra khóa (key_check.enc) không hợp lệ.');
    }
  }

  /**
   * Startup canary check implementing all required branches:
   * 1) key_check.enc exists -> decrypt & verify GCM authTag (halt on mismatch/corruption).
   * 2) key_check.enc missing + empty vault -> atomically create key_check.enc.
   * 3) key_check.enc missing + existing data:
   *    - >=1 .enc file: decrypt-test ALL .enc files; if ANY fail, halt & list all failing files without writing anything.
   *    - 0 .enc files (only non-encrypted files): halt & request one-time confirmation flag (CONFIRM_INIT_KEY_CHECK_WITHOUT_ENC=true).
   */
  public verifyOrInitKeyCanary(options?: { confirmInitWithoutEnc?: boolean }): CanaryCheckResult {
    if (fs.existsSync(this.keyCheckPath)) {
      try {
        this.validateExistingKeyCheck();
      } catch (err) {
        throw new VaultStartupError(
          `Không thể xác minh key_check.enc bằng VAULT_MASTER_KEY hiện tại (${err instanceof Error ? err.message : 'lỗi giải mã'}). ` +
            'Hệ thống đã dừng và KHÔNG ghi đè bất kỳ tệp nào trong kho.',
        );
      }
      this.canaryStatus = 'verified';
      return {
        status: 'verified',
        checkedEncryptedFiles: 0,
        skippedNonEncryptedFiles: 0,
        confirmedNoEncAuditNeeded: false,
      };
    }

    const { encryptedFiles, otherFiles } = this.collectVaultDataFiles();

    // Branch 2a: Brand new empty vault
    if (encryptedFiles.length === 0 && otherFiles.length === 0) {
      this.writeKeyCheckCanaryAtomically();
      this.canaryStatus = 'created';
      return {
        status: 'created',
        checkedEncryptedFiles: 0,
        skippedNonEncryptedFiles: 0,
        confirmedNoEncAuditNeeded: false,
      };
    }

    // Branch 2c: Vault has files, but ZERO .enc files to test against
    if (encryptedFiles.length === 0 && otherFiles.length > 0) {
      const sampleList = otherFiles
        .slice(0, 15)
        .map((f) => path.relative(this.baseDir, f).replace(/\\/g, '/'));
      if (!options?.confirmInitWithoutEnc) {
        throw new VaultStartupError(
          `Kho dữ liệu chưa có key_check.enc, phát hiện ${otherFiles.length} tệp thường nhưng KHÔNG tìm thấy tệp mã hóa (.enc) nào để kiểm tra khóa. ` +
            'Hệ thống đã dừng và yêu cầu xác nhận rõ ràng trước khi tạo key_check.enc (không ghi gì xuống đĩa). ' +
            'Nếu chắc chắn đây đúng là thư mục kho cần dùng, chạy MỘT LẦN với CONFIRM_INIT_KEY_CHECK_WITHOUT_ENC=true rồi gỡ cờ này ngay sau đó.',
          sampleList,
        );
      }
      this.writeKeyCheckCanaryAtomically();
      this.canaryStatus = 'upgraded_confirmed_no_enc';
      return {
        status: 'upgraded_confirmed_no_enc',
        checkedEncryptedFiles: 0,
        skippedNonEncryptedFiles: otherFiles.length,
        confirmedNoEncAuditNeeded: true,
      };
    }

    // Branch 2b: Existing encrypted vault upgrading to key_check.enc
    const failedFiles: string[] = [];
    for (const filePath of encryptedFiles) {
      try {
        decryptBuffer(fs.readFileSync(filePath));
      } catch (err) {
        const rel = path.relative(this.baseDir, filePath).replace(/\\/g, '/');
        failedFiles.push(`${rel}: ${err instanceof Error ? err.message : 'lỗi giải mã'}`);
      }
    }
    if (failedFiles.length > 0) {
      throw new VaultStartupError(
        `Nâng cấp kiểm tra khóa thất bại: có ${failedFiles.length}/${encryptedFiles.length} tệp mã hóa (.enc) không giải mã được. ` +
          'Hệ thống đã dừng và KHÔNG ghi bất kỳ tệp nào (kể cả key_check.enc).',
        failedFiles,
      );
    }

    this.writeKeyCheckCanaryAtomically();
    this.canaryStatus = 'upgraded_verified';
    return {
      status: 'upgraded_verified',
      checkedEncryptedFiles: encryptedFiles.length,
      skippedNonEncryptedFiles: otherFiles.length,
      confirmedNoEncAuditNeeded: false,
    };
  }

  /**
   * Read-only integrity verification drill across all encrypted files in Tiers 1, 2, and 3.
   */
  public verifyAllVaultFiles(): VaultIntegrityDrillReport {
    const failedFiles: Array<{ path: string; reason: string }> = [];
    let keyCheckValid: boolean | null = null;

    if (!this.ephemeralIsolated) {
      if (fs.existsSync(this.keyCheckPath)) {
        try {
          this.validateExistingKeyCheck();
          keyCheckValid = true;
        } catch (err) {
          keyCheckValid = false;
          failedFiles.push({
            path: KEY_CHECK_FILENAME,
            reason: err instanceof Error ? err.message : 'Không giải mã được key_check.enc.',
          });
        }
      } else {
        keyCheckValid = false;
        failedFiles.push({
          path: KEY_CHECK_FILENAME,
          reason: 'Thiếu tệp kiểm tra khóa key_check.enc.',
        });
      }
    }

    const { encryptedFiles, otherFiles } = this.collectVaultDataFiles();
    const catalogHashes = new Map<string, string>();
    try {
      for (const item of this.loadVaultIndex()) {
        catalogHashes.set(path.basename(item.blobFile), item.sha256);
      }
    } catch {
      // structured vault_index failure will be captured directly in the encryptedFiles loop below
    }

    for (const fullPath of encryptedFiles) {
      const rel = path.relative(this.baseDir, fullPath).replace(/\\/g, '/');
      try {
        const plain = decryptBuffer(fs.readFileSync(fullPath));
        if (path.dirname(fullPath) === this.vaultDir) {
          const expectedSha = catalogHashes.get(path.basename(fullPath));
          if (expectedSha && sha256Hex(plain) !== expectedSha) {
            failedFiles.push({
              path: rel,
              reason: 'Giải mã đạt nhưng SHA-256 không khớp với danh mục kho tệp.',
            });
          }
        }
      } catch (err) {
        failedFiles.push({
          path: rel,
          reason: err instanceof Error ? err.message : 'Không giải mã được tệp.',
        });
      }
    }

    return {
      ok: failedFiles.length === 0,
      keyCheckValid,
      checkedEncryptedCount: encryptedFiles.length,
      skippedNonEncryptedCount: otherFiles.length,
      failedFiles,
      checkedAt: new Date().toISOString(),
    };
  }

  public getBackupHealth(): BackupHealthRecord {
    const stored = this.readStructured<StoredBackupStatus>('backup_status');
    const lastSuccessAt = stored?.lastSuccessAt || null;
    const hoursSinceLastSuccess = lastSuccessAt
      ? Math.max(0, (Date.now() - Date.parse(lastSuccessAt)) / (1000 * 60 * 60))
      : null;
    const staleOver48Hours =
      hoursSinceLastSuccess === null || !Number.isFinite(hoursSinceLastSuccess)
        ? true
        : hoursSinceLastSuccess > STALE_BACKUP_HOURS;

    return {
      lastSuccessAt,
      lastAttemptAt: stored?.lastAttemptAt || null,
      lastStatus: stored?.lastStatus || 'never',
      lastDetail: stored?.lastDetail || '',
      lastSnapshotId: stored?.lastSnapshotId || null,
      lastTarget: stored?.lastTarget || null,
      staleOver48Hours,
      hoursSinceLastSuccess: hoursSinceLastSuccess !== null ? Math.round(hoursSinceLastSuccess * 10) / 10 : null,
    };
  }

  public recordBackupOutcome(input: {
    status: 'ok' | 'error';
    detail: string;
    snapshotId?: string | null;
    target?: string | null;
  }): BackupHealthRecord {
    const prev = this.readStructured<StoredBackupStatus>('backup_status');
    const nowIso = new Date().toISOString();
    const next: StoredBackupStatus = {
      lastSuccessAt: input.status === 'ok' ? nowIso : prev?.lastSuccessAt || null,
      lastAttemptAt: nowIso,
      lastStatus: input.status,
      lastDetail: String(input.detail || '').slice(0, 300),
      lastSnapshotId: input.snapshotId ? String(input.snapshotId).slice(0, 64) : prev?.lastSnapshotId || null,
      lastTarget: input.target ? String(input.target).slice(0, 40) : prev?.lastTarget || null,
    };
    this.writeStructured('backup_status', next);
    return this.getBackupHealth();
  }

  private assertDomain(domain: string): string {
    if (!DOMAIN_KEY_PATTERN.test(domain)) {
      throw new Error(`Tên miền lưu trữ không hợp lệ: ${domain}`);
    }
    return domain;
  }

  private getStructuredPath(domain: string): string {
    return safeJoin(this.structuredDir, `${this.assertDomain(domain)}.enc`);
  }

  public readStructured<T>(domain: string): T | null {
    const filePath = this.getStructuredPath(domain);
    if (!fs.existsSync(filePath)) return null;
    const envelope = fs.readFileSync(filePath);
    return decryptJson<T>(envelope);
  }

  public writeStructured(domain: string, value: unknown): void {
    const filePath = this.getStructuredPath(domain);
    const envelope = encryptJson(value);
    atomicWriteFile(filePath, envelope);
    this.lastSavedAt = new Date().toISOString();
  }

  public deleteStructured(domain: string): void {
    const filePath = this.getStructuredPath(domain);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      this.lastSavedAt = new Date().toISOString();
    }
  }

  public listStructuredDomains(prefix = ''): string[] {
    if (!fs.existsSync(this.structuredDir)) return [];
    const results: string[] = [];
    for (const entry of fs.readdirSync(this.structuredDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.enc')) continue;
      const domain = entry.name.slice(0, -4);
      if (!prefix || domain.startsWith(prefix)) {
        results.push(domain);
      }
    }
    return results.sort();
  }

  private loadVaultIndex(): StoredVaultIndexEntry[] {
    if (this.vaultIndexCache) return this.vaultIndexCache;
    const saved = this.readStructured<StoredVaultIndexEntry[]>('vault_index');
    this.vaultIndexCache = Array.isArray(saved) ? saved : [];
    return this.vaultIndexCache;
  }

  private saveVaultIndex(entries: StoredVaultIndexEntry[]): void {
    this.vaultIndexCache = entries;
    this.writeStructured('vault_index', entries);
  }

  private toPublicMeta(entry: StoredVaultIndexEntry): VaultFileRecord {
    const { blobFile: _blobFile, ...publicMeta } = entry;
    return publicMeta;
  }

  public putVaultFile(input: {
    buffer: Buffer;
    originalName: string;
    mimeType: string;
    category: VaultFileCategory;
    module: string;
    discipline?: string;
    uploadedBy: string;
    maxPerScope?: number;
  }): VaultFileRecord {
    if (!Buffer.isBuffer(input.buffer) || input.buffer.length === 0) {
      throw new Error('Nội dung tệp tải lên trống.');
    }
    if (input.buffer.length > MAX_VAULT_UPLOAD_BYTES) {
      throw new Error('Dung lượng tệp vượt quá giới hạn 50 MB.');
    }

    const safeName = sanitizeDisplayFilename(input.originalName);
    const ext = path.extname(safeName).replace(/^\./, '').toLowerCase();
    if (!ALLOWED_VAULT_EXTENSIONS.has(ext)) {
      throw new Error(`Định dạng .${ext || '?'} chưa được phép lưu trong kho tệp bảo mật.`);
    }

    const id = randomUUID();
    const blobFile = `${id}.enc`;
    const blobPath = safeJoin(this.vaultDir, blobFile);
    const encrypted = encryptBuffer(input.buffer);
    atomicWriteFile(blobPath, encrypted);

    const record: StoredVaultIndexEntry = {
      id,
      blobFile,
      originalName: safeName,
      extension: ext,
      mimeType: String(input.mimeType || 'application/octet-stream').slice(0, 120),
      category: input.category,
      module: String(input.module || 'general').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'general',
      ...(input.discipline
        ? { discipline: String(input.discipline).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) }
        : {}),
      sizeBytes: input.buffer.length,
      encryptedBytes: encrypted.length,
      sha256: sha256Hex(input.buffer),
      uploadedBy: String(input.uploadedBy || 'system').slice(0, 64),
      uploadedAt: new Date().toISOString(),
      downloadCount: 0,
      lastDownloadedAt: null,
    };

    const entries = this.loadVaultIndex();
    entries.unshift(record);

    // Optional retention cap (e.g. keep latest 30 snapshots per discipline/module)
    if (input.maxPerScope && input.maxPerScope > 0) {
      const matching = entries.filter(
        (e) =>
          e.category === record.category &&
          e.module === record.module &&
          (e.discipline || '') === (record.discipline || ''),
      );
      if (matching.length > input.maxPerScope) {
        const toRemoveIds = new Set(matching.slice(input.maxPerScope).map((e) => e.id));
        const kept: StoredVaultIndexEntry[] = [];
        for (const item of entries) {
          if (toRemoveIds.has(item.id)) {
            this.removeBlobSafe(item.blobFile);
          } else {
            kept.push(item);
          }
        }
        this.saveVaultIndex(kept);
        return this.toPublicMeta(record);
      }
    }

    this.saveVaultIndex(entries);
    return this.toPublicMeta(record);
  }

  private removeBlobSafe(blobFile: string): void {
    const clean = path.basename(blobFile);
    if (!/^[0-9a-f-]{36}\.enc$/i.test(clean)) return;
    const blobPath = safeJoin(this.vaultDir, clean);
    if (fs.existsSync(blobPath)) {
      fs.unlinkSync(blobPath);
    }
  }

  public listVaultFiles(filter?: {
    module?: string;
    category?: VaultFileCategory;
    discipline?: string;
  }): VaultFileRecord[] {
    const entries = this.loadVaultIndex();
    return entries
      .filter((entry) => {
        if (filter?.module && entry.module !== filter.module) return false;
        if (filter?.category && entry.category !== filter.category) return false;
        if (filter?.discipline && (entry.discipline || '') !== filter.discipline.toUpperCase()) return false;
        return true;
      })
      .map((entry) => this.toPublicMeta(entry));
  }

  public getVaultFileMeta(id: string): VaultFileRecord | null {
    if (!UUID_PATTERN.test(id)) return null;
    const found = this.loadVaultIndex().find((entry) => entry.id === id);
    return found ? this.toPublicMeta(found) : null;
  }

  public readVaultFile(id: string): { meta: VaultFileRecord; buffer: Buffer } | null {
    if (!UUID_PATTERN.test(id)) return null;
    const entries = this.loadVaultIndex();
    const found = entries.find((entry) => entry.id === id);
    if (!found) return null;

    const blobPath = safeJoin(this.vaultDir, path.basename(found.blobFile));
    if (!fs.existsSync(blobPath)) return null;

    const envelope = fs.readFileSync(blobPath);
    const plain = decryptBuffer(envelope);
    const actualHash = sha256Hex(plain);
    if (actualHash !== found.sha256) {
      throw new VaultDecryptError('Mã kiểm tra toàn vẹn SHA-256 của tệp không khớp.');
    }

    found.downloadCount += 1;
    found.lastDownloadedAt = new Date().toISOString();
    this.saveVaultIndex(entries);

    return { meta: this.toPublicMeta(found), buffer: plain };
  }

  public deleteVaultFile(id: string): boolean {
    if (!UUID_PATTERN.test(id)) return false;
    const entries = this.loadVaultIndex();
    const idx = entries.findIndex((entry) => entry.id === id);
    if (idx < 0) return false;
    const [removed] = entries.splice(idx, 1);
    this.removeBlobSafe(removed.blobFile);
    this.saveVaultIndex(entries);
    return true;
  }

  private getAuditFilePath(): string {
    return safeJoin(this.auditDir, 'active_audit.enc');
  }

  public loadAuditEntries(): ChainedAuditEntry[] {
    const filePath = this.getAuditFilePath();
    if (!fs.existsSync(filePath)) return [];
    const data = decryptJson<ChainedAuditEntry[]>(fs.readFileSync(filePath));
    return Array.isArray(data) ? data : [];
  }

  public saveAuditEntries(entries: ChainedAuditEntry[]): void {
    const filePath = this.getAuditFilePath();
    atomicWriteFile(filePath, encryptJson(entries));
    this.lastSavedAt = new Date().toISOString();
  }

  public archiveAuditBatch(entries: ChainedAuditEntry[]): string | null {
    if (entries.length === 0) return null;
    const monthTag = new Date().toISOString().slice(0, 7);
    const archiveName = `audit_${monthTag}_${randomBytes(3).toString('hex')}.jsonl.gz.enc`;
    const archivePath = safeJoin(this.archiveDir, archiveName);
    const jsonl = entries.map((e) => JSON.stringify(e)).join('\n') + '\n';
    const compressed = gzipSync(Buffer.from(jsonl, 'utf8'));
    atomicWriteFile(archivePath, encryptBuffer(compressed));
    this.lastSavedAt = new Date().toISOString();
    return archiveName;
  }

  public commitTransactionalState(input: {
    structuredWrites: Array<{ domain: string; value: unknown }>;
    structuredDeletes?: string[];
    auditEntries?: ChainedAuditEntry[];
  }): void {
    // 1. Validate paths and pre-encrypt every payload in memory before touching disk.
    const plannedWrites: Array<{ filePath: string; buffer: Buffer }> = [];
    const plannedPaths = new Set<string>();
    for (const item of input.structuredWrites) {
      const filePath = this.getStructuredPath(item.domain);
      plannedWrites.push({ filePath, buffer: encryptJson(item.value) });
      plannedPaths.add(filePath);
    }

    const plannedDeletes: string[] = [];
    for (const domain of input.structuredDeletes || []) {
      const filePath = this.getStructuredPath(domain);
      if (!plannedPaths.has(filePath)) {
        plannedDeletes.push(filePath);
        plannedPaths.add(filePath);
      }
    }

    let plannedAuditWrite: { filePath: string; buffer: Buffer } | null = null;
    if (input.auditEntries !== undefined) {
      const auditPath = this.getAuditFilePath();
      plannedAuditWrite = { filePath: auditPath, buffer: encryptJson(input.auditEntries) };
      plannedPaths.add(auditPath);
    }

    // 2. Snapshot prior bytes (or null if file did not exist) for byte-for-byte rollback.
    const snapshots = new Map<string, Buffer | null>();
    for (const filePath of plannedPaths) {
      snapshots.set(filePath, fs.existsSync(filePath) ? fs.readFileSync(filePath) : null);
    }
    const prevLastSavedAt = this.lastSavedAt;
    const touchedPaths: string[] = [];

    try {
      for (const item of plannedWrites) {
        touchedPaths.push(item.filePath);
        atomicWriteFile(item.filePath, item.buffer);
      }
      if (plannedAuditWrite) {
        touchedPaths.push(plannedAuditWrite.filePath);
        atomicWriteFile(plannedAuditWrite.filePath, plannedAuditWrite.buffer);
      }
      for (const deletePath of plannedDeletes) {
        if (fs.existsSync(deletePath)) {
          touchedPaths.push(deletePath);
          fs.unlinkSync(deletePath);
        }
      }
      this.lastSavedAt = new Date().toISOString();
    } catch (err) {
      // 3. Roll back every touched file to its exact prior state (and unlink newly created ones).
      for (const filePath of touchedPaths.reverse()) {
        const previous = snapshots.get(filePath);
        try {
          if (previous === null || previous === undefined) {
            if (fs.existsSync(filePath)) {
              fs.unlinkSync(filePath);
            }
          } else {
            atomicWriteFile(filePath, previous);
          }
        } catch (rollbackErr) {
          console.error(
            `[storage] Rollback failed for "${filePath}":`,
            rollbackErr instanceof Error ? rollbackErr.message : rollbackErr,
          );
        }
      }
      this.lastSavedAt = prevLastSavedAt;
      throw err;
    }
  }

  public rotateAuditEntries(maxAgeDays = HOT_AUDIT_RETENTION_DAYS): {
    archivedCount: number;
    remainingCount: number;
    archiveFile: string | null;
  } {
    const entries = this.loadAuditEntries();
    if (entries.length === 0) {
      return { archivedCount: 0, remainingCount: 0, archiveFile: null };
    }
    const cutoffMs = Date.now() - Math.max(1, maxAgeDays) * 24 * 60 * 60 * 1000;
    const toArchive: ChainedAuditEntry[] = [];
    const remaining: ChainedAuditEntry[] = [];
    for (const entry of entries) {
      const ts = Date.parse(entry.timestamp);
      if (Number.isFinite(ts) && ts < cutoffMs) {
        toArchive.push(entry);
      } else {
        remaining.push(entry);
      }
    }
    if (toArchive.length === 0) {
      return { archivedCount: 0, remainingCount: remaining.length, archiveFile: null };
    }

    const archiveFile = this.archiveAuditBatch(toArchive);
    this.saveAuditEntries(remaining);
    return {
      archivedCount: toArchive.length,
      remainingCount: remaining.length,
      archiveFile,
    };
  }

  public readArchivedAuditFiles(): Array<{ name: string; sizeBytes: number }> {
    if (!fs.existsSync(this.archiveDir)) return [];
    const list: Array<{ name: string; sizeBytes: number }> = [];
    for (const entry of fs.readdirSync(this.archiveDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.jsonl.gz.enc')) continue;
      const full = safeJoin(this.archiveDir, entry.name);
      list.push({ name: entry.name, sizeBytes: fs.statSync(full).size });
    }
    return list.sort((a, b) => b.name.localeCompare(a.name));
  }

  public verifyArchivedFile(name: string): number {
    const clean = path.basename(name);
    if (!/^audit_\d{4}-\d{2}_[0-9a-f]{6}\.jsonl\.gz\.enc$/.test(clean)) {
      throw new Error('Tên file lưu trữ audit không hợp lệ.');
    }
    const full = safeJoin(this.archiveDir, clean);
    const decrypted = decryptBuffer(fs.readFileSync(full));
    const jsonl = gunzipSync(decrypted).toString('utf8');
    return jsonl.split('\n').filter((line) => line.trim()).length;
  }

  public verifyAuditChain(entries: ChainedAuditEntry[]): AuditChainReport {
    const archivedFiles = this.readArchivedAuditFiles().length;
    if (entries.length === 0) {
      return {
        intact: true,
        checkedCount: 0,
        brokenAtSeq: null,
        tipHash: GENESIS_HASH,
        archivedFiles,
      };
    }

    // Sort oldest -> newest by seq for forward chain validation
    const asc = [...entries].sort((a, b) => a.seq - b.seq);
    for (let i = 0; i < asc.length; i += 1) {
      const current = asc[i];
      const expectedHash = computeAuditHash({
        id: current.id,
        seq: current.seq,
        timestamp: current.timestamp,
        username: current.username,
        module: current.module,
        action: current.action,
        result: current.result,
        detail: current.detail,
        prevHash: current.prevHash,
      });
      if (current.hash !== expectedHash) {
        return {
          intact: false,
          checkedCount: i + 1,
          brokenAtSeq: current.seq,
          tipHash: current.hash,
          archivedFiles,
        };
      }
      if (i > 0 && current.prevHash !== asc[i - 1].hash) {
        return {
          intact: false,
          checkedCount: i + 1,
          brokenAtSeq: current.seq,
          tipHash: current.hash,
          archivedFiles,
        };
      }
    }

    return {
      intact: true,
      checkedCount: asc.length,
      brokenAtSeq: null,
      tipHash: asc[asc.length - 1].hash,
      archivedFiles,
    };
  }

  public getStats(activeAuditCount: number): VaultStorageStats {
    const structuredBytes = getDirSizeBytes(this.structuredDir);
    const vaultBytes = getDirSizeBytes(this.vaultDir);
    const auditBytes = getDirSizeBytes(this.auditDir);
    const archiveBytes = getDirSizeBytes(this.archiveDir);
    const archivedAuditFiles = this.readArchivedAuditFiles().length;
    const vaultFileCount = this.loadVaultIndex().length;
    const baseKeyStatus = getVaultKeyStatus();
    return {
      driver: this.driver,
      configuredDriver: this.configuredDriver,
      cloudReady: true,
      keyStatus: {
        ...baseKeyStatus,
        activeDataDir: this.ephemeralIsolated ? EPHEMERAL_VAULT_DIR_NAME : path.basename(this.baseDir),
        ephemeralIsolated: this.ephemeralIsolated,
        firestorePushAllowed: this.firestorePushAllowed,
        canaryStatus: this.canaryStatus,
      },
      backupHealth: this.getBackupHealth(),
      structuredBytes,
      vaultBytes,
      auditBytes,
      archiveBytes,
      totalBytes: structuredBytes + vaultBytes + auditBytes + archiveBytes,
      vaultFileCount,
      activeAuditCount,
      archivedAuditFiles,
      retentionPolicy: {
        hotAuditDays: HOT_AUDIT_RETENTION_DAYS,
        maxSnapshotsPerDiscipline: MAX_SNAPSHOTS_PER_DISCIPLINE,
        maxUploadBytes: MAX_VAULT_UPLOAD_BYTES,
      },
      lastSavedAt: this.lastSavedAt,
    };
  }
}
