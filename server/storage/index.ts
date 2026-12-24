import path from 'node:path';
import process from 'node:process';
import {
  LocalEncryptedStorageAdapter,
  type StorageAdapter,
  type StorageDriver,
} from './storageAdapter.ts';

export * from './cryptoVault.ts';
export * from './storageAdapter.ts';

function resolveConfiguredDriver(): StorageDriver {
  const raw = (process.env.STORAGE_DRIVER || 'local').trim().toLowerCase();
  if (raw === 'cloud') {
    console.info(
      '[storage] Hybrid cloud sync enabled (Firestore E2E encrypted sync + local encrypted binary vault).',
    );
    return 'cloud';
  }
  return 'local';
}

function resolveDataDir(): string {
  const raw = (process.env.STORAGE_DATA_DIR || '').trim();
  if (raw) return path.resolve(raw);
  return path.resolve(process.cwd(), '.ei_vault_data');
}

const configuredDriver = resolveConfiguredDriver();
export const storage: StorageAdapter = new LocalEncryptedStorageAdapter(
  resolveDataDir(),
  configuredDriver,
);
