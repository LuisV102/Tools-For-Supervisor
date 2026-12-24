// Client-side end-to-end encryption using Web Crypto (AES-256-GCM + PBKDF2-SHA-256).
// Passphrases and derived keys live strictly in JS memory and are never persisted.

export const CLOUD_KDF_ITERATIONS = 210000;
export const CLOUD_ENCRYPTION_SCHEME = 'AES-256-GCM+PBKDF2-SHA256' as const;
// Keep raw plaintext per shard <= 450 KB so base64 ciphertext stays well under Firestore's 1 MiB limit.
export const MAX_SHARD_PLAIN_BYTES = 450 * 1024;

export interface EncryptedEnvelope {
  cipherAlg: 'AES-256-GCM';
  kdfIterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  sha256: string;
  plainBytes: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

export async function sha256HexBytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', toArrayBuffer(bytes));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptUtf8ToEnvelope(
  plainText: string,
  passphrase: string,
): Promise<EncryptedEnvelope> {
  if (passphrase.length < 8) {
    throw new Error('Mật khẩu đồng bộ đám mây cần tối thiểu 8 ký tự.');
  }
  const plainBytes = encoder.encode(plainText);
  if (plainBytes.length === 0 || plainBytes.length > 2000000) {
    throw new Error('Kích thước phân mảnh mã hóa không hợp lệ.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, CLOUD_KDF_ITERATIONS);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(plainBytes),
  );
  const cipherBytes = new Uint8Array(cipherBuffer);
  const ciphertextB64 = bytesToBase64(cipherBytes);
  if (ciphertextB64.length > 900000) {
    throw new Error('Phân mảnh sau mã hóa vượt ngưỡng an toàn Firestore.');
  }
  const sha256 = await sha256HexBytes(plainBytes);
  return {
    cipherAlg: 'AES-256-GCM',
    kdfIterations: CLOUD_KDF_ITERATIONS,
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64,
    sha256,
    plainBytes: plainBytes.length,
  };
}

export async function decryptEnvelopeToUtf8(
  envelope: EncryptedEnvelope,
  passphrase: string,
): Promise<string> {
  if (passphrase.length < 8) {
    throw new Error('Mật khẩu đồng bộ đám mây cần tối thiểu 8 ký tự.');
  }
  const salt = base64ToBytes(envelope.saltB64);
  const iv = base64ToBytes(envelope.ivB64);
  const cipherBytes = base64ToBytes(envelope.ciphertextB64);
  const key = await deriveAesKey(passphrase, salt, envelope.kdfIterations || CLOUD_KDF_ITERATIONS);

  let plainBuffer: ArrayBuffer;
  try {
    plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(cipherBytes),
    );
  } catch {
    throw new Error('Mật khẩu đồng bộ không đúng hoặc dữ liệu đám mây đã bị thay đổi.');
  }

  const plainBytes = new Uint8Array(plainBuffer);
  const digest = await sha256HexBytes(plainBytes);
  if (digest !== envelope.sha256) {
    throw new Error('Kiểm tra toàn vẹn SHA-256 trên dữ liệu đám mây thất bại.');
  }
  return decoder.decode(plainBytes);
}

export function splitUtf8IntoShards(
  text: string,
  maxBytes = MAX_SHARD_PLAIN_BYTES,
): string[] {
  const bytes = encoder.encode(text);
  if (bytes.length <= maxBytes) {
    return [text];
  }
  const shards: string[] = [];
  let offset = 0;
  while (offset < bytes.length) {
    let end = Math.min(offset + maxBytes, bytes.length);
    // Avoid slicing inside a multi-byte UTF-8 sequence (continuation bytes start with 10xxxxxx).
    while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) {
      end -= 1;
    }
    if (end <= offset) {
      end = Math.min(offset + maxBytes, bytes.length);
    }
    shards.push(decoder.decode(bytes.subarray(offset, end)));
    offset = end;
  }
  return shards;
}
