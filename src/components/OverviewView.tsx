import { ArrowUpRight, FolderTree, Layers, Lock, Monitor, Server, ShieldCheck } from 'lucide-react';
import { hasModuleAccess } from '../shared/permissionsRegistry';
import type { PermissionMatrix } from '../types/auth';
import type { LanguageCode } from '../types/preferences';
import { MODULE_LIST, type ViewId } from '../types/ui';

interface OverviewViewProps {
  runtimeMode: 'intranet' | 'desktop';
  language?: LanguageCode;
  permissions: PermissionMatrix;
  onNavigate: (view: ViewId) => void;
  onOpenTree: () => void;
}

export default function OverviewView({
  runtimeMode,
  language = 'vi',
  permissions,
  onNavigate,
  onOpenTree,
}: OverviewViewProps) {
  const isEn = language === 'en';

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-slate-200 dark:border-slate-800 pb-6 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>{isEn ? 'Main Workspace' : 'Không gian làm việc chính'}</span>
            <span aria-hidden="true">·</span>
            <span>
              {runtimeMode === 'intranet'
                ? isEn
                  ? 'Web / Intranet Mode'
                  : 'Chế độ Web / Intranet'
                : isEn
                  ? 'Desktop PyWebView Mode'
                  : 'Chế độ Desktop PyWebView'}
            </span>
          </div>
          <h1 className="max-w-2xl text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100 [text-wrap:balance] sm:text-3xl">
            {isEn
              ? 'EI Automation Modules'
              : 'Danh mục module tự động hóa EI'}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            {isEn
              ? 'Select a business module below to review its input form, result table, and workflow. Actual Python code in 02_Modules/ will connect through the shared bridge.'
              : 'Chọn một module nghiệp vụ bên dưới để duyệt giao diện nhập liệu, bảng kết quả và luồng thao tác. Mã Python thực tế trong 02_Modules/ sẽ được nối vào qua tầng cầu nối chung sau khi bạn chốt thiết kế.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenTree}
          className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-200/90 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
        >
          <FolderTree className="h-3.5 w-3.5 text-slate-600 dark:text-slate-400" />
          <span>{isEn ? 'View project tree' : 'Xem cây thư mục'}</span>
        </button>
      </div>

      <section
        aria-label={isEn ? 'Four business modules' : 'Bốn module nghiệp vụ'}
        className="grid grid-cols-1 gap-px bg-slate-200 dark:bg-slate-800 border border-slate-200 dark:border-slate-800 md:grid-cols-2"
      >
        {MODULE_LIST.map((mod) => {
          const isAllowed = hasModuleAccess(permissions, mod.id);
          return (
            <div
              key={mod.id}
              className={`group/card flex flex-col justify-between bg-white dark:bg-slate-900 p-6 space-y-6 transition-colors duration-150 ${
                isAllowed
                  ? 'hover:bg-slate-300/60 dark:hover:bg-white/20'
                  : 'opacity-70'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono tabular-nums">{mod.code}</span>
                  <span className="font-mono truncate">{mod.folder}/</span>
                </div>

                <div className="space-y-1.5">
                  <h2 className="text-lg font-semibold tracking-tight text-slate-950 dark:text-slate-100">
                    {isEn ? mod.shortTitle : mod.title}
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {mod.description}
                  </p>
                </div>

                <dl className="grid grid-cols-1 gap-2 border-t border-slate-100 dark:border-slate-800 pt-3 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">
                      {isEn ? 'Input' : 'Đầu vào'}
                    </dt>
                    <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                      {mod.inputHint}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500 dark:text-slate-400">
                      {isEn ? 'Output' : 'Đầu ra'}
                    </dt>
                    <dd className="mt-0.5 text-slate-800 dark:text-slate-200">
                      {mod.outputHint}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="font-mono text-[12px] text-slate-500 dark:text-slate-400 truncate">
                  {mod.htmlViewPath}
                </span>
                {isAllowed ? (
                  <button
                    type="button"
                    onClick={() => onNavigate(mod.id)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span>{isEn ? 'Open view' : 'Mở giao diện'}</span>
                    <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-150 group-hover/card:translate-x-0.5 group-hover/card:-translate-y-0.5" />
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                    <Lock className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Restricted' : 'Chưa cấp quyền'}</span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 lg:col-span-7">
          <div className="border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn
                ? 'System layer readiness'
                : 'Trạng thái kết nối các tầng hệ thống'}
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isEn ? 'Awaiting backend code' : 'Chờ ghép mã nguồn'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-2.5 font-medium">
                    {isEn ? 'Folder' : 'Thư mục'}
                  </th>
                  <th className="px-5 py-2.5 font-medium">
                    {isEn ? 'Role' : 'Vai trò'}
                  </th>
                  <th className="px-5 py-2.5 font-medium text-right">
                    {isEn ? 'Status' : 'Trạng thái'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                <tr className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                  <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    00_Docs_&amp;_Config/
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-400">
                    Cấu hình, phân quyền, audit log
                  </td>
                  <td className="px-5 py-3 text-right text-amber-700 dark:text-amber-400 whitespace-nowrap">
                    {isEn ? 'Pending data' : 'Chờ dữ liệu'}
                  </td>
                </tr>
                <tr className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                  <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    01_Core_System/
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-400">
                    Bảo mật, RBAC, excel_io_engine.py
                  </td>
                  <td className="px-5 py-3 text-right text-amber-700 dark:text-amber-400 whitespace-nowrap">
                    {isEn ? 'Pending core' : 'Chờ mã lõi'}
                  </td>
                </tr>
                <tr className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                  <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    02_Modules/
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-400">
                    4 module xử lý nghiệp vụ
                  </td>
                  <td className="px-5 py-3 text-right text-amber-700 dark:text-amber-400 whitespace-nowrap">
                    {isEn ? 'Pending merge' : 'Chờ tích hợp'}
                  </td>
                </tr>
                <tr className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                  <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    03_UI_Frontend/
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-400">
                    Giao diện HTML/CSS/JS dùng chung
                  </td>
                  <td className="px-5 py-3 text-right text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    {isEn ? 'Ready for review' : 'Sẵn sàng duyệt'}
                  </td>
                </tr>
                <tr className="hover:bg-slate-300/60 dark:hover:bg-white/20">
                  <td className="px-5 py-3 font-mono text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    04_Launchers/
                  </td>
                  <td className="px-5 py-3 text-slate-600 dark:text-slate-400">
                    Vỏ chạy Web Intranet &amp; Desktop
                  </td>
                  <td className="px-5 py-3 text-right text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                    {isEn ? 'Scaffold ready' : 'Khung sẵn sàng'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5 lg:col-span-5">
          <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
            {isEn
              ? 'Shared UI architecture'
              : 'Cơ chế dùng chung giao diện'}
          </h2>

          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <Layers className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
              <div className="text-sm">
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {isEn ? 'Unified bridge layer' : 'Lớp cầu nối thống nhất'}
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  <span className="font-mono">assets/app.js</span> tự nhận diện{' '}
                  <span className="font-mono">window.pywebview</span> khi chạy Desktop hoặc gọi REST API nội bộ khi chạy Intranet.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              {runtimeMode === 'intranet' ? (
                <Server className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
              ) : (
                <Monitor className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-400" />
              )}
              <div className="text-sm">
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {runtimeMode === 'intranet'
                    ? 'Hướng 1 đang chọn: FastAPI / Flask Intranet'
                    : 'Hướng 2 đang chọn: PyWebView Desktop App'}
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {runtimeMode === 'intranet'
                    ? 'Mở cổng nội bộ cho nhiều kỹ sư truy cập đồng thời qua trình duyệt.'
                    : 'Mở trực tiếp cửa sổ ứng dụng trên máy trạm và có thể đóng gói .exe.'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
              <div className="text-sm">
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  {isEn
                    ? 'Permissions & Audit log'
                    : 'Phân quyền & Nhật ký Audit'}
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Đã chuẩn bị sẵn màn hình ma trận quyền theo từng module và bảng tra cứu lịch sử thao tác.
                </p>
              </div>
            </div>
          </div>

          {hasModuleAccess(permissions, 'admin_config') && (
            <button
              type="button"
              onClick={() => onNavigate('admin_config')}
              className="w-full rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-800 hover:bg-slate-200/90 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-white/25 transition-colors cursor-pointer"
            >
              {isEn ? 'Open settings & access' : 'Mở cấu hình & phân quyền'}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
