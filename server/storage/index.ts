import path from 'node:path';
import process from 'node:process';
import { getVaultKeySource } from './cryptoVault.ts';
import {
  EPHEMERAL_VAULT_DIR_NAME,
  LocalEncryptedStorageAdapter,
  safeResetEphemeralDir,
  type CanaryCheckResult,
  type StorageAdapter,
  type StorageDriver,
} from './storageAdapter.ts';

export * from './cryptoVault.ts';
export * from './storageAdapter.ts';
export * from './maintenanceLock.ts';

function resolveConfiguredDriver(): StorageDriver {
  const raw = (process.env.STORAGE_DRIVER || 'local').trim().toLowerCase();
  if (raw === 'cloud') {
    console.info(
      '[storage] Hybrid cloud sync enabled (client-side encrypted Firestore sync + local encrypted binary vault).',
    );
    return 'cloud';
  }
  return 'local';
}

function resolveRealDataDir(): string {
  const raw = (process.env.STORAGE_DATA_DIR || '').trim();
  if (raw) return path.resolve(raw);
  return path.resolve(process.cwd(), '.ei_vault_data');
}

const configuredDriver = resolveConfiguredDriver();
const keySource = getVaultKeySource();
const realDataDir = resolveRealDataDir();

let activeStorage: LocalEncryptedStorageAdapter;
let startupCanaryResult: CanaryCheckResult | null = null;

if (keySource === 'ephemeral') {
  // Fixed hardcoded path (never from env) + symlink/overlap check before wiping.
  const fixedEphemeralDir = path.resolve(process.cwd(), EPHEMERAL_VAULT_DIR_NAME);
  safeResetEphemeralDir(fixedEphemeralDir, realDataDir);
  activeStorage = new LocalEncryptedStorageAdapter(fixedEphemeralDir, configuredDriver, {
    ephemeralIsolated: true,
    firestorePushAllowed: false,
  });
  activeStorage.setCanaryStatus('ephemeral_skipped');
} else {
  activeStorage = new LocalEncryptedStorageAdapter(realDataDir, configuredDriver, {
    ephemeralIsolated: false,
    firestorePushAllowed: true,
  });
  const confirmNoEnc = process.env.CONFIRM_INIT_KEY_CHECK_WITHOUT_ENC === 'true';
  startupCanaryResult = activeStorage.verifyOrInitKeyCanary({
    confirmInitWithoutEnc: confirmNoEnc,
  });
  if (startupCanaryResult.status === 'created') {
    console.info('[vault] Đã tạo mới key_check.enc cho kho rỗng.');
  } else if (startupCanaryResult.status === 'upgraded_verified') {
    console.info(
      `[vault] Nâng cấp thành công: đã giải mã thử ${startupCanaryResult.checkedEncryptedFiles} tệp .enc ` +
        `(bỏ qua ${startupCanaryResult.skippedNonEncryptedFiles} tệp không mã hóa) và tạo key_check.enc.`,
    );
  } else if (startupCanaryResult.status === 'upgraded_confirmed_no_enc') {
    console.warn(
      '[vault] CẢNH BÁO: đã tạo key_check.enc theo cờ xác nhận một lần CONFIRM_INIT_KEY_CHECK_WITHOUT_ENC=true ' +
        `(kho có ${startupCanaryResult.skippedNonEncryptedFiles} tệp thường, 0 tệp .enc). Hãy gỡ cờ này ngay sau khi khởi động.`,
    );
  } else {
    console.info('[vault] Đã xác minh key_check.enc hợp lệ.');
  }
}

export const storage: StorageAdapter = activeStorage;
export const startupCanarySummary: CanaryCheckResult | null = startupCanaryResult;
