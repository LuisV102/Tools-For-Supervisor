import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  CloudDownload,
  CloudUpload,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { applyCloudSyncBundle, fetchCloudSyncBundle } from '../services/authApi';
import {
  DEFAULT_WORKSPACE_ID,
  fetchCloudWorkspaceSummary,
  pullEncryptedCloudBundle,
  pushEncryptedCloudBundle,
  signInCloudGoogle,
  signOutCloudGoogle,
  subscribeCloudAuth,
  type CloudWorkspaceSummary,
} from '../services/cloudSyncService';
import type { AuditChainReport, VaultStorageStats } from '../types/auth';
import type { LanguageCode } from '../types/preferences';

interface CloudSyncPanelProps {
  language: LanguageCode;
  onNotice: (notice: { type: 'ok' | 'err'; text: string } | null) => void;
  onSynced?: (stats: VaultStorageStats, integrity: AuditChainReport) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extractReadableError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback;
  const msg = err.message || '';
  if (msg.startsWith('{') && msg.includes('"operationType"')) {
    try {
      const parsed = JSON.parse(msg) as { error?: string };
      if (parsed.error) {
        if (parsed.error.includes('Quota exceeded')) {
          return 'Đã chạm hạn mức đọc/ghi miễn phí trong ngày của cơ sở dữ liệu đám mây (tự làm mới vào nửa đêm giờ Thái Bình Dương).';
        }
        if (parsed.error.includes('Missing or insufficient permissions')) {
          return 'Tài khoản Google hiện tại chưa được cấp quyền truy cập Workspace đám mây này.';
        }
        return parsed.error;
      }
    } catch {
      return msg;
    }
  }
  return msg || fallback;
}

