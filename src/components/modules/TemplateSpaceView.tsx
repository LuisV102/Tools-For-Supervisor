import { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';

interface TemplateItem {
  id: string;
  name: string;
  category: 'Báo cáo' | 'Bản vẽ' | 'Bảng kiểm';
  excelSheet: string;
  fields: string[];
}

const INITIAL_TEMPLATES: TemplateItem[] = [
  {
    id: 'tpl-1',
    name: 'Biên bản kiểm tra thiết bị EI',
    category: 'Bảng kiểm',
    excelSheet: 'Checklist_Data',
    fields: ['ma_du_an', 'ten_thiet_bi', 'ngay_kiem_tra', 'nguoi_phu_trach'],
  },
  {
    id: 'tpl-2',
    name: 'Bìa hồ sơ hoàn công bản vẽ',
    category: 'Bản vẽ',
    excelSheet: 'Drawing_Index',
    fields: ['so_hop_dong', 'hang_muc', 'phien_ban', 'ngay_phat_hanh'],
  },
  {
    id: 'tpl-3',
    name: 'Tổng hợp sai lệch đồng bộ',
    category: 'Báo cáo',
    excelSheet: 'Sync_Summary',
    fields: ['duong_dan_nguon', 'tong_so_tep', 'so_tep_thay_doi', 'ky_su_duyet'],
  },
];

const CATEGORIES = ['Tất cả', 'Bảng kiểm', 'Bản vẽ', 'Báo cáo'] as const;

export default function TemplateSpaceView() {
  const [templates, setTemplates] = useState<TemplateItem[]>(INITIAL_TEMPLATES);
  const [selectedId, setSelectedId] = useState<string>(INITIAL_TEMPLATES[0].id);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('Tất cả');
  const [search, setSearch] = useState('');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<TemplateItem['category']>('Bảng kiểm');
  const [newSheet, setNewSheet] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [notice, setNotice] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      const catOk = category === 'Tất cả' || tpl.category === category;
      const searchOk =
        !q ||
        tpl.name.toLowerCase().includes(q) ||
        tpl.excelSheet.toLowerCase().includes(q);
      return catOk && searchOk;
    });
  }, [templates, category, search]);

  const selected = templates.find((t) => t.id === selectedId) ?? filtered[0] ?? null;

  function handleCreate() {
    if (!newName.trim()) return;
    const item: TemplateItem = {
      id: `tpl-${Date.now()}`,
      name: newName.trim(),
      category: newCategory,
      excelSheet: newSheet.trim() || 'Sheet1',
      fields: ['ma_du_an', 'ngay_lap'],
    };
    setTemplates((prev) => [item, ...prev]);
    setSelectedId(item.id);
    setNewName('');
    setNewSheet('');
    setShowCreate(false);
    setNotice('Đã thêm biểu mẫu vào danh sách xem trước trên giao diện.');
  }

  function handleDelete(id: string) {
    setTemplates((prev) => prev.filter((t) => t.id !== id));
    if (selectedId === id) {
      setSelectedId('');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">02_Modules/mod_template_space/</span>
            <span aria-hidden="true">·</span>
            <span>03_UI_Frontend/views/template_space.html</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">
            Không gian mẫu
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Quản lý thư viện mẫu tài liệu và cấu hình ánh xạ cột từ Excel để sinh hồ sơ tự động.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{showCreate ? 'Đóng biểu mẫu' : 'Thêm mẫu mới'}</span>
        </button>
      </div>

      {notice && (
        <div className="border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 px-4 py-3 text-xs text-slate-800 dark:text-slate-200">
          {notice}
        </div>
      )}

      {showCreate && (
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 grid grid-cols-1 gap-4 md:grid-cols-12 md:items-end">
          <div className="space-y-1.5 md:col-span-5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tên biểu mẫu
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="VD: Phiếu yêu cầu vật tư điện"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5 md:col-span-3">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Nhóm mẫu
            </label>
            <select
              value={newCategory}
              onChange={(e) =>
                setNewCategory(e.target.value as TemplateItem['category'])
              }
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
            >
              <option value="Bảng kiểm">Bảng kiểm</option>
              <option value="Bản vẽ">Bản vẽ</option>
              <option value="Báo cáo">Báo cáo</option>
            </select>
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Tên sheet Excel
            </label>
            <input
              type="text"
              value={newSheet}
              onChange={(e) => setNewSheet(e.target.value)}
              placeholder="Sheet1"
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="button"
              onClick={handleCreate}
              className="w-full rounded-md bg-slate-900 dark:bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-blue-500"
            >
              Lưu mẫu
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 lg:col-span-5 flex flex-col">
          <div className="border-b border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên mẫu hoặc sheet Excel..."
                className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 py-2 pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    category === cat
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((tpl) => {
              const active = selected?.id === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setSelectedId(tpl.id)}
                  className={`flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left transition-colors ${
                    active
                      ? 'bg-slate-900 dark:bg-blue-700 text-white'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div
                      className={`text-sm font-medium truncate ${
                        active ? 'text-white' : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {tpl.name}
                    </div>
                    <div
                      className={`flex items-center gap-2 text-xs ${
                        active ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <span>{tpl.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{tpl.excelSheet}</span>
                    </div>
                  </div>
                  <span
                    className={`font-mono text-xs tabular-nums shrink-0 ${
                      active ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {tpl.fields.length} trường
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="px-5 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Không có biểu mẫu nào phù hợp.
              </div>
            )}
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 lg:col-span-7 flex flex-col">
          {selected ? (
            <>
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-6 py-5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span>{selected.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">Sheet: {selected.excelSheet}</span>
                  </div>
                  <h2 className="text-lg font-semibold text-slate-950 dark:text-slate-100">
                    {selected.name}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(selected.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:border-red-300 hover:text-red-700 dark:hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Xóa</span>
                </button>
              </div>

              <div className="p-6 space-y-5">
                <div>
                  <h3 className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Bảng ánh xạ trường dữ liệu từ Excel
                  </h3>
                  <div className="mt-2 overflow-x-auto border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                          <th className="px-4 py-2 font-medium">Biến mẫu</th>
                          <th className="px-4 py-2 font-medium">Nguồn cột Excel</th>
                          <th className="px-4 py-2 font-medium text-right">Bắt buộc</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                        {selected.fields.map((field, idx) => (
                          <tr key={field}>
                            <td className="px-4 py-2.5 font-mono text-slate-900 dark:text-slate-100">
                              {`{{${field}}}`}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-slate-600 dark:text-slate-400">
                              Cột {String.fromCharCode(65 + idx)}
                            </td>
                            <td className="px-4 py-2.5 text-right text-slate-700 dark:text-slate-300">
                              Có
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800 pt-4">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Lưu ý: Đây là dữ liệu bố cục xem trước.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setNotice(
                        `Sẵn sàng kết nối mẫu "${selected.name}" với mod_template_space khi backend hoàn tất.`,
                      )
                    }
                    className="rounded-md bg-slate-900 dark:bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 dark:hover:bg-blue-500 transition-colors"
                  >
                    Sinh tài liệu từ mẫu
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-full min-h-[280px] items-center justify-center p-8 text-sm text-slate-500 dark:text-slate-400">
              Chọn một biểu mẫu ở cột bên trái để xem chi tiết trường dữ liệu.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
