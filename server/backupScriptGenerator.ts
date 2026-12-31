export type ResticScriptPlatform = 'windows' | 'linux';
export type ResticScriptMode = 'backup' | 'restore';

export function buildResticScript(
  platform: ResticScriptPlatform,
  mode: ResticScriptMode,
): { filename: string; contentType: string; content: string } {
  if (mode === 'restore') {
    if (platform === 'windows') {
      return {
        filename: 'ei_restic_restore.ps1',
        contentType: 'text/plain; charset=utf-8',
        content: buildWindowsRestoreScript(),
      };
    }
    return {
      filename: 'ei_restic_restore.sh',
      contentType: 'text/x-shellscript; charset=utf-8',
      content: buildLinuxRestoreScript(),
    };
  }

  if (platform === 'windows') {
    return {
      filename: 'ei_restic_backup.ps1',
      contentType: 'text/plain; charset=utf-8',
      content: buildWindowsBackupScript(),
    };
  }
  return {
    filename: 'ei_restic_backup.sh',
    contentType: 'text/x-shellscript; charset=utf-8',
    content: buildLinuxBackupScript(),
  };
}

function buildLinuxBackupScript(): string {
  return `#!/usr/bin/env bash
# ==============================================================================
# EI Automation Suite — Sao lưu tăng dần 3-2-1 bằng restic (Linux / Cloud)
#
# QUAN TRỌNG:
# 1. Cất RESTIC_PASSWORD và VAULT_MASTER_KEY ở HAI NƠI ĐỘC LẬP ngoài máy chủ.
#    Mất một trong hai là KHÔNG thể khôi phục tệp đã mã hóa.
# 2. Khởi tạo kho đám mây ĐÚNG chuẩn để restic copy khử trùng lặp hiệu quả:
#      restic -r "$RESTIC_REPO_NAS" init
#      restic -r "$RESTIC_REPO_CLOUD" init --from-repo "$RESTIC_REPO_NAS" --copy-chunker-params
# 3. KHÔNG bật Object Lock trực tiếp trước khi thử nghiệm \`restic forget --prune\`
#    trên bucket thử nghiệm (thời hạn khóa có thể chặn xóa gói cũ và đội dung lượng).
# 4. Chạy định kỳ:
#      - Sao lưu hằng ngày:   ./ei_restic_backup.sh
#      - Bảo trì hằng tuần:   ./ei_restic_backup.sh --maintenance
# ==============================================================================
set -euo pipefail

MAINTENANCE_MODE=0
if [[ "\${1:-}" == "--maintenance" ]]; then
  MAINTENANCE_MODE=1
fi

: "\${EI_SERVER_URL:=http://127.0.0.1:3000}"
: "\${EI_VAULT_DATA_DIR:=./.ei_vault_data}"
: "\${BACKUP_LOCK_TOKEN:?Thiếu biến môi trường BACKUP_LOCK_TOKEN (tối thiểu 16 ký tự)}"
: "\${RESTIC_REPO_NAS:?Thiếu RESTIC_REPO_NAS (ổ cứng ngoài hoặc NAS)}"
: "\${RESTIC_REPO_CLOUD:?Thiếu RESTIC_REPO_CLOUD (Backblaze B2 / S3 / GCS)}"
: "\${LOCK_TTL_SECONDS:=180}"
: "\${LOCK_RENEW_INTERVAL_SECONDS:=45}"

# Khuyến nghị dùng RESTIC_PASSWORD_FILE (chmod 600) thay vì RESTIC_PASSWORD trực tiếp.
if [[ -z "\${RESTIC_PASSWORD_FILE:-}" && -z "\${RESTIC_PASSWORD:-}" ]]; then
  echo "[LỖI] Cần khai báo RESTIC_PASSWORD_FILE hoặc RESTIC_PASSWORD." >&2
  exit 1
fi

# Nếu 2 kho dùng mật khẩu khác nhau, đặt RESTIC_FROM_PASSWORD_FILE cho kho NAS nguồn
# và RESTIC_PASSWORD_FILE cho kho đám mây đích.
NAS_PW_ARGS=()
FROM_PW_ARGS=()
if [[ -n "\${RESTIC_FROM_PASSWORD_FILE:-}" ]]; then
  NAS_PW_ARGS=(--password-file "\${RESTIC_FROM_PASSWORD_FILE}")
  FROM_PW_ARGS=(--from-password-file "\${RESTIC_FROM_PASSWORD_FILE}")
fi

LOCK_ID=""
HEARTBEAT_PID=""
RENEW_FAILED_FLAG="$(mktemp)"
rm -f "\${RENEW_FAILED_FLAG}"

report_status() {
  local status="$1"
  local detail="$2"
  local snapshot_id="\${3:-}"
  local target="\${4:-nas+cloud}"
  local payload
  payload="$(node -e 'console.log(JSON.stringify({status:process.argv[1],detail:process.argv[2],snapshotId:process.argv[3]||null,target:process.argv[4]}))' "$status" "$detail" "$snapshot_id" "$target")"
  curl -fsS -m 15 -X POST "\${EI_SERVER_URL}/api/admin/storage/backup-status" \\
    -H "Content-Type: application/json" \\
    -H "X-Backup-Token: \${BACKUP_LOCK_TOKEN}" \\
    -d "\${payload}" >/dev/null || echo "[CẢNH BÁO] Không gửi được trạng thái sao lưu lên máy chủ." >&2
}

stop_heartbeat() {
  if [[ -n "\${HEARTBEAT_PID}" ]]; then
    kill "\${HEARTBEAT_PID}" 2>/dev/null || true
    wait "\${HEARTBEAT_PID}" 2>/dev/null || true
    HEARTBEAT_PID=""
  fi
}

release_lock() {
  stop_heartbeat
  if [[ -n "\${LOCK_ID}" ]]; then
    local body
    body="$(node -e 'console.log(JSON.stringify({lockId:process.argv[1]}))' "\${LOCK_ID}")"
    curl -fsS -m 10 -X POST "\${EI_SERVER_URL}/api/admin/storage/write-lock/release" \\
      -H "Content-Type: application/json" \\
      -H "X-Backup-Token: \${BACKUP_LOCK_TOKEN}" \\
      -d "\${body}" >/dev/null || echo "[CẢNH BÁO] Không mở được khóa ghi (sẽ tự mở khi hết TTL \${LOCK_TTL_SECONDS}s)." >&2
    LOCK_ID=""
  fi
}

cleanup() {
  release_lock
  rm -f "\${RENEW_FAILED_FLAG}"
}
trap cleanup EXIT INT TERM

if [[ ! -d "\${EI_VAULT_DATA_DIR}" ]]; then
  report_status "error" "Không tìm thấy thư mục kho thật: \${EI_VAULT_DATA_DIR}" "" "nas"
  echo "[LỖI] Không tìm thấy thư mục kho thật: \${EI_VAULT_DATA_DIR}" >&2
  exit 1
fi

if [[ "\${MAINTENANCE_MODE}" -eq 1 ]]; then
  echo "[BẢO TRÌ] Chạy forget --prune và check trên CẢ HAI kho (NAS + Cloud)..."
  # Lưu ý Object Lock: hãy thử trước với bucket thử nghiệm để bảo đảm prune không bị khóa giữ gói cũ!
  restic -r "\${RESTIC_REPO_NAS}" \${NAS_PW_ARGS[@]+"\${NAS_PW_ARGS[@]}"} forget --prune --keep-daily 14 --keep-weekly 8 --keep-monthly 12
  restic -r "\${RESTIC_REPO_NAS}" \${NAS_PW_ARGS[@]+"\${NAS_PW_ARGS[@]}"} check --read-data-subset=10%
  restic -r "\${RESTIC_REPO_CLOUD}" forget --prune --keep-daily 14 --keep-weekly 8 --keep-monthly 12
  restic -r "\${RESTIC_REPO_CLOUD}" check --read-data-subset=10%
  echo "[OK] Bảo trì và kiểm tra toàn vẹn cả 2 kho hoàn tất."
  exit 0
fi

# 1. Bật khóa ghi có xác thực (máy chủ chờ lệnh ghi đang dở hoàn tất trước khi trả 200)
echo "[1/5] Bật khóa ghi tạm (TTL=\${LOCK_TTL_SECONDS}s) và chờ lệnh ghi đang dở hoàn tất..."
ACQUIRE_BODY="$(node -e 'console.log(JSON.stringify({ttlSeconds:Number(process.argv[1]),reason:"restic backup to NAS"}))' "\${LOCK_TTL_SECONDS}")"
ACQUIRE_RES="$(curl -fsS -m 30 -X POST "\${EI_SERVER_URL}/api/admin/storage/write-lock/acquire" \\
  -H "Content-Type: application/json" \\
  -H "X-Backup-Token: \${BACKUP_LOCK_TOKEN}" \\
  -d "\${ACQUIRE_BODY}")" || {
    report_status "error" "Không bật được khóa ghi tạm trước khi sao lưu." "" "nas"
    exit 1
  }

LOCK_ID="$(echo "\${ACQUIRE_RES}" | node -e 'const d = JSON.parse(require("fs").readFileSync(0,"utf8")); if (!d.lockId) process.exit(1); console.log(d.lockId);')"

# 2. Gia hạn khóa ghi định kỳ (nếu gia hạn lỗi hoặc TTL hết hạn -> đánh dấu bản sao lưu KHÔNG đạt!)
(
  while true; do
    sleep "\${LOCK_RENEW_INTERVAL_SECONDS}"
    RENEW_BODY="$(node -e 'console.log(JSON.stringify({lockId:process.argv[1],ttlSeconds:Number(process.argv[2])}))' "\${LOCK_ID}" "\${LOCK_TTL_SECONDS}")"
    if ! curl -fsS -m 10 -X POST "\${EI_SERVER_URL}/api/admin/storage/write-lock/renew" \\
      -H "Content-Type: application/json" \\
      -H "X-Backup-Token: \${BACKUP_LOCK_TOKEN}" \\
      -d "\${RENEW_BODY}" >/dev/null 2>&1; then
      echo "renew_failed_or_expired" > "\${RENEW_FAILED_FLAG}"
      echo "[LỖI] Gia hạn khóa ghi thất bại hoặc TTL đã hết hạn giữa chừng!" >&2
      exit 1
    fi
  done
) &
HEARTBEAT_PID=$!

# 3. Sao lưu TOÀN BỘ thư mục kho thật (mọi tệp, không chỉ lọc .enc), loại trừ .ei_vault_ephemeral và tệp tạm
echo "[2/5] Chạy restic backup toàn bộ \${EI_VAULT_DATA_DIR} -> NAS..."
if ! restic -r "\${RESTIC_REPO_NAS}" \${NAS_PW_ARGS[@]+"\${NAS_PW_ARGS[@]}"} backup "\${EI_VAULT_DATA_DIR}" \\
  --exclude "**/.ei_vault_ephemeral/**" \\
  --exclude "*.tmp-*" \\
  --tag "ei-vault" \\
  --verbose; then
  release_lock
  report_status "error" "Lệnh restic backup vào NAS thất bại." "" "nas"
  exit 1
fi

SNAPSHOT_ID="$(restic -r "\${RESTIC_REPO_NAS}" \${NAS_PW_ARGS[@]+"\${NAS_PW_ARGS[@]}"} snapshots --tag "ei-vault" --latest 1 --json | node -e 'const a = JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(a[0]?.short_id || "");')"

# Gia hạn đồng bộ lần cuối ngay sau restic backup để phát hiện trường hợp máy chủ khởi động lại giữa chừng
FINAL_RENEW_BODY="$(node -e 'console.log(JSON.stringify({lockId:process.argv[1],ttlSeconds:Number(process.argv[2])}))' "\${LOCK_ID}" "\${LOCK_TTL_SECONDS}")"
if ! curl -fsS -m 10 -X POST "\${EI_SERVER_URL}/api/admin/storage/write-lock/renew" \\
  -H "Content-Type: application/json" \\
  -H "X-Backup-Token: \${BACKUP_LOCK_TOKEN}" \\
  -d "\${FINAL_RENEW_BODY}" >/dev/null 2>&1; then
  release_lock
  report_status "error" "Gia hạn khóa ghi cuối cùng ngay sau restic backup thất bại (có thể máy chủ đã khởi động lại hoặc TTL hết hạn) — bản \${SNAPSHOT_ID:-n/a} KHÔNG đạt." "\${SNAPSHOT_ID}" "nas"
  echo "[LỖI] Bản sao lưu không đạt do xác nhận khóa ghi lần cuối thất bại!" >&2
  exit 1
fi

# Kiểm tra khóa ghi có từng mất hiệu lực / gia hạn lỗi trong lúc sao lưu không
if [[ -f "\${RENEW_FAILED_FLAG}" ]]; then
  release_lock
  report_status "error" "Khóa ghi hết hạn hoặc gia hạn thất bại trong lúc sao lưu — bản \${SNAPSHOT_ID:-n/a} KHÔNG đạt tính nhất quán." "\${SNAPSHOT_ID}" "nas"
  echo "[LỖI] Bản sao lưu không đạt do mất khóa ghi giữa chừng!" >&2
  exit 1
fi

# 4. MỞ KHÓA GHI NGAY sau chặng NAS (giảm tối đa thời gian khóa hệ thống!)
echo "[3/5] Mở khóa ghi tạm ngay lập tức (snapshot NAS: \${SNAPSHOT_ID})..."
release_lock

# 5. Sao chép snapshot từ NAS lên đám mây (KHÔNG cần khóa ghi máy chủ)
echo "[4/5] Đẩy snapshot \${SNAPSHOT_ID} từ NAS lên đám mây bằng restic copy..."
if ! restic -r "\${RESTIC_REPO_CLOUD}" copy \\
  --from-repo "\${RESTIC_REPO_NAS}" \${FROM_PW_ARGS[@]+"\${FROM_PW_ARGS[@]}"} \\
  "\${SNAPSHOT_ID}"; then
  report_status "error" "Đã lưu NAS (\${SNAPSHOT_ID}) nhưng restic copy lên đám mây THẤT BẠI." "\${SNAPSHOT_ID}" "cloud"
  exit 1
fi

# 6. Báo thành công về máy chủ (làm mới đồng hồ cảnh báo 48 giờ)
echo "[5/5] Ghi nhận sao lưu 3-2-1 thành công!"
report_status "ok" "Sao lưu NAS + restic copy Cloud thành công (\${SNAPSHOT_ID})." "\${SNAPSHOT_ID}" "nas+cloud"
echo "[HOÀN TẤT] Snapshot \${SNAPSHOT_ID} đã có mặt trên cả NAS lẫn đám mây."
`;
}