export default function CloudSyncPanel({
  language,
  onNotice,
  onSynced,
}: CloudSyncPanelProps) {
  const isEn = language === 'en';
  const [authReady, setAuthReady] = useState(false);
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [workspaceId, setWorkspaceId] = useState(DEFAULT_WORKSPACE_ID);
  const [passphrase, setPassphrase] = useState('');
  const [summary, setSummary] = useState<CloudWorkspaceSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<'signin' | 'push' | 'pull' | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeCloudAuth(({ ready, user }) => {
      setAuthReady(ready);
      setCloudUser(user);
    });
    return unsubscribe;
  }, []);

  async function refreshSummary(targetWorkspace = workspaceId) {
    if (!cloudUser) {
      setSummary(null);
      return;
    }
    setLoading(true);
    try {
      const next = await fetchCloudWorkspaceSummary(targetWorkspace);
      setSummary(next);
    } catch (err) {
      onNotice({
        type: 'err',
        text: extractReadableError(
          err,
          isEn ? 'Failed to inspect cloud workspace.' : 'Không đọc được trạng thái Workspace đám mây.',
        ),
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (authReady && cloudUser) {
      void refreshSummary(workspaceId);
    } else {
      setSummary(null);
    }
  }, [authReady, cloudUser?.uid]);

  async function handleGoogleSignIn() {
    setBusy('signin');
    onNotice(null);
    try {
      await signInCloudGoogle();
      onNotice({
        type: 'ok',
        text: isEn
          ? 'Connected Google account for encrypted cloud sync.'
          : 'Đã kết nối tài khoản Google để đồng bộ đám mây mã hóa.',
      });
    } catch (err) {
      onNotice({
        type: 'err',
        text: extractReadableError(
          err,
          isEn ? 'Google sign-in failed.' : 'Đăng nhập Google thất bại hoặc đã bị hủy.',
        ),
      });
    } finally {
      setBusy(null);
    }
  }

  async function handleGoogleSignOut() {
    onNotice(null);
    await signOutCloudGoogle();
    setPassphrase('');
    setSummary(null);
  }

  async function handlePush() {
    if (passphrase.length < 8) {
      onNotice({
        type: 'err',
        text: isEn
          ? 'Enter a cloud encryption passphrase (min 8 chars).'
          : 'Nhập mật khẩu mã hóa đầu-cuối (tối thiểu 8 ký tự) trước khi đẩy lên đám mây.',
      });
      return;
    }
    setBusy('push');
    onNotice(null);
    try {
      const { bundle } = await fetchCloudSyncBundle();
      const nextSummary = await pushEncryptedCloudBundle(workspaceId, passphrase, bundle);
      setSummary(nextSummary);
      onNotice({
        type: 'ok',
        text: isEn
          ? `Encrypted and pushed ${nextSummary.lastChunkCount} chunks (rev ${nextSummary.lastSyncRevision}) to cloud.`
          : `Đã mã hóa đầu-cuối và đẩy ${nextSummary.lastChunkCount} phân mảnh (lần ${nextSummary.lastSyncRevision}) lên đám mây.`,
      });
    } catch (err) {
      onNotice({
        type: 'err',
        text: extractReadableError(
          err,
          isEn ? 'Cloud push failed.' : 'Đẩy dữ liệu lên đám mây thất bại.',
        ),
      });
    } finally {
      setBusy(null);
    }
  }

  async function handlePull() {
    if (passphrase.length < 8) {
      onNotice({
        type: 'err',
        text: isEn
          ? 'Enter the cloud decryption passphrase (min 8 chars).'
          : 'Nhập mật khẩu giải mã đám mây (tối thiểu 8 ký tự).',
      });
      return;
    }
    setBusy('pull');
    onNotice(null);
    try {
      const { bundle, summary: nextSummary } = await pullEncryptedCloudBundle(workspaceId, passphrase);
      const res = await applyCloudSyncBundle(bundle);
      setSummary(nextSummary);
      onSynced?.(res.stats, res.integrity);
      onNotice({
        type: 'ok',
        text: isEn
          ? `Decrypted and synced revision ${nextSummary.lastSyncRevision} from cloud.`
          : `Đã giải mã và đồng bộ thành công bản đám mây lần ${nextSummary.lastSyncRevision} về máy chủ.`,
      });
    } catch (err) {
      onNotice({
        type: 'err',
        text: extractReadableError(
          err,
          isEn ? 'Cloud pull failed.' : 'Tải dữ liệu từ đám mây thất bại.',
        ),
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn
                ? 'Cross-Device Encrypted Cloud Sync'
                : 'Đồng bộ đám mây mã hóa đầu-cuối (Giai đoạn 2)'}
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Drawing rows, rules, roles, and vault catalogs are encrypted in your browser (AES-256-GCM) before reaching the cloud. Passwords and keys never leave the server.'
              : 'Dữ liệu bản vẽ, bộ luật, phân quyền và danh mục tệp được mã hóa ngay trên trình duyệt (AES-256-GCM) trước khi gửi lên đám mây. Mật khẩu và khóa gốc không bao giờ rời máy chủ.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!cloudUser ? (
            <button
              type="button"
              disabled={!authReady || busy === 'signin'}
              onClick={() => void handleGoogleSignIn()}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Cloud className="h-3.5 w-3.5" />
              {busy === 'signin'
                ? isEn
                  ? 'Connecting...'
                  : 'Đang kết nối...'
                : isEn
                  ? 'Sign in with Google'
                  : 'Kết nối Google'}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <div className="text-right leading-tight">
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {cloudUser.displayName || cloudUser.email}
                </div>
                <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                  {cloudUser.email}
                </div>
              </div>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void handleGoogleSignOut()}
                title={isEn ? 'Disconnect Google' : 'Ngắt kết nối Google'}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/20 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                {isEn ? 'Disconnect' : 'Thoát'}
              </button>
            </div>
          )}
        </div>
      </div>

      {cloudUser ? (
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-4 space-y-1">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                {isEn ? 'Cloud Workspace ID' : 'Mã Workspace đám mây'}
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={workspaceId}
                  onChange={(e) => setWorkspaceId(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={loading || busy !== null}
                  onClick={() => void refreshSummary(workspaceId)}
                  className="rounded-md border border-slate-300 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-200 hover:bg-slate-200/80 dark:hover:bg-white/20 cursor-pointer"
                  title={isEn ? 'Check cloud status' : 'Kiểm tra trạng thái đám mây'}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            <div className="md:col-span-5 space-y-1">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                {isEn
                  ? 'End-to-End Encryption Passphrase (session memory only)'
                  : 'Mật khẩu mã hóa đầu-cuối (chỉ giữ trong RAM phiên làm việc)'}
              </label>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder={
                  isEn
                    ? 'Enter passphrase (min 8 chars)'
                    : 'Nhập mật khẩu đồng bộ (tối thiểu 8 ký tự)'
                }
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>

            <div className="md:col-span-3 flex items-end gap-2">
              <button
                type="button"
                disabled={busy !== null || passphrase.length < 8}
                onClick={() => void handlePush()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <CloudUpload className="h-3.5 w-3.5" />
                {busy === 'push'
                  ? isEn
                    ? 'Pushing...'
                    : 'Đang đẩy...'
                  : isEn
                    ? 'Push'
                    : 'Đẩy lên'}
              </button>
              <button
                type="button"
                disabled={busy !== null || passphrase.length < 8 || !summary?.exists}
                onClick={() => void handlePull()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-200/80 dark:hover:bg-white/20 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <CloudDownload className="h-3.5 w-3.5" />
                {busy === 'pull'
                  ? isEn
                    ? 'Pulling...'
                    : 'Đang tải...'
                  : isEn
                    ? 'Pull'
                    : 'Tải về'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-100 dark:border-slate-800 pt-3 text-[11px] font-mono text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-sans font-medium">
              <ShieldCheck className="h-3.5 w-3.5" />
              {summary?.exists
                ? isEn
                  ? `Revision #${summary.lastSyncRevision}`
                  : `Bản đồng bộ #${summary.lastSyncRevision}`
                : isEn
                  ? 'No cloud snapshot yet'
                  : 'Chưa có bản đồng bộ nào'}
            </span>
            {summary?.exists && (
              <>
                <span>
                  {summary.lastChunkCount} {isEn ? 'encrypted chunks' : 'phân mảnh mã hóa'}
                </span>
                <span>{formatBytes(summary.totalCipherBytes)}</span>
                {summary.updatedAtIso && (
                  <span>
                    {new Date(summary.updatedAtIso).toLocaleString(isEn ? 'en-US' : 'vi-VN')}
                  </span>
                )}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
          {isEn
            ? 'Connect your verified Google account above to push or pull end-to-end encrypted workspace data across devices.'
            : 'Kết nối tài khoản Google đã xác minh ở trên để đẩy hoặc kéo dữ liệu mã hóa đầu-cuối giữa máy nội bộ và bản web trên nhiều thiết bị.'}
        </div>
      )}
    </div>
  );
}
