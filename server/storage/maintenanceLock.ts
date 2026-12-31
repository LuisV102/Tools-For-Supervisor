import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import process from 'node:process';

export const DEFAULT_WRITE_LOCK_TTL_SECONDS = 180;
export const MIN_WRITE_LOCK_TTL_SECONDS = 30;
export const MAX_WRITE_LOCK_TTL_SECONDS = 1800;
export const DEFAULT_DRAIN_TIMEOUT_MS = 15_000;

export interface WriteLockPublicStatus {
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

interface InternalLockState {
  locked: boolean;
  lockId: string | null;
  reason: string | null;
  lockedBy: string | null;
  lockedAtMs: number | null;
  expiresAtMs: number | null;
  lastRenewedAtMs: number | null;
  ttlSeconds: number;
  expiredWhileHeld: boolean;
}

function clampTtlSeconds(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_WRITE_LOCK_TTL_SECONDS;
  return Math.max(
    MIN_WRITE_LOCK_TTL_SECONDS,
    Math.min(MAX_WRITE_LOCK_TTL_SECONDS, Math.floor(num)),
  );
}

function sha256Digest(value: string) {
  return createHash('sha256').update(value, 'utf8').digest();
}

export function isBackupTokenConfigured(): boolean {
  const configured = (process.env.BACKUP_LOCK_TOKEN || '').trim();
  return configured.length >= 16;
}

/**
 * Constant-time verification of X-Backup-Token against BACKUP_LOCK_TOKEN env var.
 * Returns false if env var is unset or shorter than 16 chars (fail closed).
 */
export function verifyBackupToken(provided: string | undefined | null): boolean {
  const expected = (process.env.BACKUP_LOCK_TOKEN || '').trim();
  const actual = typeof provided === 'string' ? provided.trim() : '';
  if (expected.length < 16 || !actual) return false;
  return timingSafeEqual(sha256Digest(expected), sha256Digest(actual));
}

export class MaintenanceWriteLock {
  private inFlightWrites = 0;
  private state: InternalLockState = {
    locked: false,
    lockId: null,
    reason: null,
    lockedBy: null,
    lockedAtMs: null,
    expiresAtMs: null,
    lastRenewedAtMs: null,
    ttlSeconds: DEFAULT_WRITE_LOCK_TTL_SECONDS,
    expiredWhileHeld: false,
  };

  private expireIfNeeded(): void {
    if (
      this.state.locked &&
      this.state.expiresAtMs !== null &&
      Date.now() >= this.state.expiresAtMs
    ) {
      console.warn(
        `[write-lock] Khóa ghi tạm đã tự hết hạn (TTL ${this.state.ttlSeconds}s, lý do: "${this.state.reason || 'backup'}"). ` +
          'Bản sao lưu đang chạy (nếu còn) phải được đánh dấu KHÔNG đạt.',
      );
      this.state.locked = false;
      this.state.lockId = null;
      this.state.reason = null;
      this.state.lockedBy = null;
      this.state.lockedAtMs = null;
      this.state.expiresAtMs = null;
      this.state.lastRenewedAtMs = null;
      this.state.expiredWhileHeld = true;
    }
  }

  public isWriteLocked(): boolean {
    this.expireIfNeeded();
    return this.state.locked;
  }

  public beginWrite(): boolean {
    this.expireIfNeeded();
    if (this.state.locked) return false;
    this.inFlightWrites += 1;
    return true;
  }

  public endWrite(): void {
    this.inFlightWrites = Math.max(0, this.inFlightWrites - 1);
  }

  public async runWithWriteSlot<T>(fn: () => Promise<T> | T): Promise<{ ok: true; value: T } | { ok: false; status: WriteLockPublicStatus }> {
    if (!this.beginWrite()) {
      return { ok: false, status: this.getStatus() };
    }
    try {
      const value = await fn();
      return { ok: true, value };
    } finally {
      this.endWrite();
    }
  }

  public getStatus(): WriteLockPublicStatus {
    this.expireIfNeeded();
    const now = Date.now();
    const remainingMs =
      this.state.locked && this.state.expiresAtMs !== null
        ? Math.max(0, this.state.expiresAtMs - now)
        : 0;
    return {
      locked: this.state.locked,
      reason: this.state.reason,
      lockedBy: this.state.lockedBy,
      lockedAt: this.state.lockedAtMs ? new Date(this.state.lockedAtMs).toISOString() : null,
      expiresAt: this.state.expiresAtMs ? new Date(this.state.expiresAtMs).toISOString() : null,
      lastRenewedAt: this.state.lastRenewedAtMs ? new Date(this.state.lastRenewedAtMs).toISOString() : null,
      ttlSeconds: this.state.ttlSeconds,
      remainingSeconds: Math.ceil(remainingMs / 1000),
      inFlightWrites: this.inFlightWrites,
      expiredWhileHeld: this.state.expiredWhileHeld,
      backupTokenConfigured: isBackupTokenConfigured(),
    };
  }