function buildWindowsBackupScript(): string {
  return `<#
==============================================================================
EI Automation Suite — Sao lưu tăng dần 3-2-1 bằng restic (Windows PowerShell)

QUAN TRỌNG:
1. Cất RESTIC_PASSWORD và VAULT_MASTER_KEY ở HAI NƠI ĐỘC LẬP ngoài máy chủ.
   Mất một trong hai là KHÔNG thể khôi phục tệp đã mã hóa.
2. Khởi tạo kho đám mây ĐÚNG chuẩn để restic copy khử trùng lặp hiệu quả:
     restic -r "$env:RESTIC_REPO_NAS" init
     restic -r "$env:RESTIC_REPO_CLOUD" init --from-repo "$env:RESTIC_REPO_NAS" --copy-chunker-params
3. KHÔNG bật Object Lock trước khi thử nghiệm \`restic forget --prune\`
   trên bucket thử nghiệm (thời hạn khóa có thể chặn xóa gói cũ và đội dung lượng).
4. Chạy qua Task Scheduler:
     - Hằng ngày:   pwsh -File ei_restic_backup.ps1
     - Hằng tuần:   pwsh -File ei_restic_backup.ps1 -Maintenance
==============================================================================
#>
param(
  [switch]$Maintenance
)

$ErrorActionPreference = 'Stop'

$ServerUrl = if ($env:EI_SERVER_URL) { $env:EI_SERVER_URL.TrimEnd('/') } else { 'http://127.0.0.1:3000' }
$VaultDir  = if ($env:EI_VAULT_DATA_DIR) { $env:EI_VAULT_DATA_DIR } else { '.\\.ei_vault_data' }
$LockToken = $env:BACKUP_LOCK_TOKEN
$RepoNas   = $env:RESTIC_REPO_NAS
$RepoCloud = $env:RESTIC_REPO_CLOUD
$TtlSec    = if ($env:LOCK_TTL_SECONDS) { [int]$env:LOCK_TTL_SECONDS } else { 180 }
$RenewSec  = if ($env:LOCK_RENEW_INTERVAL_SECONDS) { [int]$env:LOCK_RENEW_INTERVAL_SECONDS } else { 45 }

if (-not $LockToken -or $LockToken.Length -lt 16) { throw "Thiếu BACKUP_LOCK_TOKEN (tối thiểu 16 ký tự)." }
if (-not $RepoNas)   { throw "Thiếu RESTIC_REPO_NAS (ổ cứng ngoài hoặc NAS)." }
if (-not $RepoCloud) { throw "Thiếu RESTIC_REPO_CLOUD (B2 / S3 / GCS)." }
if (-not $env:RESTIC_PASSWORD_FILE -and -not $env:RESTIC_PASSWORD) {
  throw "Cần khai báo RESTIC_PASSWORD_FILE hoặc RESTIC_PASSWORD."
}
if (-not (Test-Path -LiteralPath $VaultDir -PathType Container)) {
  throw "Không tìm thấy thư mục kho thật: $VaultDir"
}

$Headers = @{ 'X-Backup-Token' = $LockToken; 'Content-Type' = 'application/json' }
# Nếu 2 kho dùng mật khẩu khác nhau, đặt RESTIC_FROM_PASSWORD_FILE cho kho NAS nguồn
# và RESTIC_PASSWORD_FILE cho kho đám mây đích.
$NasPwArgs = if ($env:RESTIC_FROM_PASSWORD_FILE) { @('--password-file', $env:RESTIC_FROM_PASSWORD_FILE) } else { @() }

function Send-BackupStatus([string]$Status, [string]$Detail, [string]$SnapshotId = '', [string]$Target = 'nas+cloud') {
  try {
    $body = @{ status = $Status; detail = $Detail; snapshotId = $(if ($SnapshotId) { $SnapshotId } else { $null }); target = $Target } | ConvertTo-Json -Compress
    Invoke-RestMethod -Method Post -Uri "$ServerUrl/api/admin/storage/backup-status" -Headers $Headers -Body $body -TimeoutSec 15 | Out-Null
  } catch {
    Write-Warning "Không gửi được trạng thái sao lưu lên máy chủ: $($_.Exception.Message)"
  }
}

if ($Maintenance) {
  Write-Host "[BẢO TRÌ] Chạy forget --prune và check trên CẢ HAI kho (NAS + Cloud)..."
  & restic -r $RepoNas @NasPwArgs forget --prune --keep-daily 14 --keep-weekly 8 --keep-monthly 12
  if ($LASTEXITCODE -ne 0) { throw "forget --prune trên NAS thất bại." }
  & restic -r $RepoNas @NasPwArgs check --read-data-subset=10%
  if ($LASTEXITCODE -ne 0) { throw "restic check trên NAS thất bại." }

  & restic -r $RepoCloud forget --prune --keep-daily 14 --keep-weekly 8 --keep-monthly 12
  if ($LASTEXITCODE -ne 0) { throw "forget --prune trên Cloud thất bại." }
  & restic -r $RepoCloud check --read-data-subset=10%
  if ($LASTEXITCODE -ne 0) { throw "restic check trên Cloud thất bại." }
  Write-Host "[OK] Bảo trì và kiểm tra toàn vẹn cả 2 kho hoàn tất."
  exit 0
}

$LockId = $null
$RenewJob = $null
$RenewFailedFlag = [System.IO.Path]::GetTempFileName()
Remove-Item -LiteralPath $RenewFailedFlag -Force -ErrorAction SilentlyContinue

function Release-VaultLock {
  if ($script:RenewJob) {
    Stop-Job -Job $script:RenewJob -ErrorAction SilentlyContinue | Out-Null
    Remove-Job -Job $script:RenewJob -Force -ErrorAction SilentlyContinue | Out-Null
    $script:RenewJob = $null
  }
  if ($script:LockId) {
    try {
      $relBody = @{ lockId = $script:LockId } | ConvertTo-Json -Compress
      Invoke-RestMethod -Method Post -Uri "$ServerUrl/api/admin/storage/write-lock/release" -Headers $Headers -Body $relBody -TimeoutSec 10 | Out-Null
    } catch {
      Write-Warning "Không mở được khóa ghi (sẽ tự mở khi hết TTL \${TtlSec}s)."
    }
    $script:LockId = $null
  }
}

$SnapshotId = ''
$PendingErrorDetail = $null
$PendingErrorTarget = 'nas'
try {
  Write-Host "[1/5] Bật khóa ghi tạm (TTL=\${TtlSec}s) và chờ lệnh ghi đang dở hoàn tất..."
  $acqBody = @{ ttlSeconds = $TtlSec; reason = 'restic backup to NAS' } | ConvertTo-Json -Compress
  $acqRes = Invoke-RestMethod -Method Post -Uri "$ServerUrl/api/admin/storage/write-lock/acquire" -Headers $Headers -Body $acqBody -TimeoutSec 30
  $LockId = $acqRes.lockId
  if (-not $LockId) { throw "Máy chủ không trả về lockId." }

  # Tác vụ nền gia hạn khóa định kỳ — lỗi hoặc hết TTL sẽ ghi cờ thất bại
  $RenewJob = Start-Job -ScriptBlock {
    param($Url, $Token, $Id, $Ttl, $Interval, $FlagFile)
    $h = @{ 'X-Backup-Token' = $Token; 'Content-Type' = 'application/json' }
    $body = @{ lockId = $Id; ttlSeconds = $Ttl } | ConvertTo-Json -Compress
    while ($true) {
      Start-Sleep -Seconds $Interval
      try {
        Invoke-RestMethod -Method Post -Uri "$Url/api/admin/storage/write-lock/renew" -Headers $h -Body $body -TimeoutSec 10 | Out-Null
      } catch {
        Set-Content -LiteralPath $FlagFile -Value 'renew_failed_or_expired'
        break
      }
    }
  } -ArgumentList $ServerUrl, $LockToken, $LockId, $TtlSec, $RenewSec, $RenewFailedFlag

  Write-Host "[2/5] Chạy restic backup toàn bộ $VaultDir -> NAS..."
  & restic -r $RepoNas @NasPwArgs backup $VaultDir --exclude '**/.ei_vault_ephemeral/**' --exclude '*.tmp-*' --tag 'ei-vault' --verbose
  if ($LASTEXITCODE -ne 0) {
    $PendingErrorDetail = 'Lệnh restic backup vào NAS thất bại.'
    $PendingErrorTarget = 'nas'
    throw "restic backup vào NAS thất bại."
  }

  $snapJson = & restic -r $RepoNas @NasPwArgs snapshots --tag 'ei-vault' --latest 1 --json | ConvertFrom-Json
  if ($snapJson -and $snapJson.Count -gt 0) { $SnapshotId = [string]$snapJson[0].short_id }

  # Gia hạn đồng bộ lần cuối ngay sau restic backup để phát hiện trường hợp máy chủ khởi động lại giữa chừng
  try {
    $finalRenewBody = @{ lockId = $LockId; ttlSeconds = $TtlSec } | ConvertTo-Json -Compress
    Invoke-RestMethod -Method Post -Uri "$ServerUrl/api/admin/storage/write-lock/renew" -Headers $Headers -Body $finalRenewBody -TimeoutSec 10 | Out-Null
  } catch {
    $PendingErrorDetail = "Gia hạn khóa ghi cuối cùng ngay sau restic backup thất bại (có thể máy chủ đã khởi động lại hoặc TTL hết hạn) — bản $SnapshotId KHÔNG đạt."
    $PendingErrorTarget = 'nas'
    throw "Xác nhận khóa ghi lần cuối thất bại — đánh dấu bản sao lưu KHÔNG đạt."
  }

  if (Test-Path -LiteralPath $RenewFailedFlag) {
    $PendingErrorDetail = "Khóa ghi hết hạn hoặc gia hạn thất bại trong lúc sao lưu — bản $SnapshotId KHÔNG đạt tính nhất quán."
    $PendingErrorTarget = 'nas'
    throw "Khóa ghi mất hiệu lực giữa chừng — đánh dấu bản sao lưu KHÔNG đạt."
  }
} finally {
  Write-Host "[3/5] Mở khóa ghi tạm ngay lập tức..."
  Release-VaultLock
  Remove-Item -LiteralPath $RenewFailedFlag -Force -ErrorAction SilentlyContinue
  if ($PendingErrorDetail) {
    Send-BackupStatus 'error' $PendingErrorDetail $SnapshotId $PendingErrorTarget
  }
}

Write-Host "[4/5] Đẩy snapshot $SnapshotId từ NAS lên đám mây bằng restic copy..."
$CopyArgs = @('-r', $RepoCloud, 'copy', '--from-repo', $RepoNas)
if ($env:RESTIC_FROM_PASSWORD_FILE) { $CopyArgs += @('--from-password-file', $env:RESTIC_FROM_PASSWORD_FILE) }
$CopyArgs += $SnapshotId
& restic @CopyArgs
if ($LASTEXITCODE -ne 0) {
  Send-BackupStatus 'error' "Đã lưu NAS ($SnapshotId) nhưng restic copy lên đám mây THẤT BẠI." $SnapshotId 'cloud'
  throw "restic copy lên đám mây thất bại."
}

Write-Host "[5/5] Ghi nhận sao lưu 3-2-1 thành công!"
Send-BackupStatus 'ok' "Sao lưu NAS + restic copy Cloud thành công ($SnapshotId)." $SnapshotId 'nas+cloud'
Write-Host "[HOÀN TẤT] Snapshot $SnapshotId đã có mặt trên cả NAS lẫn đám mây."
`;
}

