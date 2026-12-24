import { randomBytes, randomUUID } from 'node:crypto';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  VaultDecryptError,
  decryptBuffer,
  decryptJson,
  encryptBuffer,
  encryptJson,
  getVaultKeyStatus,
  sha256Hex,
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
const GENESIS_HASH = '0'.repeat(64);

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
  private readonly baseDir: string;
  private readonly structuredDir: string;
  private readonly vaultDir: string;
  private readonly auditDir: string;
  private readonly archiveDir: string;
  private readonly configuredDriver: StorageDriver;
  private lastSavedAt: string | null = null;
  private vaultIndexCache: StoredVaultIndexEntry[] | null = null;

  constructor(baseDir: string, configuredDriver: StorageDriver = 'local') {
    this.baseDir = path.resolve(baseDir);
    this.structuredDir = safeJoin(this.baseDir, 'structured');
    this.vaultDir = safeJoin(this.baseDir, 'vault');
    this.auditDir = safeJoin(this.baseDir, 'audit');
    this.archiveDir = safeJoin(this.baseDir, 'audit', 'archive');
    this.configuredDriver = configuredDriver;

    for (const dir of [this.baseDir, this.structuredDir, this.vaultDir, this.auditDir, this.archiveDir]) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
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
    try {
      const envelope = fs.readFileSync(filePath);
      return decryptJson<T>(envelope);
    } catch (err) {
      if (err instanceof VaultDecryptError) {
        console.warn(`[storage] Skipped unreadable structured domain "${domain}": ${err.message}`);
        return null;
      }
      throw err;
    }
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
    try {
      const data = decryptJson<ChainedAuditEntry[]>(fs.readFileSync(filePath));
      return Array.isArray(data) ? data : [];
    } catch (err) {
      if (err instanceof VaultDecryptError) {
        console.warn(`[storage] Skipped unreadable audit log: ${err.message}`);
        return [];
      }
      throw err;
    }
  }

  public saveAuditEntries(entries: ChainedAuditEntry[]): void {
    const filePath = this.getAuditFilePath();
    atomicWriteFile(filePath, encryptJson(entries));
    this.lastSavedAt = new Date().toISOString();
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

    const monthTag = new Date().toISOString().slice(0, 7);
    const archiveName = `audit_${monthTag}_${randomBytes(3).toString('hex')}.jsonl.gz.enc`;
    const archivePath = safeJoin(this.archiveDir, archiveName);
    const jsonl = toArchive.map((e) => JSON.stringify(e)).join('\n') + '\n';
    const compressed = gzipSync(Buffer.from(jsonl, 'utf8'));
    atomicWriteFile(archivePath, encryptBuffer(compressed));
    this.saveAuditEntries(remaining);
    return {
      archivedCount: toArchive.length,
      remainingCount: remaining.length,
      archiveFile: archiveName,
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
    return {
      driver: this.driver,
      configuredDriver: this.configuredDriver,
      cloudReady: true,
      keyStatus: getVaultKeyStatus(),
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
