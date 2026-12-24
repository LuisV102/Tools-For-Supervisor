import { useEffect, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  HardDrive,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  deleteVaultFile,
  downloadVaultFile,
  exportEncryptedBackup,
  fetchStorageStatus,
  fetchVaultFiles,
  restoreEncryptedBackup,
  rotateAuditArchive,
  uploadVaultFile,
  verifyAuditIntegrity,
} from '../services/authApi';
import type {
  AuditChainReport,
  VaultFileCategory,
  VaultFileRecord,
  VaultStorageStats,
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
  const [files, setFiles] = useState<VaultFileRecord[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<'all' | VaultFileCategory>('all');
  const [uploadCategory, setUploadCategory] = useState<VaultFileCategory>('pdf');
  const [uploadModule, setUploadModule] = useState('server_drawing_sync');
  const [backupPassword, setBackupPassword] = useState('');
  const [restorePassword, setRestorePassword] = useState('');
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
          ? `Encrypted and stored "${res.file.originalName}" in the private vault.`
          : `Đã mã hóa và lưu "${res.file.originalName}" vào kho riêng tư.`,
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
        text: isEn ? 'Encrypted file removed from vault.' : 'Đã xóa tệp khỏi kho mã hóa.',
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
        text: isEn ? 'Backup passphrase must be at least 8 characters.' : 'Mật khẩu sao lưu cần tối thiểu 8 ký tự.',
      });
      return;
    }
    setBusy(true);
    onNotice(null);
    try {
      const filename = await exportEncryptedBackup(backupPassword);
      setBackupPassword('');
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
      onNotice({
        type: 'ok',
        text: isEn
          ? 'Encrypted backup restored successfully.'
          : 'Đã khôi phục toàn bộ dữ liệu từ bản sao lưu mã hóa.',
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
    <div className="space-y-6">
      {/* Persistent Key Warning when running on ephemeral preview key */}
      {stats && !stats.keyStatus.persistentKeyConfigured && (
        <div className="flex items-start gap-3 border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-0.5">
            <div className="font-semibold">
              {isEn
                ? 'Running with temporary session encryption key'
                : 'Đang dùng khóa mã hóa tạm cho phiên hiện tại'}
            </div>
            <p className="text-amber-800 dark:text-amber-300/90">
              {isEn
                ? 'Set VAULT_MASTER_KEY in your server environment secrets so encrypted data, vault files, and audit logs remain readable across server restarts.'
                : 'Khi triển khai chính thức hoặc chạy nội bộ công ty, hãy đặt biến môi trường VAULT_MASTER_KEY trên máy chủ để dữ liệu và kho tệp mã hóa được giải mã xuyên suốt sau mỗi lần khởi động lại.'}
            </p>
          </div>
        </div>
      )}

      {/* 3-Tier Summary Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>{isEn ? 'Encryption & Mode' : 'Chế độ & Mã hóa'}</span>
            <Lock className="h-3.5 w-3.5" />
          </div>
          <div className="text-sm font-semibold font-mono text-slate-950 dark:text-slate-100">
            {stats ? stats.keyStatus.algorithm : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            {stats
              ? `${stats.cloudReady ? (isEn ? 'Hybrid Vault' : 'Nội bộ + Đám mây') : (isEn ? 'Local Vault' : 'Kho nội bộ')} · ID ${stats.keyStatus.keyFingerprint}`
              : '—'}
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>{isEn ? 'Structured Data' : 'Tầng 1 · Dữ liệu cấu trúc'}</span>
            <HardDrive className="h-3.5 w-3.5" />
          </div>
          <div className="text-sm font-semibold font-mono tabular-nums text-slate-950 dark:text-slate-100">
            {stats ? formatBytes(stats.structuredBytes) : '—'}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {isEn ? 'Drawings, rules, roles & users' : 'Bản vẽ, bộ luật, vai trò & tài khoản'}
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-1">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <span>{isEn ? 'Encrypted File Vault' : 'Tầng 2 · Kho tệp mã hóa'}</span>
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
            <span>{isEn ? 'Audit Chain Integrity' : 'Tầng 3 · Chuỗi nhật ký'}</span>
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

      {/* Phase 2 Cross-Device Encrypted Cloud Sync */}
      <CloudSyncPanel
        language={language}
        onNotice={onNotice}
        onSynced={(nextStats, nextIntegrity) => {
          setStats(nextStats);
          setIntegrity(nextIntegrity);
        }}
      />

      {/* Encrypted Binary Vault */}
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn
                ? 'Private Encrypted Vault (PDF, Excel & Snapshots)'
                : 'Kho tệp mã hóa riêng tư (PDF, Excel & Snapshot)'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Files are stored under anonymous UUID names, encrypted with AES-256-GCM, and verified with SHA-256 on every download.'
                : 'Tệp được lưu ẩn danh theo mã UUID, mã hóa AES-256-GCM trước khi ghi đĩa và kiểm tra SHA-256 mỗi lần tải xuống.'}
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

      {/* Audit Integrity + Encrypted Backup & Restore */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn ? 'Export Encrypted Backup (.eibak)' : 'Xuất bản sao lưu mã hóa (.eibak)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Bundles drawing data, rules, roles, accounts, and audit logs into one passphrase-encrypted archive (3-2-1 backup ready).'
                : 'Đóng gói dữ liệu bản vẽ, bộ luật, vai trò, tài khoản và nhật ký thành một tệp mã hóa bằng mật khẩu riêng để sao lưu ngoại tuyến.'}
            </p>
          </div>
          <form onSubmit={handleExportBackup} className="space-y-3">
            <input
              type="password"
              value={backupPassword}
              onChange={(e) => setBackupPassword(e.target.value)}
              placeholder={
                isEn ? 'Set backup passphrase (min 8 chars)' : 'Đặt mật khẩu sao lưu (tối thiểu 8 ký tự)'
              }
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={busy || backupPassword.length < 8}
                className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                {isEn ? 'Download backup' : 'Tải bản sao lưu mã hóa'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleVerifyChain()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/20 disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {isEn ? 'Verify audit chain' : 'Kiểm tra chuỗi log'}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRotateAudit()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/20 disabled:opacity-50 cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5" />
                {isEn ? 'Archive >90d logs' : 'Nén log cũ >90 ngày'}
              </button>
            </div>
          </form>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn ? 'Restore From Encrypted Backup' : 'Khôi phục từ bản sao lưu mã hóa'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Requires the exact passphrase used during export. Current structured data will be replaced atomically.'
                : 'Cần đúng mật khẩu đã đặt lúc xuất file. Dữ liệu cấu trúc hiện tại sẽ được thay thế nguyên tử sau khi giải mã thành công.'}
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
            <input
              type="password"
              value={restorePassword}
              onChange={(e) => setRestorePassword(e.target.value)}
              placeholder={
                isEn ? 'Enter backup passphrase' : 'Nhập mật khẩu giải mã sao lưu'
              }
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
            />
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
    </div>
  );
}