  public async acquire(input: {
    ttlSeconds?: number;
    reason?: string;
    actor: string;
    drainTimeoutMs?: number;
  }): Promise<
    | { ok: true; lockId: string; status: WriteLockPublicStatus }
    | { ok: false; code: 'already_locked' | 'drain_timeout'; error: string; status: WriteLockPublicStatus }
  > {
    this.expireIfNeeded();
    if (this.state.locked) {
      return {
        ok: false,
        code: 'already_locked',
        error: 'Kho đang bị khóa ghi bởi một phiên sao lưu khác.',
        status: this.getStatus(),
      };
    }

    const ttlSeconds = clampTtlSeconds(input.ttlSeconds);
    const now = Date.now();
    const lockId = randomBytes(16).toString('hex');
    this.state = {
      locked: true,
      lockId,
      reason: String(input.reason || 'restic backup').trim().slice(0, 120) || 'restic backup',
      lockedBy: String(input.actor || 'backup').slice(0, 64),
      lockedAtMs: now,
      expiresAtMs: now + ttlSeconds * 1000,
      lastRenewedAtMs: now,
      ttlSeconds,
      expiredWhileHeld: false,
    };

    // Wait until any in-flight write operations finish draining.
    const drainTimeoutMs = Math.max(
      100,
      Math.min(60_000, Number(input.drainTimeoutMs) || DEFAULT_DRAIN_TIMEOUT_MS),
    );
    const deadline = Date.now() + drainTimeoutMs;
    while (this.inFlightWrites > 0) {
      if (Date.now() >= deadline) {
        this.state.locked = false;
        this.state.lockId = null;
        this.state.reason = null;
        this.state.lockedBy = null;
        this.state.lockedAtMs = null;
        this.state.expiresAtMs = null;
        this.state.lastRenewedAtMs = null;
        return {
          ok: false,
          code: 'drain_timeout',
          error: `Hết thời gian chờ ${this.inFlightWrites} lệnh ghi đang dở hoàn tất.`,
          status: this.getStatus(),
        };
      }
      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    return { ok: true, lockId, status: this.getStatus() };
  }

  public renew(input: {
    lockId: string;
    ttlSeconds?: number;
  }):
    | { ok: true; status: WriteLockPublicStatus }
    | { ok: false; code: 'lock_expired' | 'invalid_lock'; error: string; status: WriteLockPublicStatus } {
    this.expireIfNeeded();
    if (!this.state.locked) {
      return {
        ok: false,
        code: 'lock_expired',
        error: 'Khóa ghi tạm đã hết hạn hoặc đã được mở trước đó — bản sao lưu này phải được đánh dấu KHÔNG đạt.',
        status: this.getStatus(),
      };
    }
    if (!input.lockId || !this.state.lockId || input.lockId !== this.state.lockId) {
      return {
        ok: false,
        code: 'invalid_lock',
        error: 'Mã phiên khóa ghi (lockId) không khớp.',
        status: this.getStatus(),
      };
    }
    const ttlSeconds = clampTtlSeconds(input.ttlSeconds ?? this.state.ttlSeconds);
    const now = Date.now();
    this.state.ttlSeconds = ttlSeconds;
    this.state.lastRenewedAtMs = now;
    this.state.expiresAtMs = now + ttlSeconds * 1000;
    return { ok: true, status: this.getStatus() };
  }

  public release(input: {
    lockId?: string;
    forceAdmin?: boolean;
  }):
    | { ok: true; expiredBeforeRelease: boolean; status: WriteLockPublicStatus }
    | { ok: false; code: 'invalid_lock'; error: string; status: WriteLockPublicStatus } {
    this.expireIfNeeded();
    if (!this.state.locked) {
      const expiredBeforeRelease = this.state.expiredWhileHeld;
      return { ok: true, expiredBeforeRelease, status: this.getStatus() };
    }
    if (!input.forceAdmin && (!input.lockId || input.lockId !== this.state.lockId)) {
      return {
        ok: false,
        code: 'invalid_lock',
        error: 'Không thể mở khóa ghi vì lockId không khớp.',
        status: this.getStatus(),
      };
    }
    this.state.locked = false;
    this.state.lockId = null;
    this.state.reason = null;
    this.state.lockedBy = null;
    this.state.lockedAtMs = null;
    this.state.expiresAtMs = null;
    this.state.lastRenewedAtMs = null;
    this.state.expiredWhileHeld = false;
    return { ok: true, expiredBeforeRelease: false, status: this.getStatus() };
  }
}

export const maintenanceLock = new MaintenanceWriteLock();