function buildLinuxRestoreScript(): string {
  return `#!/usr/bin/env bash
# ==============================================================================
# EI Automation Suite — Khôi phục kho dữ liệu trên máy trắng bằng restic
#
# QUY TRÌNH KHÔI PHỤC:
#   Máy trắng -> restic restore -> cấp lại VAULT_MASTER_KEY
#             -> khởi động máy chủ (key_check.enc đạt) -> mở thử PDF / Excel
#
# Sử dụng:
#   RESTIC_REPO=<đường_dẫn_NAS_hoặc_Cloud> RESTIC_PASSWORD_FILE=... \\
#     ./ei_restic_restore.sh /duong/dan/khoi_phuc_moi [snapshot_id|latest]
# ==============================================================================
set -euo pipefail

: "\${RESTIC_REPO:?Thiếu RESTIC_REPO (NAS hoặc kho đám mây B2/S3/GCS)}"
if [[ -z "\${RESTIC_PASSWORD_FILE:-}" && -z "\${RESTIC_PASSWORD:-}" ]]; then
  echo "[LỖI] Cần khai báo RESTIC_PASSWORD_FILE hoặc RESTIC_PASSWORD." >&2
  exit 1
fi

TARGET_DIR="\${1:-}"
SNAPSHOT_ID="\${2:-latest}"

if [[ -z "\${TARGET_DIR}" ]]; then
  echo "Các snapshot hiện có trong \${RESTIC_REPO}:"
  restic -r "\${RESTIC_REPO}" snapshots
  echo ""
  echo "Cách chạy: \$0 <thư_mục_trống_để_khôi_phục> [snapshot_id|latest]"
  exit 1
fi

mkdir -p "\${TARGET_DIR}"
echo "[1/3] Đang khôi phục snapshot '\${SNAPSHOT_ID}' vào \${TARGET_DIR}..."
restic -r "\${RESTIC_REPO}" restore "\${SNAPSHOT_ID}" --target "\${TARGET_DIR}"

echo "[2/3] Kiểm tra cấu trúc kho đã khôi phục:"
find "\${TARGET_DIR}" -maxdepth 3 \\( -name "key_check.enc" -o -name "structured" -o -name "vault" -o -name "audit" \\)

echo "[3/3] CÁC BƯỚC TIẾP THEO BẮT BUỘC:"
echo "  1. Trỏ biến môi trường STORAGE_DATA_DIR tới thư mục '.ei_vault_data' vừa khôi phục."
echo "  2. Cấp lại đúng VAULT_MASTER_KEY gốc (cất tách riêng khỏi mật khẩu restic)."
echo "  3. Khởi động máy chủ -> xác nhận log báo key_check.enc ĐẠT."
echo "  4. Đăng nhập Quản trị -> Storage & Vault -> chạy 'Kiểm tra toàn vẹn toàn bộ kho'."
echo "  5. Tải xuống và mở thử trực tiếp tệp PDF và Excel thực tế!"
`;
}

