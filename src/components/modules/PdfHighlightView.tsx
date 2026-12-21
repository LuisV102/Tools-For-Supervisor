import { useRef, useState } from 'react';
import { Download, FileSpreadsheet, FileUp, Highlighter, Trash2 } from 'lucide-react';

interface HighlightJobRow {
  id: string;
  fileName: string;
  sizeKb: number;
  keywordCount: number;
  status: string;
}

const COLOR_OPTIONS = [
  { id: 'yellow', label: 'Vàng chuẩn', swatch: 'bg-yellow-300 border-yellow-500' },
  { id: 'green', label: 'Xanh lá', swatch: 'bg-emerald-300 border-emerald-500' },
  { id: 'cyan', label: 'Xanh lam', swatch: 'bg-sky-300 border-sky-500' },
  { id: 'pink', label: 'Hồng nhạt', swatch: 'bg-rose-300 border-rose-500' },
];

export default function PdfHighlightView() {
  const pdfInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  const [pdfFiles, setPdfFiles] = useState<HighlightJobRow[]>([]);
  const [excelName, setExcelName] = useState('');
  const [manualKeywords, setManualKeywords] = useState('');
  const [color, setColor] = useState('yellow');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [exactMatch, setExactMatch] = useState(true);
  const [outputDir, setOutputDir] = useState('D:\\EI_Output\\Highlighted');
  const [notice, setNotice] = useState('');

  function handleAddPdfs(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const kwCount = manualKeywords
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean).length;

    const added: HighlightJobRow[] = Array.from(fileList).map((f, idx) => ({
      id: `${f.name}-${Date.now()}-${idx}`,
      fileName: f.name,
      sizeKb: Math.max(1, Math.round(f.size / 1024)),
      keywordCount: kwCount,
      status: 'Sẵn sàng',
    }));
    setPdfFiles((prev) => [...prev, ...added]);
    setNotice('');
  }

  function handleRemoveRow(id: string) {
    setPdfFiles((prev) => prev.filter((row) => row.id !== id));
  }

  function handleLoadSample() {
    setPdfFiles([
      {
        id: 'sample-1',
        fileName: 'PID_Line_A01_Rev3.pdf',
        sizeKb: 2480,
        keywordCount: 18,
        status: 'Mẫu xem trước',
      },
      {
        id: 'sample-2',
        fileName: 'SingleLine_Panel_MSB02.pdf',
        sizeKb: 1640,
        keywordCount: 12,
        status: 'Mẫu xem trước',
      },
      {
        id: 'sample-3',
        fileName: 'Instrument_Loop_Diagram.pdf',
        sizeKb: 3190,
        keywordCount: 25,
        status: 'Mẫu xem trước',
      },
    ]);
    setExcelName('Danh_sach_tu_khoa_thiet_bi.xlsx');
    setManualKeywords('PT-101, FV-204, TT-305, MSB-02');
    setNotice('Đã nạp dữ liệu mẫu để duyệt bố cục bảng.');
  }

  function handleRun() {
    if (pdfFiles.length === 0) {
      setNotice('Vui lòng chọn ít nhất một tệp PDF trước khi chạy.');
      return;
    }
    setNotice(
      'Giao diện đã sẵn sàng gửi danh sách tệp và tùy chọn tới module mod_pdf_highlight khi backend Python được kết nối.',
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">02_Modules/mod_pdf_highlight/</span>
            <span aria-hidden="true">·</span>
            <span>03_UI_Frontend/views/pdf_highlight.html</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">
            Đánh dấu PDF
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Tải lên các tệp PDF và danh sách từ khóa từ Excel để quét, tô sáng và xuất báo cáo vị trí trang.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/90 dark:hover:bg-white/20 transition-colors whitespace-nowrap"
          >
            Nạp mẫu xem trước
          </button>
          <button
            type="button"
            onClick={handleRun}
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap"
          >
            <Highlighter className="h-3.5 w-3.5" />
            <span>Chạy đánh dấu</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 px-4 py-3 text-xs text-slate-800 dark:text-slate-200">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-5">
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              Nguồn dữ liệu đầu vào
            </h2>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tệp PDF cần xử lý
              </label>
              <input
                ref={pdfInputRef}
                type="file"
                accept=".pdf"
                multiple
                className="hidden"
                onChange={(e) => handleAddPdfs(e.target.files)}
              />
              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 px-4 py-6 text-center hover:border-blue-700 dark:hover:border-blue-500 hover:bg-blue-50/40 dark:hover:bg-blue-950/30 transition-colors"
              >
                <FileUp className="h-5 w-5 text-slate-500 dark:text-slate-400" />
                <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  Chọn một hoặc nhiều tệp PDF
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Hỗ trợ bản vẽ kỹ thuật và tài liệu nhiều trang
                </span>
              </button>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tệp Excel danh sách từ khóa
              </label>
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setExcelName(file.name);
                }}
              />
              <div className="flex items-center gap-2">
                <div className="flex-1 truncate rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300">
                  {excelName || 'Chưa chọn tệp .xlsx'}
                </div>
                <button
                  type="button"
                  onClick={() => excelInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-200/90 dark:hover:bg-white/25 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
                  <span>Chọn Excel</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="manual-kw"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Từ khóa bổ sung (ngăn cách bằng dấu phẩy hoặc xuống dòng)
              </label>
              <textarea
                id="manual-kw"
                rows={3}
                value={manualKeywords}
                onChange={(e) => setManualKeywords(e.target.value)}
                placeholder="VD: PT-101, FV-204, TT-305"
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              Tùy chọn tô sáng &amp; thư mục xuất
            </h2>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Màu đánh dấu
              </span>
              <div className="grid grid-cols-2 gap-2">
                {COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setColor(opt.id)}
                    className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs transition-colors ${
                      color === opt.id
                        ? 'border-blue-700 dark:border-blue-500 bg-blue-50/50 dark:bg-blue-950/40 text-slate-950 dark:text-white font-medium'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 hover:bg-slate-200/90 dark:hover:bg-white/20'
                    }`}
                  >
                    <span
                      className={`h-3.5 w-3.5 shrink-0 rounded-sm border ${opt.swatch}`}
                    />
                    <span className="truncate">{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={caseSensitive}
                  onChange={(e) => setCaseSensitive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Phân biệt chữ hoa / chữ thường</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exactMatch}
                  onChange={(e) => setExactMatch(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700"
                />
                <span>Chỉ khớp chính xác toàn bộ mã</span>
              </label>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="hl-output"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Thư mục lưu kết quả
              </label>
              <input
                id="hl-output"
                type="text"
                value={outputDir}
                onChange={(e) => setOutputDir(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 lg:col-span-7 flex flex-col">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                Hàng đợi tệp PDF
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {pdfFiles.length} tệp trong danh sách
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setNotice('Nút xuất báo cáo Excel sẽ gọi excel_io_engine.py sau khi kết nối backend.')
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200/90 dark:hover:bg-white/25 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Xuất báo cáo Excel</span>
            </button>
          </div>

          <div className="flex-1 overflow-x-auto">
            {pdfFiles.length > 0 ? (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                    <th className="px-5 py-2.5 font-medium">Tên tệp PDF</th>
                    <th className="px-5 py-2.5 font-medium text-right">Dung lượng</th>
                    <th className="px-5 py-2.5 font-medium text-right">Từ khóa</th>
                    <th className="px-5 py-2.5 font-medium">Trạng thái</th>
                    <th className="px-3 py-2.5 font-medium text-right">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                  {pdfFiles.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                      <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100">
                        {row.fileName}
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {row.sizeKb.toLocaleString('vi-VN')} KB
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {row.keywordCount}
                      </td>
                      <td className="px-5 py-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {row.status}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.id)}
                          aria-label={`Xóa ${row.fileName}`}
                          className="rounded p-1 text-slate-400 hover:bg-slate-300/70 dark:hover:bg-white/20 hover:text-red-700 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="flex h-full min-h-[280px] flex-col items-center justify-center gap-3 px-6 py-12 text-center">
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Chưa có tệp PDF nào trong hàng đợi
                </p>
                <p className="max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Chọn tệp PDF ở khung bên trái hoặc bấm &ldquo;Nạp mẫu xem trước&rdquo; để duyệt bố cục bảng xử lý và trạng thái từng dòng.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
