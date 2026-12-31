import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Cloud,
  Download,
  Eye,
  EyeOff,
  HardDrive,
  Lock,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  deleteVaultFile,
  downloadResticScript,
  downloadVaultFile,
  exportEncryptedBackup,
  fetchStorageStatus,
  fetchVaultFiles,
  forceReleaseWriteLock,
  restoreEncryptedBackup,
  rotateAuditArchive,
  uploadVaultFile,
  verifyAllVaultFiles,
  verifyAuditIntegrity,
} from '../services/authApi';
import type {
  AuditChainReport,
  VaultFileCategory,
  VaultFileRecord,
  VaultIntegrityDrillReport,
  VaultStorageStats,
  WriteLockStatus,
} from '../types/auth';
import type { LanguageCode } from '../types/preferences';
import CloudSyncPanel from './CloudSyncPanel';

interface StorageSecurityTabProps {
  language: LanguageCode;
  onNotice: (notice: { type: 'ok' | 'err'; text: string } | null) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export default function StorageSecurityTab({ language, onNotice }: StorageSecurityTabProps) {
  const isEn = language === 'en';
  const [stats, setStats] = useState<VaultStorageStats | null>(null);
  const [integrity, setIntegrity] = useState<AuditChainReport | null>(null);
  const [writeLock, setWriteLock] = useState<WriteLockStatus | null>(null);
  const [drillReport, setDrillReport] = useState<VaultIntegrityDrillReport | null>(null);
  const [confirmForceUnlock, setConfirmForceUnlock] = useState(false);
  const [files, setFiles] = useState<VaultFileRecord[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | VaultFileCategory>('all');
  const [uploadCategory, setUploadCategory] = useState<VaultFileCategory>('pdf');
  const [uploadModule, setUploadModule] = useState('server_drawing_sync');
  const [backupPassword, setBackupPassword] = useState('');
  const [showBackupPassword, setShowBackupPassword] = useState(false);
  const [restorePassword, setRestorePassword] = useState('');
  const [showRestorePassword, setShowRestorePassword] = useState(false);
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  async function loadAll(nextCat: 'all' | VaultFileCategory = categoryFilter) {
    setLoading(true);
    try {
      const [statusRes, filesRes] = await Promise.all([
        fetchStorageStatus(),
        fetchVaultFiles(nextCat === 'all' ? undefined : { category: nextCat }),
      ]);
      setStats(statusRes.stats);
      setIntegrity(statusRes.integrity);
      setWriteLock(statusRes.writeLock ?? null);
      setFiles(filesRes.files);
    } catch (err) {
      onNotice({
        type: 'err',
        text: err instanceof Error ? err.message : isEn ? 'Failed to load storage status.' : 'Không tải được trạng thái kho lưu trữ.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll(categoryFilter);
  }, [categoryFilter]);

  async function handleVerifyChain() {
    setBusy(true);
    onNotice(null);
    try {
      const res = await verifyAuditIntegrity();
      setIntegrity(res.integrity);
      onNotice({
        type: res.integrity.intact ? 'ok' : 'err',
        text: res.integrity.intact
          ? isEn
            ? `Audit hash chain verified intact (${res.integrity.checkedCount} entries).`
            : `Chuỗi mã băm nhật ký nguyên vẹn (${res.integrity.checkedCount} bản ghi).`
          : isEn
            ? `Integrity mismatch detected at sequence #${res.integrity.brokenAtSeq}.`
            : `Phát hiện sai lệch toàn vẹn tại bản ghi #${res.integrity.brokenAtSeq}.`,
      });
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Lỗi kiểm tra.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyAllVault() {
    setBusy(true);
    onNotice(null);
    try {
      const { report } = await verifyAllVaultFiles();
      setDrillReport(report);
      onNotice({
        type: report.ok ? 'ok' : 'err',
        text: report.ok
          ? isEn
            ? `Full vault check passed: ${report.checkedEncryptedCount} encrypted files verified (${report.skippedNonEncryptedCount} non-encrypted skipped).`
            : `Kiểm tra toàn vẹn đạt: ${report.checkedEncryptedCount} tệp mã hóa (.enc) hợp lệ (bỏ qua ${report.skippedNonEncryptedCount} tệp không mã hóa).`
          : isEn
            ? `Integrity errors detected in ${report.failedFiles.length} encrypted file(s).`
            : `Phát hiện lỗi toàn vẹn tại ${report.failedFiles.length} tệp mã hóa.`,
      });
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Lỗi kiểm tra kho.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleForceUnlock() {
    setBusy(true);
    onNotice(null);
    try {
      const res = await forceReleaseWriteLock();
      setWriteLock(res.writeLock);
      setConfirmForceUnlock(false);
      onNotice({
        type: 'ok',
        text: isEn
          ? 'Maintenance write lock released.'
          : 'Đã mở lại khóa ghi tạm của kho dữ liệu.',
      });
    } catch (err) {
      setConfirmForceUnlock(false);
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Không mở được khóa ghi.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadRestic(platform: 'windows' | 'linux', mode: 'backup' | 'restore') {
    setBusy(true);
    onNotice(null);
    try {
      const filename = await downloadResticScript(platform, mode);
      onNotice({
        type: 'ok',
        text: isEn ? `Downloaded ${filename}.` : `Đã tải xuống ${filename}.`,
      });
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Không tải được script.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRotateAudit() {
    setBusy(true);
    onNotice(null);
    try {
      const res = await rotateAuditArchive(stats?.retentionPolicy.hotAuditDays || 90);
      setStats(res.stats);
      setIntegrity(res.integrity);
      onNotice({
        type: 'ok',
        text:
          res.result.archivedCount > 0
            ? isEn
              ? `Compressed and encrypted ${res.result.archivedCount} older audit entries.`
              : `Đã nén và mã hóa lưu trữ lạnh ${res.result.archivedCount} bản ghi cũ.`
            : isEn
              ? 'No audit entries are older than 90 days yet.'
              : 'Chưa có bản ghi nhật ký nào quá 90 ngày để đóng gói.',
      });
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Không đóng gói được nhật ký.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    onNotice(null);
    try {
      const res = await uploadVaultFile(file, {
        module: uploadModule,
        category: uploadCategory,
      });
      setStats(res.stats);
      await loadAll(categoryFilter);
      onNotice({
        type: 'ok',
        text: isEn
          ? `Encrypted and stored "${res.file.originalName}" in the local server vault.`
          : `Đã mã hóa và lưu "${res.file.originalName}" vào kho máy chủ nội bộ.`,
      });
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Tải lên thất bại.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadFile(item: VaultFileRecord) {
    setBusy(true);
    onNotice(null);
    try {
      await downloadVaultFile(item.id, item.originalName);
      await loadAll(categoryFilter);
      onNotice({
        type: 'ok',
        text: isEn
          ? `Decrypted and downloaded "${item.originalName}".`
          : `Đã giải mã và tải "${item.originalName}".`,
      });
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Tải xuống thất bại.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteFile(id: string) {
    setBusy(true);
    onNotice(null);
    try {
      const res = await deleteVaultFile(id);
      setStats(res.stats);
      setFiles((prev) => prev.filter((f) => f.id !== id));
      setConfirmDeleteId(null);
      onNotice({
        type: 'ok',
        text: isEn ? 'Encrypted file removed from local vault.' : 'Đã xóa tệp khỏi kho mã hóa nội bộ.',
      });
    } catch (err) {
      setConfirmDeleteId(null);
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Không xóa được tệp.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleExportBackup(e: React.FormEvent) {
    e.preventDefault();
    if (backupPassword.length < 8) {
      onNotice({
        type: 'err',
        text: isEn ? 'Backup passphrase must be at least 8 characters.' : 'Mật khẩu tệp sao lưu .eibak cần tối thiểu 8 ký tự.',
      });
      return;
    }
    setBusy(true);
    onNotice(null);
    try {
      const filename = await exportEncryptedBackup(backupPassword);
      setBackupPassword('');
      setShowBackupPassword(false);
      onNotice({
        type: 'ok',
        text: isEn
          ? `Exported encrypted backup "${filename}".`
          : `Đã xuất bản sao lưu mã hóa "${filename}".`,
      });
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Xuất sao lưu thất bại.' });
    } finally {
      setBusy(false);
    }
  }

  async function handleRestoreBackup(e: React.FormEvent) {
    e.preventDefault();
    if (!restoreFile || restorePassword.length < 8) {
      onNotice({
        type: 'err',
        text: isEn
          ? 'Select a .eibak backup file and enter its passphrase (8+ chars).'
          : 'Chọn tệp sao lưu .eibak và nhập mật khẩu giải mã (tối thiểu 8 ký tự).',
      });
      return;
    }
    setBusy(true);
    onNotice(null);
    try {
      const res = await restoreEncryptedBackup(restoreFile, restorePassword);
      setStats(res.stats);
      setIntegrity(res.integrity);
      setRestoreFile(null);
      setRestorePassword('');
      setShowRestorePassword(false);
      onNotice({
        type: 'ok',
        text: isEn
          ? 'Encrypted backup restored to local server.'
          : 'Đã khôi phục toàn bộ dữ liệu từ bản sao lưu vào máy chủ nội bộ.',
      });
    } catch (err) {
      onNotice({ type: 'err', text: err instanceof Error ? err.message : 'Khôi phục thất bại.' });
    } finally {
      setBusy(false);
    }
  }

  const categoryLabels: Record<'all' | VaultFileCategory, string> = {
    all: isEn ? 'All' : 'Tất cả',
    pdf: 'PDF',
    excel: 'Excel',
    snapshot: 'Snapshot',
    template: isEn ? 'Template' : 'Biểu mẫu',
    other: isEn ? 'Other' : 'Khác',
  };

  return (
    <div className="space-y-8">
      {/* Overview Legend Strip: clarifies the 3 independent keys at a glance */}
      <div className="grid grid-cols-1 gap-3 border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-4 sm:grid-cols-3 text-xs">
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <Server className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
            <span>{isEn ? '1. Local Server' : '1. Kho máy chủ nội bộ'}</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Key: VAULT_MASTER_KEY (env secret on server)'
              : 'Khóa: VAULT_MASTER_KEY (cấu hình trên máy chủ)'}
          </p>
        </div>
        <div className="space-y-0.5 sm:border-l sm:border-slate-200 sm:dark:border-slate-800 sm:pl-4">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <Cloud className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
            <span>{isEn ? '2. Firestore Cloud' : '2. Đồng bộ đám mây'}</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Key: Cloud sync passphrase (RAM only)'
              : 'Khóa: Mật khẩu đồng bộ riêng (chỉ giữ trên RAM)'}
          </p>
        </div>
        <div className="space-y-0.5 sm:border-l sm:border-slate-200 sm:dark:border-slate-800 sm:pl-4">
          <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
            <Archive className="h-3.5 w-3.5 text-amber-700 dark:text-amber-400" />
            <span>{isEn ? '3. Offline Backup (.eibak)' : '3. Sao lưu ngoại tuyến (.eibak)'}</span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Key: Backup file passphrase (chosen on export)'
              : 'Khóa: Mật khẩu file .eibak (tự đặt khi xuất)'}
          </p>
        </div>
      </div>

      {/* ================================================================= */}
      {/* ZONE 1: LOCAL SERVER STORAGE (VAULT_MASTER_KEY)                   */}
      {/* ================================================================= */}
      <section className="space-y-4">
        <div className="flex flex-col gap-1 border-b border-slate-200 dark:border-slate-800 pb-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn ? '1. Local Server Storage (3 Tiers)' : '1. Kho máy chủ nội bộ (3 tầng)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Measures encrypted files stored on this server disk only (does not include Firestore).'
                : 'Chỉ đo dữ liệu mã hóa nằm trên ổ cứng máy chủ này (chưa tính dữ liệu trên Firestore).'}
            </p>
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
            {isEn ? 'Key: VAULT_MASTER_KEY' : 'Khóa: VAULT_MASTER_KEY'}
          </span>
        </div>

        {/* Key Policy Warning Banner */}
        {stats && stats.keyStatus.keySource === 'ephemeral' && (
          <div className="flex items-start gap-3 border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-950 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
            <div className="space-y-1">
              <div className="font-semibold">
                {isEn
                  ? 'Isolated temporary key mode (.ei_vault_ephemeral/)'
                  : 'Cảnh báo: Chế độ khóa tạm đang chạy trên thư mục tạm tách biệt (.ei_vault_ephemeral/)'}
              </div>
              <p className="text-red-900/90 dark:text-red-200/90">
                {isEn
                  ? 'The real vault (.ei_vault_data/) is untouched, .ei_vault_ephemeral/ is wiped on every startup, and Firestore push is disabled so test data cannot overwrite production data. Download any files you created before restarting.'
                  : 'Kho thật (.ei_vault_data/) không bị động chạm, thư mục tạm sẽ tự xóa sạch mỗi lần khởi động và đã tắt đẩy lên Firestore để dữ liệu thử không ghi đè dữ liệu thật. Nếu đã lưu tệp trong phiên này, hãy tải file gốc ra qua ứng dụng trước khi khởi động lại.'}
              </p>
            </div>
          </div>
        )}

        {stats && stats.keyStatus.keySource === 'env_legacy_passphrase' && (
          <div className="flex items-start gap-3 border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="space-y-0.5">
              <div className="font-semibold">
                {isEn
                  ? 'Legacy passphrase master key active (ALLOW_LEGACY_PASSPHRASE_KEY=true)'
                  : 'Đang dùng khóa mật khẩu cũ (ALLOW_LEGACY_PASSPHRASE_KEY=true)'}
              </div>
              <p className="text-amber-800 dark:text-amber-300/90">
                {isEn
                  ? 'Migrate to a 32-byte random Base64/Hex key (openssl rand -base64 32) and disable the legacy flag once complete.'
                  : 'Hãy sớm mã hóa lại sang khóa 32 byte ngẫu nhiên (openssl rand -base64 32) và tắt cờ tương thích cũ.'}
              </p>
            </div>
          </div>
        )}

        {/* Active Write-Lock Banner */}
        {(writeLock?.locked || writeLock?.expiredWhileHeld) && (
          <div className="flex flex-col gap-3 border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <div className="font-semibold">
                {writeLock.locked
                  ? isEn
                    ? `Write lock active (${writeLock.remainingSeconds}s left before auto-unlock)`
                    : `Kho đang tạm khóa ghi (${writeLock.remainingSeconds}s nữa tự mở lại)`
                  : isEn
                    ? 'Previous write lock auto-expired during backup'
                    : 'Khóa ghi phiên trước đã tự hết hạn giữa chừng'}
              </div>
              <p className="text-amber-800 dark:text-amber-300/90 font-mono text-[11px]">
                {writeLock.locked
                  ? `${writeLock.reason || 'restic backup'} · in-flight writes: ${writeLock.inFlightWrites}`
                  : isEn
                    ? 'Mark the interrupted backup as failed and inspect the latest backup status below.'
                    : 'Nếu bản sao lưu trước chưa kịp gia hạn khóa, hãy coi bản đó KHÔNG đạt và kiểm tra lại trạng thái sao lưu.'}
              </p>
            </div>
            {writeLock.locked && (
              <div className="flex items-center gap-2 shrink-0">
                {confirmForceUnlock ? (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleForceUnlock()}
                      className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
                    >
                      {isEn ? 'Confirm unlock' : 'Xác nhận mở'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmForceUnlock(false)}
                      className="rounded border border-amber-400 px-2 py-1 text-[11px] cursor-pointer"
                    >
                      {isEn ? 'Cancel' : 'Hủy'}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmForceUnlock(true)}
                    className="rounded border border-amber-500 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-amber-900 dark:text-amber-200 hover:bg-amber-100 cursor-pointer"
                  >
                    {isEn ? 'Force unlock' : 'Mở khóa khẩn cấp'}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* 4-Card Local Summary Strip */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>{isEn ? 'Local Server Key' : 'Khóa máy chủ nội bộ'}</span>
              <Lock className="h-3.5 w-3.5" />
            </div>
            <div className="text-sm font-semibold font-mono text-slate-950 dark:text-slate-100">
              {stats ? stats.keyStatus.algorithm : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
              {stats
                ? `${stats.keyStatus.activeDataDir || '.ei_vault_data'} · ID ${stats.keyStatus.keyFingerprint}`
                : '—'}
            </div>
            {stats?.keyStatus.canaryStatus && (
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                {stats.keyStatus.canaryStatus === 'ephemeral_skipped'
                  ? isEn
                    ? 'Temporary isolated directory'
                    : 'Thư mục tạm tách biệt'
                  : stats.keyStatus.canaryStatus === 'upgraded_confirmed_no_enc'
                    ? isEn
                      ? 'key_check.enc (confirmed 0 .enc)'
                      : 'key_check.enc (xác nhận 0 .enc)'
                    : isEn
                      ? 'key_check.enc verified'
                      : 'key_check.enc đã xác minh'}
              </div>
            )}
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>{isEn ? 'Tier 1 · Structured Data' : 'Tầng 1 · Dữ liệu cấu trúc'}</span>
              <HardDrive className="h-3.5 w-3.5" />
            </div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-950 dark:text-slate-100">
              {stats ? formatBytes(stats.structuredBytes) : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Drawings, rules, roles & accounts' : 'Bản vẽ, bộ luật, vai trò & tài khoản'}
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>{isEn ? 'Tier 2 · Encrypted File Vault' : 'Tầng 2 · Kho tệp mã hóa'}</span>
              <Archive className="h-3.5 w-3.5" />
            </div>
            <div className="text-sm font-semibold font-mono tabular-nums text-slate-950 dark:text-slate-100">
              {stats ? formatBytes(stats.vaultBytes) : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {stats ? `${stats.vaultFileCount} ${isEn ? 'files (UUID blobs)' : 'tệp ẩn danh'}` : '—'}
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
              <span>{isEn ? 'Tier 3 · Audit Chain' : 'Tầng 3 · Chuỗi nhật ký'}</span>
              {integrity?.intact ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
              )}
            </div>
            <div
              className={`text-sm font-semibold ${
                integrity?.intact
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {integrity
                ? integrity.intact
                  ? isEn
                    ? 'Intact & verified'
                    : 'Nguyên vẹn'
                  : isEn
                    ? 'Tamper warning'
                    : 'Cảnh báo sai lệch'
                : '—'}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {stats
                ? `${stats.activeAuditCount} ${isEn ? 'hot' : 'nóng'} · ${stats.archivedAuditFiles} ${isEn ? 'archived' : 'nén lạnh'}`
                : '—'}
            </div>
          </div>
        </div>

        {/* Tier 2: Private Encrypted Binary Vault */}
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                {isEn
                  ? 'Tier 2 · Private Encrypted Vault (PDF, Excel & Snapshots)'
                  : 'Tầng 2 · Kho tệp mã hóa riêng tư (PDF, Excel & Snapshot)'}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Stored on server disk under anonymous UUID names, encrypted with AES-256-GCM and verified with SHA-256 on download.'
                  : 'Lưu trên ổ cứng máy chủ dưới tên UUID ẩn danh, mã hóa AES-256-GCM và kiểm tra toàn vẹn SHA-256 khi tải xuống.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={uploadModule}
                onChange={(e) => setUploadModule(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="server_drawing_sync">Drawing Sync</option>
                <option value="pdf_highlight">PDF Highlight</option>
                <option value="pdf_splitting">PDF Splitting</option>
                <option value="template_space">Template Space</option>
              </select>
              <select
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value as VaultFileCategory)}
                className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="pdf">PDF</option>
                <option value="excel">Excel</option>
                <option value="template">{isEn ? 'Template' : 'Biểu mẫu'}</option>
                <option value="snapshot">Snapshot JSON</option>
                <option value="other">{isEn ? 'Other' : 'Khác'}</option>
              </select>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.xlsx,.xls,.csv,.json,.zip"
                onChange={handleUploadFile}
                className="hidden"
              />
              <button
                type="button"
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                {isEn ? 'Upload encrypted' : 'Tải lên & mã hóa'}
              </button>
              <button
                type="button"
                disabled={loading || busy}
                onClick={() => void loadAll(categoryFilter)}
                className="inline-flex items-center justify-center rounded-md border border-slate-300 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/20 cursor-pointer"
                title={isEn ? 'Refresh' : 'Làm mới'}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-5 py-2">
            {(['all', 'pdf', 'excel', 'snapshot', 'template', 'other'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:bg-white/15'
                }`}
              >
                {categoryLabels[cat]}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-2.5 font-medium">{isEn ? 'File name' : 'Tên tệp'}</th>
                  <th className="px-3 py-2.5 font-medium">{isEn ? 'Category' : 'Nhóm'}</th>
                  <th className="px-3 py-2.5 font-medium">Module</th>
                  <th className="px-3 py-2.5 font-medium text-right">{isEn ? 'Size' : 'Dung lượng'}</th>
                  <th className="px-3 py-2.5 font-medium">{isEn ? 'Uploaded' : 'Người / Ngày tải'}</th>
                  <th className="px-5 py-2.5 font-medium text-right">{isEn ? 'Actions' : 'Thao tác'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {files.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-slate-500 dark:text-slate-400">
                      {isEn
                        ? 'No encrypted files stored in this category yet.'
                        : 'Chưa có tệp mã hóa nào trong nhóm này.'}
                    </td>
                  </tr>
                ) : (
                  files.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-200/50 dark:hover:bg-white/10">
                      <td className="px-5 py-2.5">
                        <div className="font-medium text-slate-900 dark:text-slate-100 break-all">
                          {item.originalName}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          SHA-256: {item.sha256.slice(0, 16)}… · {item.downloadCount}{' '}
                          {isEn ? 'downloads' : 'lượt tải'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono uppercase text-[11px] text-slate-600 dark:text-slate-300">
                        {item.category}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {item.module}
                        {item.discipline ? ` · ${item.discipline}` : ''}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatBytes(item.sizeBytes)}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        <span className="font-mono text-slate-700 dark:text-slate-200">
                          {item.uploadedBy}
                        </span>{' '}
                        · {new Date(item.uploadedAt).toLocaleDateString(isEn ? 'en-US' : 'vi-VN')}
                      </td>
                      <td className="px-5 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {confirmDeleteId === item.id ? (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDeleteFile(item.id)}
                                className="rounded bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 cursor-pointer"
                              >
                                {isEn ? 'Confirm' : 'Xác nhận'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                {isEn ? 'Cancel' : 'Hủy'}
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleDownloadFile(item)}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/20 cursor-pointer"
                              >
                                <Download className="h-3 w-3" />
                                {isEn ? 'Download' : 'Tải'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmDeleteId(item.id)}
                                title={isEn ? 'Delete file' : 'Xóa tệp'}
                                className="inline-flex items-center rounded border border-slate-300 dark:border-slate-700 p-1 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Tier 3 & Full Vault Integrity Drill Strip */}
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
          <div className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                {isEn ? 'Tier 3 · Audit Log & Full Vault Integrity' : 'Tầng 3 · Bảo toàn Audit & Kiểm tra toàn vẹn kho'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Verify the SHA-256 hash chain, decrypt-test all .enc files across Tiers 1–3, or archive logs older than 90 days.'
                  : 'Kiểm tra chuỗi băm SHA-256, giải mã thử toàn bộ tệp mã hóa (.enc) của 3 tầng (chỉ đọc), hoặc nén lưu trữ log cũ hơn 90 ngày.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleVerifyAllVault()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {isEn ? 'Verify all .enc files' : 'Kiểm tra toàn vẹn toàn bộ kho'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleVerifyChain()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isEn ? 'Verify audit chain' : 'Kiểm tra chuỗi log'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRotateAudit()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Archive className="h-3.5 w-3.5" />
                {isEn ? 'Archive >90d logs' : 'Nén log cũ >90 ngày'}
              </button>
            </div>
          </div>

          {drillReport && (
            <div
              className={`px-5 py-3 text-xs space-y-1.5 ${
                drillReport.ok
                  ? 'bg-emerald-50/70 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
                  : 'bg-red-50/80 text-red-900 dark:bg-red-950/30 dark:text-red-200'
              }`}
            >
              <div className="font-semibold">
                {drillReport.ok
                  ? isEn
                    ? `All ${drillReport.checkedEncryptedCount} encrypted files passed GCM & SHA-256 verification.`
                    : `Toàn bộ ${drillReport.checkedEncryptedCount} tệp mã hóa (.enc) đều vượt qua kiểm tra GCM & SHA-256.`
                  : isEn
                    ? `${drillReport.failedFiles.length} file(s) failed verification.`
                    : `Có ${drillReport.failedFiles.length} tệp không vượt qua kiểm tra toàn vẹn.`}
                <span className="ml-2 font-mono font-normal opacity-80">
                  ({isEn ? 'skipped non-.enc' : 'bỏ qua tệp không mã hóa'}: {drillReport.skippedNonEncryptedCount})
                </span>
              </div>
              {drillReport.failedFiles.length > 0 && (
                <ul className="list-disc pl-5 font-mono text-[11px] space-y-0.5">
                  {drillReport.failedFiles.slice(0, 10).map((f) => (
                    <li key={f.path}>
                      {f.path}: {f.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ================================================================= */}
      {/* ZONE 2: CROSS-DEVICE CLOUD SYNC (FIRESTORE)                       */}
      {/* ================================================================= */}
      <section className="space-y-4">
        <div className="flex flex-col gap-1 border-b border-slate-200 dark:border-slate-800 pb-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn
                ? '2. Cross-Device Cloud Sync (Firestore)'
                : '2. Đồng bộ đám mây (Firestore)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Client-side encrypted before cloud upload so data survives server restarts and syncs across devices.'
                : 'Mã hóa phía máy khách trước khi lên đám mây để giữ dữ liệu xuyên suốt và đồng bộ nhiều thiết bị.'}
            </p>
          </div>
          <span className="font-mono text-[11px] text-blue-700 dark:text-blue-400 shrink-0">
            {isEn ? 'Key: Cloud sync passphrase' : 'Khóa: Mật khẩu đồng bộ riêng'}
          </span>
        </div>

        <CloudSyncPanel
          language={language}
          firestorePushAllowed={stats?.keyStatus.firestorePushAllowed !== false}
          onNotice={onNotice}
          onSynced={(nextStats, nextIntegrity) => {
            setStats(nextStats);
            setIntegrity(nextIntegrity);
          }}
        />
      </section>

      {/* ================================================================= */}
      {/* ZONE 3: OFFLINE PORTABLE BACKUP (.eibak)                          */}
      {/* ================================================================= */}
      <section className="space-y-4">
        <div className="flex flex-col gap-1 border-b border-slate-200 dark:border-slate-800 pb-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn ? '3. Offline Portable Backup (.eibak)' : '3. Sao lưu ngoại tuyến (.eibak)'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Export or restore a single encrypted archive file kept on your own computer or USB drive.'
                : 'Xuất hoặc khôi phục một tệp dự phòng mã hóa duy nhất lưu trên máy cá nhân hoặc ổ cứng rời.'}
            </p>
          </div>
          <span className="font-mono text-[11px] text-amber-700 dark:text-amber-400 shrink-0">
            {isEn ? 'Key: Backup file passphrase' : 'Khóa: Mật khẩu tệp .eibak'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                {isEn ? 'Export Encrypted Backup (.eibak)' : 'Xuất bản sao lưu mã hóa (.eibak)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Bundles Tier 1 drawings/rules/roles, local accounts, and Tier 3 audit log into one archive.'
                  : 'Đóng gói dữ liệu Tầng 1, tài khoản nội bộ và nhật ký Tầng 3 thành một tệp mã hóa tải về máy.'}
              </p>
            </div>
            <form onSubmit={handleExportBackup} className="space-y-3">
              <div className="relative">
                <input
                  type={showBackupPassword ? 'text' : 'password'}
                  value={backupPassword}
                  onChange={(e) => setBackupPassword(e.target.value)}
                  placeholder={
                    isEn ? 'Set .eibak passphrase (min 8 chars)' : 'Đặt mật khẩu tệp .eibak (tối thiểu 8 ký tự)'
                  }
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowBackupPassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label={showBackupPassword ? 'Hide backup passphrase' : 'Show backup passphrase'}
                >
                  {showBackupPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={busy || backupPassword.length < 8}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                {isEn ? 'Download .eibak backup' : 'Tải bản sao lưu .eibak'}
              </button>
            </form>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                {isEn ? 'Restore From Backup (.eibak)' : 'Khôi phục từ tệp sao lưu (.eibak)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Requires the exact passphrase used during export. Replaces current local server data atomically.'
                  : 'Cần đúng mật khẩu đã đặt lúc xuất file. Thay thế nguyên tử dữ liệu hiện có trên máy chủ nội bộ.'}
              </p>
            </div>
            <form onSubmit={handleRestoreBackup} className="space-y-3">
              <input
                ref={restoreInputRef}
                type="file"
                accept=".eibak"
                onChange={(e) => setRestoreFile(e.target.files?.[0] || null)}
                className="hidden"
              />
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/15 whitespace-nowrap cursor-pointer"
                >
                  {isEn ? 'Choose .eibak file' : 'Chọn tệp .eibak'}
                </button>
                <span className="truncate text-xs font-mono text-slate-500 dark:text-slate-400">
                  {restoreFile ? restoreFile.name : isEn ? 'No file selected' : 'Chưa chọn tệp'}
                </span>
              </div>
              <div className="relative">
                <input
                  type={showRestorePassword ? 'text' : 'password'}
                  value={restorePassword}
                  onChange={(e) => setRestorePassword(e.target.value)}
                  placeholder={
                    isEn ? 'Enter .eibak passphrase' : 'Nhập mật khẩu giải mã tệp .eibak'
                  }
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-3 pr-9 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowRestorePassword((v) => !v)}
                  className="absolute inset-y-0 right-0 flex items-center px-2.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  aria-label={showRestorePassword ? 'Hide restore passphrase' : 'Show restore passphrase'}
                >
                  {showRestorePassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <button
                type="submit"
                disabled={busy || !restoreFile || restorePassword.length < 8}
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-400 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                {isEn ? 'Decrypt & restore' : 'Giải mã & khôi phục'}
              </button>
            </form>
          </div>
        </div>

        {/* Card B: Restic 3-2-1 Incremental Backup & Blank-Machine Restore */}
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                {isEn
                  ? '3-2-1 Incremental Backup & Restore via restic (Full .ei_vault_data/)'
                  : 'Sao lưu tăng dần 3-2-1 & Khôi phục bằng restic (toàn bộ .ei_vault_data/)'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Locks writes only while backing up to NAS/external HDD (with periodic lock renewal + auto-expiry TTL), unlocks immediately, then runs restic copy to Cloud (B2/S3/GCS).'
                  : 'Chỉ khóa ghi tạm trong lúc sao lưu vào ổ ngoài/NAS (tự gia hạn khóa & tự mở khi hết TTL), mở khóa ngay rồi mới chạy restic copy lên đám mây (B2/S3/GCS).'}
              </p>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              {stats?.backupHealth?.lastSuccessAt
                ? `${isEn ? 'Last OK' : 'Thành công'}: ${new Date(stats.backupHealth.lastSuccessAt).toLocaleString(isEn ? 'en-US' : 'vi-VN')}`
                : isEn
                  ? 'No backup recorded yet'
                  : 'Chưa có bản sao lưu nào'}
            </span>
          </div>

          {/* 48h stale / failure alert */}
          {stats?.backupHealth && (stats.backupHealth.staleOver48Hours || stats.backupHealth.lastStatus === 'error') && (
            <div className="flex items-start gap-2.5 border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {stats.backupHealth.lastStatus === 'error'
                    ? isEn
                      ? 'Latest restic backup reported an error'
                      : 'Lần sao lưu restic gần nhất bị lỗi'
                    : stats.backupHealth.lastSuccessAt
                      ? isEn
                        ? `Over 48 hours since last successful backup (${stats.backupHealth.hoursSinceLastSuccess}h)`
                        : `Đã quá 48 giờ chưa có bản sao lưu thành công (${stats.backupHealth.hoursSinceLastSuccess} giờ)`
                      : isEn
                        ? 'No successful 3-2-1 backup has run yet (>48h warning)'
                        : 'Chưa ghi nhận bản sao lưu 3-2-1 thành công nào (cảnh báo quá 48 giờ)'}
                </div>
                {stats.backupHealth.lastDetail && (
                  <p className="text-[11px] font-mono opacity-90">{stats.backupHealth.lastDetail}</p>
                )}
              </div>
            </div>
          )}

          {/* Downloadable Scripts */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isEn ? 'Backup & Maintenance Scripts' : 'Script sao lưu & bảo trì (forget/prune + check)'}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadRestic('windows', 'backup')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Windows (.ps1)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadRestic('linux', 'backup')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Linux / Cloud (.sh)
                </button>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-2.5">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {isEn ? 'Blank-Machine Restore Scripts' : 'Script khôi phục máy trắng'}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadRestic('windows', 'restore')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Restore (.ps1)
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadRestic('linux', 'restore')}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/15 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  Restore (.sh)
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-3 grid grid-cols-1 gap-2 md:grid-cols-2 text-[11px] text-slate-600 dark:text-slate-400">
            <div>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {isEn ? 'Recovery flow: ' : 'Chiều khôi phục: '}
              </span>
              {isEn
                ? 'Blank machine → restic restore → supply VAULT_MASTER_KEY → start server (key_check passes) → open-test PDF/Excel.'
                : 'Máy trắng → restic restore → cấp lại VAULT_MASTER_KEY → khởi động (key_check đạt) → mở thử PDF/Excel.'}
            </div>
            <div>
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                {isEn ? 'Critical notes: ' : 'Lưu ý bắt buộc: '}
              </span>
              {isEn
                ? 'Store RESTIC_PASSWORD and VAULT_MASTER_KEY separately off-server. Init cloud repo with --from-repo & --copy-chunker-params. Test Object Lock with prune before production.'
                : 'Cất mật khẩu restic và VAULT_MASTER_KEY tách riêng ngoài máy chủ. Khởi tạo kho đám mây bằng --from-repo & --copy-chunker-params. Thử Object Lock cùng prune trước khi bật thật.'}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