function buildWindowsRestoreScript(): string {
  return `<#
==============================================================================
EI Automation Suite — Khôi phục kho dữ liệu trên máy trắng (Windows PowerShell)

QUY TRÌNH KHÔI PHỤC:
  Máy trắng -> restic restore -> cấp lại VAULT_MASTER_KEY
            -> khởi động máy chủ (key_check.enc đạt) -> mở thử PDF / Excel
==============================================================================
#>
param(
  [Parameter(Mandatory = $false)][string]$TargetDir = '',
  [Parameter(Mandatory = $false)][string]$SnapshotId = 'latest'
)

$ErrorActionPreference = 'Stop'
$Repo = $env:RESTIC_REPO
if (-not $Repo) { throw "Thiếu RESTIC_REPO (NAS hoặc kho đám mây B2/S3/GCS)." }
if (-not $env:RESTIC_PASSWORD_FILE -and -not $env:RESTIC_PASSWORD) {
  throw "Cần khai báo RESTIC_PASSWORD_FILE hoặc RESTIC_PASSWORD."
}

if (-not $TargetDir) {
  Write-Host "Các snapshot hiện có trong $Repo:"
  & restic -r $Repo snapshots
  Write-Host ""
  Write-Host "Cách chạy: .\\ei_restic_restore.ps1 -TargetDir C:\\EI_Restore -SnapshotId latest"
  exit 1
}

New-Item -ItemType Directory -Force -Path $TargetDir | Out-Null
Write-Host "[1/3] Đang khôi phục snapshot '$SnapshotId' vào $TargetDir..."
& restic -r $Repo restore $SnapshotId --target $TargetDir
if ($LASTEXITCODE -ne 0) { throw "restic restore thất bại." }

Write-Host "[2/3] Kiểm tra cấu trúc kho đã khôi phục:"
Get-ChildItem -LiteralPath $TargetDir -Recurse -Depth 3 -Include 'key_check.enc','structured','vault','audit' | Select-Object FullName

Write-Host "[3/3] CÁC BƯỚC TIẾP THEO BẮT BUỘC:"
Write-Host "  1. Trỏ biến môi trường STORAGE_DATA_DIR tới thư mục '.ei_vault_data' vừa khôi phục."
Write-Host "  2. Cấp lại đúng VAULT_MASTER_KEY gốc (cất tách riêng khỏi mật khẩu restic)."
Write-Host "  3. Khởi động máy chủ -> xác nhận log báo key_check.enc ĐẠT."
Write-Host "  4. Đăng nhập Quản trị -> Storage & Vault -> chạy 'Kiểm tra toàn vẹn toàn bộ kho'."
Write-Host "  5. Tải xuống và mở thử trực tiếp tệp PDF và Excel thực tế!"
`;
}
