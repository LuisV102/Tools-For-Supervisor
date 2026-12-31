import 'dotenv/config';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
} from 'node:crypto';
import { Buffer } from 'node:buffer';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import dotenv from 'dotenv';

const ENVELOPE_MAGIC = Buffer.from('EIV1', 'ascii');
const BACKUP_MAGIC = Buffer.from('EIB1', 'ascii');
const IV_BYTES = 12;
const TAG_BYTES = 16;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
// Keep this salt unchanged so existing legacy passphrase-derived vaults can still be decrypted during migration.
const KEY_DERIVE_SALT = Buffer.from('ei-automation-suite-vault-kdf-v1', 'utf8');

export const KEY_CHECK_FORMAT = 'ei-vault-key-check-v1';

export type VaultKeySource = 'env_32b' | 'env_legacy_passphrase' | 'ephemeral';
export type VaultCanaryStatus =
  | 'verified'
  | 'created'
  | 'upgraded_verified'
  | 'upgraded_confirmed_no_enc'
  | 'ephemeral_skipped';

export class VaultDecryptError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VaultDecryptError';
  }
}

export class VaultStartupError extends Error {
  public readonly details?: string[];
  constructor(message: string, details?: string[]) {
    super(message);
    this.name = 'VaultStartupError';
    this.details = details;
  }
}

export interface VaultKeyStatus {
  algorithm: 'AES-256-GCM';
  persistentKeyConfigured: boolean;
  keySource: VaultKeySource;
  keyFingerprint: string;
  activeDataDir?: string;
  ephemeralIsolated?: boolean;
  firestorePushAllowed?: boolean;
  canaryStatus?: VaultCanaryStatus;
}

export interface ResolvedMasterKey {
  key: Buffer;
  source: VaultKeySource;
}

/**
 * Pure key resolution helper so both server startup and automated branch tests
 * execute the exact same fail-closed validation logic.
 */
export function resolveMasterKeyFromEnv(
  env: Record<string, string | undefined> = process.env,
): ResolvedMasterKey {
  const raw = (env.VAULT_MASTER_KEY || '').trim();

  if (!raw) {
    const allowEphemeral =
      env.ALLOW_EPHEMERAL_KEY === 'true' && env.NODE_ENV !== 'production';

    if (!allowEphemeral) {
      throw new VaultStartupError(
        'Thiếu VAULT_MASTER_KEY. Tạo khóa bằng: openssl rand -base64 32, ' +
          'cất một bản ở nơi an toàn tách khỏi bản sao lưu rồi khai báo biến môi trường VAULT_MASTER_KEY.',
      );
    }

    console.warn(
      '[vault] CẢNH BÁO: đang dùng khóa tạm (ALLOW_EPHEMERAL_KEY=true). ' +
        'Máy chủ sẽ dùng thư mục tạm riêng (.ei_vault_ephemeral/), không chạm kho thật và tắt đẩy lên Firestore. ' +
        'Dữ liệu trong phiên khóa tạm sẽ bị xóa sạch khi khởi động lại.',
    );
    return { key: randomBytes(KEY_BYTES), source: 'ephemeral' };
  }

  // Strict 32-byte canonical Base64 check (rejects truncated/corrupted Base64 strings).
  if (/^[A-Za-z0-9+/]{43}=$/.test(raw)) {
    const maybeBase64 = Buffer.from(raw, 'base64');
    if (maybeBase64.length === KEY_BYTES && maybeBase64.toString('base64') === raw) {
      return { key: maybeBase64, source: 'env_32b' };
    }
  }

  // Strict 64-character Hex check (32 bytes).
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return { key: Buffer.from(raw, 'hex'), source: 'env_32b' };
  }

  // Reject weak strings or mistyped keys unless explicitly migrating an older passphrase-derived vault.
  if (env.ALLOW_LEGACY_PASSPHRASE_KEY === 'true') {
    console.warn(
      '[vault] CẢNH BÁO: đang dùng VAULT_MASTER_KEY dạng mật khẩu cũ (ALLOW_LEGACY_PASSPHRASE_KEY=true). ' +
        'Hãy sớm mã hóa lại kho sang khóa 32 byte ngẫu nhiên (openssl rand -base64 32) và tắt cờ này.',
    );
    return {
      key: scryptSync(raw, KEY_DERIVE_SALT, KEY_BYTES),
      source: 'env_legacy_passphrase',
    };
  }

  const rawLegacyFlag = (env.ALLOW_LEGACY_PASSPHRASE_KEY || '').trim();
  const legacyFlagHint =
    rawLegacyFlag && rawLegacyFlag !== 'false'
      ? " (Lưu ý: biến ALLOW_LEGACY_PASSPHRASE_KEY hiện đang có giá trị khác 'true' nên chưa được bật — hãy sửa thành đúng 'true' hoặc xóa biến này trong Secrets.)"
      : '';

  throw new VaultStartupError(
    'VAULT_MASTER_KEY không đúng định dạng khóa 32 byte (base64 chuẩn 44 ký tự hoặc hex 64 ký tự). ' +
      'Hệ thống đã dừng để tránh nhận nhầm khóa gõ thiếu ký tự hoặc mật khẩu yếu. ' +
      'Nếu cần mở dữ liệu cũ từng mã hóa bằng mật khẩu, hãy đặt tạm ALLOW_LEGACY_PASSPHRASE_KEY=true.' +
      legacyFlagHint,
  );
}

