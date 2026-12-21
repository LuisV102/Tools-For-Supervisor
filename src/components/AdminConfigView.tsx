import { useState } from 'react';
import { Globe, Moon, Sun } from 'lucide-react';
import type { LanguageCode, ThemeMode } from '../types/preferences';
import { MODULE_LIST, type AdminTab } from '../types/ui';

interface RolePermissionRow {
  role: string;
  description: string;
  permissions: Record<string, boolean>;
}

const INITIAL_ROLES: RolePermissionRow[] = [
  {
    role: 'Quản trị hệ thống',
    description: 'Toàn quyền sử dụng 4 module, chỉnh cấu hình và xem audit log.',
    permissions: {
      pdf_highlight: true,
      pdf_splitting: true,
      template_space: true,
      server_drawing_sync: true,
    },
  },
  {
    role: 'Kỹ sư EI',
    description: 'Thực thi đầy đủ các tác vụ xử lý PDF, mẫu biểu và đồng bộ bản vẽ.',
    permissions: {
      pdf_highlight: true,
      pdf_splitting: true,
      template_space: true,
      server_drawing_sync: true,
    },
  },
  {
    role: 'Người xem / Kiểm tra',
    description: 'Chỉ truy cập không gian mẫu và xem kết quả xuất ra.',
    permissions: {
      pdf_highlight: false,
      pdf_splitting: false,
      template_space: true,
      server_drawing_sync: false,
    },
  },
];

interface AdminConfigViewProps {
  runtimeMode: 'intranet' | 'desktop';
  theme: ThemeMode;
  language: LanguageCode;
  onChangeRuntimeMode: (mode: 'intranet' | 'desktop') => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeLanguage: (lang: LanguageCode) => void;
}

