import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
} from 'node:crypto';
import { Buffer } from 'node:buffer';
import process from 'node:process';

const ENVELOPE_MAGIC = Buffer.from('EIV1', 'ascii');
const BACKUP_MAGIC = Buffer.from('EIB1', 'ascii');
const IV_BYTES = 12;
const TAG_BYTES = 16;
const SALT_BYTES = 16;
const KEY_BYTES = 32;
const KEY_DERIVE_SALT = Buffer.from('ei-automation-suite-vault-kdf-v1', 'utf8');

export class VaultDecryptError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VaultDecryptError';
  }
}

export interface VaultKeyStatus {
  algorithm: 'AES-256-GCM';
  persistentKeyConfigured: boolean;
  keySource: 'env' | 'ephemeral';
  keyFingerprint: string;
}

function resolveMasterKey(): { key: Buffer; source: 'env' | 'ephemeral' } {
  const raw = (process.env.VAULT_MASTER_KEY || '').trim();
  if (!raw) {
    // Ephemeral CSPRNG key keeps data encrypted in memory/disk during preview without hardcoding secrets.
    return { key: randomBytes(KEY_BYTES), source: 'ephemeral' };
  }
  const maybeBase64 = Buffer.from(raw, 'base64');
  if (maybeBase64.length === KEY_BYTES && maybeBase64.toString('base64') === raw) {
    return { key: maybeBase64, source: 'env' };
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return { key: Buffer.from(raw, 'hex'), source: 'env' };
  }
  return {
    key: scryptSync(raw, KEY_DERIVE_SALT, KEY_BYTES),
    source: 'env',
  };
}

const resolvedKey = resolveMasterKey();
const masterKey = resolvedKey.key;
const masterKeySource = resolvedKey.source;
const masterKeyFingerprint = createHash('sha256')
  .update(masterKey)
  .digest('hex')
  .slice(0, 12);

export function getVaultKeyStatus(): VaultKeyStatus {
  return {
    algorithm: 'AES-256-GCM',
    persistentKeyConfigured: masterKeySource === 'env',
    keySource: masterKeySource,
    keyFingerprint: masterKeyFingerprint,
  };
}

export function sha256Hex(input: string | Buffer): string {
  return createHash('sha256').update(input).digest('hex');
}

export function encryptBuffer(plain: Buffer): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', masterKey, iv);
  const encrypted = Buffer.concat([cipher.update(plain), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([ENVELOPE_MAGIC, iv, authTag, encrypted]);
}

export function decryptBuffer(envelope: Buffer): Buffer {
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
    const decipher = createDecipheriv('aes-256-gcm', masterKey, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new VaultDecryptError('Không thể giải mã dữ liệu (khóa mã hóa không khớp hoặc tệp đã bị thay đổi).');
  }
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