// Strictly non-production preview safeguard: if the host Secrets UI accidentally holds a
// non-boolean value (neither 'true' nor 'false') for ALLOW_LEGACY_PASSPHRASE_KEY, defer to
// the local gitignored .env file when it explicitly enables legacy migration. Never runs in
// production and never overrides an explicit 'false'.
if (process.env.NODE_ENV !== 'production') {
  const rawHostLegacy = (process.env.ALLOW_LEGACY_PASSPHRASE_KEY || '').trim();
  if (rawHostLegacy && rawHostLegacy !== 'true' && rawHostLegacy !== 'false') {
    const localEnvPath = path.resolve(process.cwd(), '.env');
    if (fs.existsSync(localEnvPath)) {
      const parsedLocalEnv = dotenv.parse(fs.readFileSync(localEnvPath, 'utf8'));
      if (parsedLocalEnv.ALLOW_LEGACY_PASSPHRASE_KEY === 'true') {
        console.warn(
          '[vault] CẢNH BÁO (chỉ preview): biến ALLOW_LEGACY_PASSPHRASE_KEY trong Secrets đang chứa giá trị không phải true/false. ' +
            'Tạm dùng ALLOW_LEGACY_PASSPHRASE_KEY=true từ file .env cục bộ để mở khóa cũ; hãy sửa lại giá trị trong Secrets hoặc nâng cấp VAULT_MASTER_KEY lên 32 byte Base64/Hex.',
        );
        process.env.ALLOW_LEGACY_PASSPHRASE_KEY = 'true';
      }
    }
  }
}

const resolvedKey = resolveMasterKeyFromEnv(process.env);
const masterKey = resolvedKey.key;
const masterKeySource = resolvedKey.source;
const masterKeyFingerprint = createHash('sha256')
  .update(masterKey)
  .digest('hex')
  .slice(0, 12);

export function getVaultKeySource(): VaultKeySource {
  return masterKeySource;
}

export function getVaultKeyStatus(): VaultKeyStatus {
  return {
    algorithm: 'AES-256-GCM',
    persistentKeyConfigured: masterKeySource !== 'ephemeral',
    keySource: masterKeySource,
    keyFingerprint: masterKeyFingerprint,
    ephemeralIsolated: masterKeySource === 'ephemeral',
    firestorePushAllowed: masterKeySource !== 'ephemeral',
  };
}

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

export function encryptBufferWithKey(plain: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([ENVELOPE_MAGIC, iv, authTag, encrypted]);
}

export function decryptBufferWithKey(envelope: Buffer, key: Buffer): Buffer {
  const minLen = ENVELOPE_MAGIC.length + IV_BYTES + TAG_BYTES;
  if (envelope.length < minLen || !envelope.subarray(0, 4).equals(ENVELOPE_MAGIC)) {
    throw new VaultDecryptError('Định dạng tệp mã hóa không hợp lệ.');
  }
  const ivStart = ENVELOPE_MAGIC.length;
  const tagStart = ivStart + IV_BYTES;
  const dataStart = tagStart + TAG_BYTES;
  const iv = envelope.subarray(ivStart, tagStart);
  const authTag = envelope.subarray(tagStart, dataStart);
  const ciphertext = envelope.subarray(dataStart);
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new VaultDecryptError('Không thể giải mã dữ liệu (khóa mã hóa không khớp hoặc tệp đã bị thay đổi).');
  }
}

export function encryptBuffer(plain: Buffer): Buffer {
  return encryptBufferWithKey(plain, masterKey);
}

export function decryptBuffer(envelope: Buffer): Buffer {
  return decryptBufferWithKey(envelope, masterKey);
}

export function encryptJson(value: unknown): Buffer {
  const jsonBytes = Buffer.from(JSON.stringify(value), 'utf8');
  return encryptBuffer(jsonBytes);
}

export function decryptJson<T>(envelope: Buffer): T {
  const plain = decryptBuffer(envelope);
  return JSON.parse(plain.toString('utf8')) as T;
}

export function encryptWithPassphrase(plain: Buffer, passphrase: string): Buffer {
  if (typeof passphrase !== 'string' || passphrase.length < 8) {
    throw new Error('Mật khẩu sao lưu cần ít nhất 8 ký tự.');
  }
  const salt = randomBytes(SALT_BYTES);
  const derivedKey = scryptSync(passphrase, salt, KEY_BYTES);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', derivedKey, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([BACKUP_MAGIC, salt, iv, authTag, encrypted]);
}

export function decryptWithPassphrase(envelope: Buffer, passphrase: string): Buffer {
  const minLen = BACKUP_MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES;
  if (envelope.length < minLen || !envelope.subarray(0, 4).equals(BACKUP_MAGIC)) {
    throw new VaultDecryptError('Tệp sao lưu không đúng định dạng (.eibak).');
  }
  const saltStart = BACKUP_MAGIC.length;
  const ivStart = saltStart + SALT_BYTES;
  const tagStart = ivStart + IV_BYTES;
  const dataStart = tagStart + TAG_BYTES;
  const salt = envelope.subarray(saltStart, ivStart);
  const iv = envelope.subarray(ivStart, tagStart);
  const authTag = envelope.subarray(tagStart, dataStart);
  const ciphertext = envelope.subarray(dataStart);
  const derivedKey = scryptSync(passphrase, salt, KEY_BYTES);
  try {
    const decipher = createDecipheriv('aes-256-gcm', derivedKey, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new VaultDecryptError('Mật khẩu giải mã sao lưu không đúng hoặc tệp đã bị hỏng.');
  }
}
