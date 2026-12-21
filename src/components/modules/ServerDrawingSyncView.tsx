import { useState } from 'react';
import { RefreshCw } from 'lucide-react';

type SyncMode = 'one_way' | 'new_only' | 'compare';

interface SyncRow {
  id: string;
  fileName: string;
  ext: string;
  serverDate: string;
  localDate: string;
  action: 'Cần cập nhật' | 'Tệp mới' | 'Đã khớp';
}

const SYNC_MODES: { id: SyncMode; label: string }[] = [
  { id: 'compare', label: 'Chỉ đối chiếu' },
  { id: 'new_only', label: 'Bổ sung mới' },
  { id: 'one_way', label: 'Đồng bộ một chiều' },
];

export default function ServerDrawingSyncView() {
  const [serverPath, setServerPath] = useState('\\\\FILESERVER\\Engineering\\Drawings');
  const [localPath, setLocalPath] = useState('D:\\EI_Workspace\\Drawings');
  const [syncMode, setSyncMode] = useState<SyncMode>('compare');
  const [extensions, setExtensions] = useState<string[]>(['.pdf', '.dwg', '.xlsx']);
  const [dryRun, setDryRun] = useState(true);
  const [rows, setRows] = useState<SyncRow[]>([]);
  const [notice, setNotice] = useState('');

  function toggleExt(ext: string) {
    setExtensions((prev) =>
      prev.includes(ext) ? prev.filter((item) => item !== ext) : [...prev, ext],
    );
  }

  function handleLoadSample() {
    setRows([
      {
        id: 's1',
        fileName: 'EL-101_SingleLine_Rev4.pdf',
        ext: '.pdf',
        serverDate: '20/12/2026 14:20',
        localDate: '18/12/2026 09:05',
        action: 'Cần cập nhật',
      },
      {
        id: 's2',
        fileName: 'IN-204_LoopDiagram_Rev2.dwg',
        ext: '.dwg',
        serverDate: '20/12/2026 16:45',
        localDate: '—',
        action: 'Tệp mới',
      },
      {
        id: 's3',
        fileName: 'EI_Drawing_Register.xlsx',
        ext: '.xlsx',
        serverDate: '19/12/2026 11:10',
        localDate: '19/12/2026 11:10',
        action: 'Đã khớp',
      },
    ]);
    setNotice('Đã nạp dữ liệu đối chiếu mẫu để duyệt bố cục bảng.');
  }

  function handleScan() {
    setNotice(
      'Giao diện đã sẵn sàng gửi tham số đường dẫn và bộ lọc định dạng tới mod_server_drawing_sync.',
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">02_Modules/mod_server_drawing_sync/</span>
            <span aria-hidden="true">·</span>
            <span>03_UI_Frontend/views/server_drawing_sync.html</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">
            Đồng bộ bản vẽ
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            So sánh phiên bản bản vẽ giữa máy chủ nội bộ và thư mục cục bộ trước khi cập nhật.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/90 dark:hover:bg-white/20 whitespace-nowrap"
          >
            Nạp mẫu đối chiếu
          </button>
          <button
            type="button"
            onClick={handleScan}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Quét chênh lệch</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 px-4 py-3 text-xs text-slate-800 dark:text-slate-200">
          {notice}
        </div>
      )}

      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor="srv-path"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Đường dẫn máy chủ nguồn
            </label>
            <input
              id="srv-path"
              type="text"
              value={serverPath}
              onChange={(e) => setServerPath(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="local-path"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Thư mục làm việc cục bộ
            </label>
            <input
              id="local-path"
              type="text"
              value={localPath}
              onChange={(e) => setLocalPath(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-col gap-4 border-t border-slate-200 dark:border-slate-800 pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
            {SYNC_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setSyncMode(m.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  syncMode === m.id
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
            <div className="flex items-center gap-3">
              <span className="text-slate-500 dark:text-slate-400">Định dạng:</span>
              {['.pdf', '.dwg', '.xlsx'].map((ext) => (
                <label key={ext} className="flex items-center gap-1.5 cursor-pointer font-mono">
                  <input
                    type="checkbox"
                    checked={extensions.includes(ext)}
                    onChange={() => toggleExt(ext)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
                  />
                  <span>{ext}</span>
                </label>
              ))}
            </div>
            <label className="flex items-center gap-1.5 cursor-pointer border-l border-slate-200 dark:border-slate-700 pl-4">
              <input
                type="checkbox"
                checked={dryRun}
                onChange={(e) => setDryRun(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-700"
              />
              <span>Chạy thử (không ghi đè)</span>
            </label>
          </div>
        </div>
      </div>

      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
            Kết quả đối chiếu bản vẽ
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {rows.length} bản ghi
          </span>
        </div>

        <div className="overflow-x-auto">
          {rows.length > 0 ? (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-2.5 font-medium">Tên tệp bản vẽ</th>
                  <th className="px-5 py-2.5 font-medium">Cập nhật máy chủ</th>
                  <th className="px-5 py-2.5 font-medium">Cập nhật cục bộ</th>
                  <th className="px-5 py-2.5 font-medium text-right">Hành động</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                    <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100">
                      {row.fileName}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {row.serverDate}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {row.localDate}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-medium whitespace-nowrap ${
                        row.action === 'Cần cập nhật'
                          ? 'text-amber-700 dark:text-amber-400'
                          : row.action === 'Tệp mới'
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {row.action}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="flex min-h-[220px] flex-col items-center justify-center gap-2 px-6 py-10 text-center">
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Chưa có kết quả đối chiếu
              </p>
              <p className="max-w-md text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                Nhập đường dẫn máy chủ nguồn, thư mục cục bộ và bấm &ldquo;Nạp mẫu đối chiếu&rdquo; để kiểm tra bố cục bảng so sánh.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
