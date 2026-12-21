import { useState, type FormEvent } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, Monitor, Server, User } from 'lucide-react';

import type { LanguageCode } from '../types/preferences';

interface LoginViewProps {
  language?: LanguageCode;
  onLogin: (username: string, runtimeMode: 'intranet' | 'desktop') => void;
}

export default function LoginView({ language = 'vi', onLogin }: LoginViewProps) {
  const isEn = language === 'en';
  const [username, setUsername] = useState('ky.su.ei');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [runtimeMode, setRuntimeMode] = useState<'intranet' | 'desktop'>('intranet');
  const [error, setError] = useState('');

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!username.trim()) {
      setError(
        isEn
          ? 'Please enter your username to continue.'
          : 'Vui lòng nhập tên tài khoản để tiếp tục.',
      );
      return;
    }
    setError('');
    onLogin(username.trim(), runtimeMode);
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 grid grid-cols-1 lg:grid-cols-12">
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-slate-900 p-12 text-slate-100">
        <div>
          <div className="text-lg font-semibold tracking-tight text-white">
            EI Automation Suite
          </div>
          <p className="mt-2 text-sm text-slate-400">
            Hệ thống tự động hóa tài liệu và bản vẽ kỹ thuật nội bộ
          </p>
        </div>

        <div className="space-y-8">
          <h1 className="max-w-md text-3xl font-semibold leading-tight tracking-tight text-white [text-wrap:balance]">
            Một giao diện thống nhất cho cả Intranet và Desktop
          </h1>

          <div className="divide-y divide-slate-800 border-y border-slate-800">
            <div className="py-4 flex items-start gap-3">
              <Server className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div>
                <div className="text-sm font-medium text-white">
                  Chế độ Web / Intranet
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Khởi chạy qua <span className="font-mono text-slate-300">run_web_server.py</span> (FastAPI / Flask) để truy cập trên trình duyệt nội bộ.
                </p>
              </div>
            </div>
            <div className="py-4 flex items-start gap-3">
              <Monitor className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div>
                <div className="text-sm font-medium text-white">
                  Chế độ Desktop App
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  Khởi chạy qua <span className="font-mono text-slate-300">run_desktop_app.py</span> (PyWebView) và đóng gói bằng <span className="font-mono text-slate-300">build_exe.spec</span>.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="font-mono">03_UI_Frontend/login.html</span>
          <span aria-hidden="true">·</span>
          <span>Bản xem trước giao diện</span>
        </div>
      </div>

      <div className="flex flex-col justify-center px-6 py-12 sm:px-12 lg:col-span-7">
        <div className="mx-auto w-full max-w-md space-y-8">
          <div className="lg:hidden">
            <div className="text-lg font-semibold tracking-tight text-slate-950 dark:text-slate-100">
              EI Automation Suite
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {isEn
                ? 'Sign in to access the workspace'
                : 'Đăng nhập để truy cập không gian làm việc'}
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">
              {isEn ? 'Sign in' : 'Đăng nhập hệ thống'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {isEn ? (
                <>
                  Use your internal account managed in{' '}
                  <span className="font-mono text-[13px] text-slate-900 dark:text-slate-200">
                    01_Core_System
                  </span>
                  . Preview mode lets you enter without a real password.
                </>
              ) : (
                <>
                  Sử dụng tài khoản nội bộ được cấp trong{' '}
                  <span className="font-mono text-[13px] text-slate-900 dark:text-slate-200">
                    01_Core_System
                  </span>
                  . Chế độ duyệt giao diện cho phép vào trực tiếp không cần mật khẩu thật.
                </>
              )}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {isEn
                  ? 'Preview launch environment'
                  : 'Môi trường khởi chạy xem trước'}
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => setRuntimeMode('intranet')}
                  className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    runtimeMode === 'intranet'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Server className="h-3.5 w-3.5" />
                  <span>Web / Intranet</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRuntimeMode('desktop')}
                  className={`flex items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    runtimeMode === 'desktop'
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  <span>Desktop App</span>
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-username"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isEn ? 'Username' : 'Tài khoản'}
              </label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="vd: nguyen.van.a"
                  className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="login-password"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                {isEn ? 'Password' : 'Mật khẩu'}
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Leave blank to preview UI'
                      : 'Để trống nếu chỉ duyệt giao diện'
                  }
                  className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 focus-visible:outline-none"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                />
                <span className="text-xs">
                  {isEn ? 'Keep session active' : 'Ghi nhớ phiên làm việc'}
                </span>
              </label>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {isEn ? 'Internal DB auth' : 'Xác thực qua database nội bộ'}
              </span>
            </div>

            {error && (
              <p className="text-xs font-medium text-red-700 dark:text-red-400" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2"
            >
              <span>
                {isEn ? 'Enter workspace' : 'Vào không gian làm việc'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {isEn
                ? 'Permissions in 00_Docs_&_Config/'
                : 'Phân quyền lưu tại 00_Docs_&_Config/'}
            </span>
            <span>
              {isEn ? 'Offline intranet ready' : 'Không cần Internet khi chạy nội bộ'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
