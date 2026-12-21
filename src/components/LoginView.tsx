import { useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Monitor,
  Server,
  User,
  UserPlus,
} from 'lucide-react';
import { login, registerAccount, type AuthSessionResponse } from '../services/authApi';
import type { LanguageCode } from '../types/preferences';

interface LoginViewProps {
  language?: LanguageCode;
  onAuthenticated: (session: AuthSessionResponse) => void;
}

type AuthTab = 'login' | 'register';

export default function LoginView({
  language = 'vi',
  onAuthenticated,
}: LoginViewProps) {
  const isEn = language === 'en';
  const [authTab, setAuthTab] = useState<AuthTab>('login');
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [runtimeMode, setRuntimeMode] = useState<'intranet' | 'desktop'>('intranet');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername) {
      setError(
        isEn
          ? 'Please enter your username to continue.'
          : 'Vui lòng nhập tên tài khoản để tiếp tục.',
      );
      return;
    }

    if (authTab === 'register') {
      if (!/^[a-zA-Z0-9._@-]{3,64}$/.test(cleanUsername)) {
        setError(
          isEn
            ? 'Username must be 3–64 characters with no spaces or accents (letters, numbers, . _ - @).'
            : 'Tên tài khoản cần 3–64 ký tự không dấu, không chứa khoảng trắng (cho phép chữ, số, . _ - @).',
        );
        return;
      }
      if (password.length < 6) {
        setError(
          isEn
            ? 'Password must be at least 6 characters.'
            : 'Mật khẩu đăng ký mới cần tối thiểu 6 ký tự.',
        );
        return;
      }
      if (password !== confirmPassword) {
        setError(
          isEn
            ? 'Confirmation password does not match.'
            : 'Mật khẩu xác nhận không khớp.',
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const session =
        authTab === 'login'
          ? await login(cleanUsername, password, runtimeMode)
          : await registerAccount({
              username: cleanUsername,
              password,
              fullName,
              email,
              department,
              runtimeMode,
            });
      onAuthenticated(session);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Authentication failed.'
            : 'Xác thực không thành công.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  function fillTestAccount(testUser: 'admin' | 'guest') {
    setAuthTab('login');
    setError('');
    setUsername(testUser);
    setPassword(testUser === 'admin' ? 'admin' : '');
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 grid grid-cols-1 lg:grid-cols-12">
      <div className="hidden lg:flex lg:col-span-5 flex-col justify-between bg-slate-900 p-12 text-slate-100">
        <div>
          <div className="text-xl font-bold tracking-tight text-white">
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
          <span className="font-mono">01_Core_System</span>
          <span aria-hidden="true">·</span>
          <span>Xác thực &amp; phân quyền theo vai trò</span>
        </div>
      </div>

      <div className="flex flex-col justify-center px-6 py-10 sm:px-12 lg:col-span-7">
        <div className="mx-auto w-full max-w-md space-y-6">
          <div className="lg:hidden">
            <div className="text-xl font-bold tracking-tight text-slate-950 dark:text-slate-100">
              EI Automation Suite
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-100">
              {authTab === 'login'
                ? isEn
                  ? 'Sign in'
                  : 'Đăng nhập hệ thống'
                : isEn
                  ? 'Create account'
                  : 'Đăng ký tài khoản'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {authTab === 'login'
                ? isEn
                  ? 'Sign in with a traditional account. Permissions are verified by the server.'
                  : 'Ưu tiên đăng nhập truyền thống bằng tài khoản/mật khẩu; quyền truy cập được kiểm tra ở server.'
                : isEn
                  ? 'New accounts start with Guest permissions until an admin upgrades them.'
                  : 'Tài khoản đăng ký mới nhận quyền Khách mặc định cho tới khi Quản trị viên cấp thêm quyền.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1">
            <button
              type="button"
              onClick={() => {
                setAuthTab('login');
                setError('');
              }}
              className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                authTab === 'login'
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {isEn ? 'Sign in' : 'Đăng nhập'}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('register');
                setUsername('');
                setPassword('');
                setConfirmPassword('');
                setError('');
              }}
              className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                authTab === 'register'
                  ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              {isEn ? 'Register' : 'Đăng ký'}
            </button>
          </div>

          {authTab === 'login' && (
            <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {isEn ? 'Test accounts' : 'Tài khoản kiểm thử có sẵn'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => fillTestAccount('admin')}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-left hover:border-blue-700 dark:hover:border-blue-500 transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {isEn ? 'Admin' : 'Quản trị viên'}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    admin / admin
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => fillTestAccount('guest')}
                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-2 text-left hover:border-blue-700 dark:hover:border-blue-500 transition-colors cursor-pointer"
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    {isEn ? 'Guest 1' : 'Khách 1'}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    guest / ({isEn ? 'empty' : 'trống'})
                  </div>
                </button>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {isEn ? 'Launch environment' : 'Môi trường khởi chạy'}
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1">
                <button
                  type="button"
                  onClick={() => setRuntimeMode('intranet')}
                  className={`flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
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
                  className={`flex items-center justify-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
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
                  placeholder={authTab === 'register' ? 'vd: nguyen.van.a hoặc user@company.local' : 'vd: admin hoặc guest'}
                  className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-10 pr-3 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              {authTab === 'register' && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? '3–64 characters, no spaces or accents (letters, numbers, . _ - @).'
                    : '3–64 ký tự không dấu, không khoảng trắng (chữ, số, . _ - @).'}
                </p>
              )}
            </div>

            {authTab === 'register' && (
              <>
                <div className="space-y-1.5">
                  <label
                    htmlFor="reg-fullname"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    {isEn ? 'Full name' : 'Họ và tên'}
                  </label>
                  <input
                    id="reg-fullname"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="vd: Nguyễn Văn A"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-email"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      Email
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="user@company.local"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reg-dept"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      {isEn ? 'Department' : 'Bộ phận'}
                    </label>
                    <input
                      id="reg-dept"
                      type="text"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      placeholder="EI"
                      className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </>
            )}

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
                  autoComplete={authTab === 'login' ? 'current-password' : 'new-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    authTab === 'login'
                      ? isEn
                        ? 'Leave blank for guest'
                        : 'Nhập mật khẩu (guest để trống)'
                      : isEn
                        ? 'At least 6 characters'
                        : 'Tối thiểu 6 ký tự'
                  }
                  className="w-full rounded-md border border-slate-300 bg-white py-2.5 pl-10 pr-10 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 focus-visible:outline-none cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {authTab === 'register' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="reg-confirm-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  {isEn ? 'Confirm password' : 'Xác nhận mật khẩu'}
                </label>
                <input
                  id="reg-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={isEn ? 'Re-enter password' : 'Nhập lại mật khẩu'}
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-950 placeholder:text-slate-400 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 dark:bg-blue-600 dark:hover:bg-blue-500 transition-colors cursor-pointer"
            >
              {authTab === 'register' && <UserPlus className="h-4 w-4" />}
              <span>
                {submitting
                  ? isEn
                    ? 'Verifying...'
                    : 'Đang xác thực...'
                  : authTab === 'login'
                    ? isEn
                      ? 'Sign in'
                      : 'Đăng nhập'
                    : isEn
                      ? 'Register & enter'
                      : 'Đăng ký & vào hệ thống'}
              </span>
              {authTab === 'login' && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <div className="space-y-3">
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
              <span>{isEn ? 'or' : 'hoặc'}</span>
              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
            </div>

            <button
              type="button"
              disabled
              className="flex w-full items-center justify-center gap-2 rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-500 dark:text-slate-400 cursor-not-allowed"
            >
              <span>
                {isEn
                  ? 'Continue with Google (Coming soon)'
                  : 'Đăng nhập với Google (Để trống · tích hợp sau)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