export default function AdminConfigView({
  runtimeMode,
  theme,
  language,
  onChangeRuntimeMode,
  onChangeTheme,
  onChangeLanguage,
}: AdminConfigViewProps) {
  const isEn = language === 'en';
  const [tab, setTab] = useState<AdminTab>('rbac');
  const [roles, setRoles] = useState<RolePermissionRow[]>(INITIAL_ROLES);
  const [intranetPort, setIntranetPort] = useState('8080');
  const [bindHost, setBindHost] = useState('0.0.0.0');
  const [auditSearch, setAuditSearch] = useState('');
  const [notice, setNotice] = useState('');

  function togglePermission(roleName: string, moduleId: string) {
    setRoles((prev) =>
      prev.map((row) =>
        row.role === roleName
          ? {
              ...row,
              permissions: {
                ...row.permissions,
                [moduleId]: !row.permissions[moduleId],
              },
            }
          : row,
      ),
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">00_Docs_&amp;_Config/</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">01_Core_System/</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">
            {isEn ? 'Settings & Access Control' : 'Cấu hình & Phân quyền'}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {isEn
              ? 'Manage module permissions, audit logs, appearance, language, and launcher settings.'
              : 'Quản lý quyền truy cập theo module, tra cứu nhật ký audit, giao diện hiển thị, ngôn ngữ và chế độ chạy.'}
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 shrink-0">
          {(
            [
              { id: 'rbac', label: isEn ? 'Access' : 'Phân quyền' },
              { id: 'audit', label: isEn ? 'Audit Log' : 'Nhật ký Audit' },
              { id: 'environment', label: isEn ? 'Preferences' : 'Cài đặt chung' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setNotice('');
              }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 px-4 py-3 text-xs text-slate-800 dark:text-slate-200">
          {notice}
        </div>
      )}

      {tab === 'rbac' && (
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 gap-4">
            <div>
              <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                {isEn
                  ? 'Role permission matrix'
                  : 'Ma trận phân quyền theo vai trò'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'UI preview — will sync with database in 00_Docs_&_Config/.'
                  : 'Bản xem trước giao diện — sẽ đồng bộ với database phân quyền trong 00_Docs_&_Config/.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                setNotice(
                  isEn
                    ? 'Permissions saved temporarily in preview.'
                    : 'Đã lưu tạm cấu hình quyền trên giao diện xem trước.',
                )
              }
              className="rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors whitespace-nowrap"
            >
              {isEn ? 'Save changes' : 'Lưu thay đổi'}
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-3 font-medium">
                    {isEn ? 'Role' : 'Vai trò'}
                  </th>
                  {MODULE_LIST.map((mod) => (
                    <th
                      key={mod.id}
                      className="px-4 py-3 font-medium text-center whitespace-nowrap"
                    >
                      {mod.shortTitle}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[13px]">
                {roles.map((row) => (
                  <tr
                    key={row.role}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {row.role}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {row.description}
                      </div>
                    </td>
                    {MODULE_LIST.map((mod) => (
                      <td key={mod.id} className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={Boolean(row.permissions[mod.id])}
                          onChange={() => togglePermission(row.role, mod.id)}
                          aria-label={`${row.role} - ${mod.title}`}
                          className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 cursor-pointer"
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn
                ? 'Activity Audit Log'
                : 'Bảng nhật ký thao tác (Audit Log)'}
            </h2>
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder={
                isEn
                  ? 'Filter by user or module...'
                  : 'Lọc theo người dùng hoặc module...'
              }
              className="w-full sm:w-64 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-700 focus:bg-white dark:focus:bg-slate-900 focus:outline-none"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs text-slate-500 dark:text-slate-400">
                  <th className="px-5 py-2.5 font-medium">
                    {isEn ? 'Time' : 'Thời gian'}
                  </th>
                  <th className="px-5 py-2.5 font-medium">
                    {isEn ? 'Account' : 'Tài khoản'}
                  </th>
                  <th className="px-5 py-2.5 font-medium">Module</th>
                  <th className="px-5 py-2.5 font-medium">
                    {isEn ? 'Action' : 'Thao tác'}
                  </th>
                  <th className="px-5 py-2.5 font-medium text-right">
                    {isEn ? 'Result' : 'Kết quả'}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    {isEn
                      ? 'No real audit records yet. Data will load once connected to 00_Docs_&_Config/.'
                      : 'Chưa có bản ghi audit thực tế. Bảng này sẽ hiển thị dữ liệu trực tiếp khi kết nối audit log trong 00_Docs_&_Config/.'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'environment' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn ? 'Appearance & Language' : 'Giao diện & Ngôn ngữ hiển thị'}
            </h2>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                {theme === 'dark' ? (
                  <Moon className="h-3.5 w-3.5" />
                ) : (
                  <Sun className="h-3.5 w-3.5" />
                )}
                <span>{isEn ? 'Theme' : 'Chế độ giao diện'}</span>
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => onChangeTheme('light')}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                    theme === 'light'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Light mode' : 'Giao diện Sáng (Light)'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeTheme('dark')}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                    theme === 'dark'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {isEn ? 'Dark mode' : 'Giao diện Tối (Dark)'}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <Globe className="h-3.5 w-3.5" />
                <span>{isEn ? 'Display language' : 'Ngôn ngữ hiển thị'}</span>
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => onChangeLanguage('vi')}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                    language === 'vi'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  Tiếng Việt
                </button>
                <button
                  type="button"
                  onClick={() => onChangeLanguage('en')}
                  className={`rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                    language === 'en'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  English
                </button>
              </div>
            </div>

            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {isEn
                ? 'You can also switch theme and language anytime from the circular user avatar menu in the top right corner.'
                : 'Bạn cũng có thể đổi nhanh giao diện và ngôn ngữ bất cứ lúc nào ngay trong biểu tượng user hình tròn ở góc trên bên phải.'}
            </p>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
              {isEn
                ? 'Default launcher mode'
                : 'Chế độ vỏ chạy & cổng nội bộ'}
            </h2>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 p-1">
              <button
                type="button"
                onClick={() => onChangeRuntimeMode('intranet')}
                className={`rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                  runtimeMode === 'intranet'
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Hướng 1: Intranet
              </button>
              <button
                type="button"
                onClick={() => onChangeRuntimeMode('desktop')}
                className={`rounded-md px-3 py-2 text-xs font-medium transition-colors ${
                  runtimeMode === 'desktop'
                    ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                    : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                Hướng 2: Desktop
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Bind host
                </label>
                <input
                  type="text"
                  value={bindHost}
                  onChange={(e) => setBindHost(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isEn ? 'Port' : 'Cổng nội bộ'}
                </label>
                <input
                  type="text"
                  value={intranetPort}
                  onChange={(e) => setIntranetPort(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 font-mono text-xs tabular-nums text-slate-900 dark:text-slate-100 focus:border-blue-700 focus:outline-none"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                setNotice(
                  isEn
                    ? `Preview config noted: ${bindHost}:${intranetPort} for 04_Launchers/run_web_server.py.`
                    : `Đã ghi nhận cấu hình dự kiến ${bindHost}:${intranetPort} cho 04_Launchers/run_web_server.py.`,
                )
              }
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              {isEn ? 'Apply preview config' : 'Áp dụng cấu hình xem trước'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
