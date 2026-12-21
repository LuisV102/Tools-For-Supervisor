import { useRef, useState } from 'react';
import { FileUp, Scissors, Trash2 } from 'lucide-react';

type SplitMode = 'every_n' | 'ranges' | 'bookmark' | 'excel';

interface SplitOutputRow {
  id: string;
  fileName: string;
  range: string;
  pages: number;
}

const SPLIT_MODES: { id: SplitMode; label: string }[] = [
  { id: 'every_n', label: 'Theo số trang' },
  { id: 'ranges', label: 'Khoảng trang' },
  { id: 'bookmark', label: 'Bookmark' },
  { id: 'excel', label: 'Bảng Excel' },
];

export default function PdfSplittingView() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [sourceFile, setSourceFile] = useState('');
  const [mode, setMode] = useState<SplitMode>('every_n');
  const [pagesPerFile, setPagesPerFile] = useState('1');
  const [customRanges, setCustomRanges] = useState('1-3, 4-8, 9-12');
  const [namingPattern, setNamingPattern] = useState('{ten_goc}_phan_{so}');
  const [outputDir, setOutputDir] = useState('D:\\EI_Output\\Split');
  const [previewRows, setPreviewRows] = useState<SplitOutputRow[]>([]);
  const [notice, setNotice] = useState('');

  function handleBuildPreview() {
    const baseName = (sourceFile || 'Ho_so_ban_ve.pdf').replace(/\.pdf$/i, '');
    if (mode === 'every_n') {
      const step = Math.max(1, parseInt(pagesPerFile, 10) || 1);
      setPreviewRows([
        {
          id: 'p1',
          fileName: `${namingPattern.replace('{ten_goc}', baseName).replace('{so}', '01')}.pdf`,
          range: `Trang 1-${step}`,
          pages: step,
        },
        {
          id: 'p2',
          fileName: `${namingPattern.replace('{ten_goc}', baseName).replace('{so}', '02')}.pdf`,
          range: `Trang ${step + 1}-${step * 2}`,
          pages: step,
        },
        {
          id: 'p3',
          fileName: `${namingPattern.replace('{ten_goc}', baseName).replace('{so}', '03')}.pdf`,
          range: `Trang ${step * 2 + 1}-${step * 3}`,
          pages: step,
        },
      ]);
      setNotice('Đã tạo danh sách xem trước cấu trúc tệp đầu ra.');
      return;
    }

    if (mode === 'ranges') {
      const parts = customRanges
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      const rows: SplitOutputRow[] = parts.map((range, i) => {
        const [startStr, endStr] = range.split('-');
        const start = parseInt(startStr, 10);
        const end = parseInt(endStr ?? startStr, 10);
        const count =
          Number.isFinite(start) && Number.isFinite(end) && end >= start
            ? end - start + 1
            : 1;
        return {
          id: `r-${i}`,
          fileName: `${namingPattern
            .replace('{ten_goc}', baseName)
            .replace('{so}', String(i + 1).padStart(2, '0'))}.pdf`,
          range: `Trang ${range}`,
          pages: count,
        };
      });
      setPreviewRows(rows);
      setNotice('Đã tính toán danh sách xem trước theo khoảng trang nhập tay.');
      return;
    }

    setPreviewRows([
      {
        id: 'b1',
        fileName: `${baseName}_01_Tong_quan.pdf`,
        range: 'Mục lục cấp 1',
        pages: 4,
      },
      {
        id: 'b2',
        fileName: `${baseName}_02_So_do_nguyen_ly.pdf`,
        range: 'Mục lục cấp 1',
        pages: 8,
      },
    ]);
    setNotice(
      mode === 'bookmark'
        ? 'Xem trước bố cục tách theo Bookmark (sẽ đọc cấu trúc thật từ mod_pdf_splitting).'
        : 'Xem trước bố cục tách theo bảng Excel (sẽ đọc qua excel_io_engine.py).',
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">02_Modules/mod_pdf_splitting/</span>
            <span aria-hidden="true">·</span>
            <span>03_UI_Frontend/views/pdf_splitting.html</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">
            Tách tệp PDF
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Cấu hình quy tắc chia nhỏ hồ sơ PDF lớn và kiểm tra quy ước đặt tên tệp xuất ra.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleBuildPreview}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/90 dark:hover:bg-white/20 transition-colors whitespace-nowrap"
          >
            Xem trước đầu ra
          </button>
          <button
            type="button"
            onClick={() =>
              setNotice(
                'Giao diện đã sẵn sàng gửi tham số tách tệp tới mod_pdf_splitting khi backend Python được kết nối.',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap"
          >
            <Scissors className="h-3.5 w-3.5" />
            <span>Bắt đầu tách</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 px-4 py-3 text-xs text-slate-800 dark:text-slate-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 lg:col-span-5">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tệp PDF nguồn
            </label>
            <input
              ref={inputRef}
              type="file"
              accept=".pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) setSourceFile(file.name);
              }}
            />
            <div className="flex items-center gap-2">
              <div className="flex-1 truncate rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300">
                {sourceFile || 'Chưa chọn tệp PDF'}
              </div>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-200/90 dark:hover:bg-white/25 whitespace-nowrap shrink-0"
              >
                <FileUp className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
                <span>Chọn tệp</span>
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Chế độ tách
            </span>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {SPLIT_MODES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === item.id
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {mode === 'every_n' && (
            <div className="space-y-1.5">
              <label
                htmlFor="pages-per-file"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Số trang mỗi tệp đầu ra
              </label>
              <input
                id="pages-per-file"
                type="number"
                min={1}
                value={pagesPerFile}
                onChange={(e) => setPagesPerFile(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>
          )}

          {mode === 'ranges' && (
            <div className="space-y-1.5">
              <label
                htmlFor="custom-ranges"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Khoảng trang (ngăn cách bằng dấu phẩy)
              </label>
              <input
                id="custom-ranges"
                type="text"
                value={customRanges}
                onChange={(e) => setCustomRanges(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>
          )}

          {mode === 'bookmark' && (
            <p className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Hệ thống sẽ tự đọc cấu trúc mục lục (outline/bookmark) cấp 1 bên trong tệp PDF nguồn để đặt tên và tách tương ứng.
            </p>
          )}

          {mode === 'excel' && (
            <p className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Đọc danh sách trang bắt đầu, trang kết thúc và mã bản vẽ từ tệp Excel thông qua <span className="font-mono text-slate-900 dark:text-slate-200">excel_io_engine.py</span>.
            </p>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="naming-pattern"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Quy ước đặt tên tệp xuất
            </label>
            <input
              id="naming-pattern"
              type="text"
              value={namingPattern}
              onChange={(e) => setNamingPattern(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Biến hỗ trợ: <span className="font-mono">{'{ten_goc}'}</span> · <span className="font-mono">{'{so}'}</span>
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="split-output-dir"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Thư mục lưu kết quả
            </label>
            <input
              id="split-output-dir"
              type="text"
              value={outputDir}
              onChange={(e) => setOutputDir(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
            />
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 lg:col-span-7 flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                Danh sách tệp dự kiến
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {previewRows.length} tệp sau khi tách
              </p>
            </div>
            {previewRows.length > 0 && (
              <button
                type="button"
                onClick={() => setPreviewRows([])}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Xóa bảng</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-x-auto">
            {previewRows.length > 0 ? (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                    <th className="px-5 py-2.5 font-medium">Tên tệp dự kiến</th>
                    <th className="px-5 py-2.5 font-medium">Phạm vi</th>
                    <th className="px-5 py-2.5 font-medium text-right">Số trang</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                  {previewRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                      <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100">
                        {row.fileName}
                      </td>
                      <td className="px-5 py-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {row.range}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.pages}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-2 px-6 py-12 text-center">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Chưa có bản xem trước tệp đầu ra
                </p>
                <p className="max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Điều chỉnh chế độ tách và bấm &ldquo;Xem trước đầu ra&rdquo; để kiểm tra cách hệ thống đặt tên tệp.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
