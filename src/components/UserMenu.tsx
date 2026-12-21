import { useEffect, useRef, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  Globe,
  KeyRound,
  LogOut,
  Moon,
  Settings,
  Sun,
  UserCog,
  X,
} from 'lucide-react';
import {
  UI_STRINGS,
  getUserInitials,
  type LanguageCode,
  type ThemeMode,
  type UserProfile,
} from '../types/preferences';

interface UserMenuProps {
  profile: UserProfile;
  roleLabel: string;
  canAccessAdmin: boolean;
  theme: ThemeMode;
  language: LanguageCode;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeLanguage: (lang: LanguageCode) => void;
  onUpdateProfile: (profile: UserProfile) => Promise<void>;
  onChangePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  onOpenSettings: () => void;
  onLogout: () => void;
}

type ModalMode = null | 'profile' | 'password';

export default function UserMenu({
  profile,
  roleLabel,
  canAccessAdmin,
  theme,
  language,
  onChangeTheme,
  onChangeLanguage,
  onUpdateProfile,
  onChangePassword,
  onOpenSettings,
  onLogout,
}: UserMenuProps) {
  const t = UI_STRINGS[language];
  const [open, setOpen] = useState(false);
  const [modalMode, setModalMode] = useState<ModalMode>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [fullName, setFullName] = useState(profile.fullName);
  const [email, setEmail] = useState(profile.email);
  const [department, setDepartment] = useState(profile.department);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setFullName(profile.fullName);
    setEmail(profile.email);
    setDepartment(profile.department);
  }, [profile]);

  useEffect(() => {
    if (!open && !modalMode) return;
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        setModalMode(null);
      }
    }
    function handleClickOutside(e: MouseEvent) {
      if (open && menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open, modalMode]);

  function openModal(mode: ModalMode) {
    setOpen(false);
    setFeedback(null);
    if (mode === 'password') {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    }
    setModalMode(mode);
  }

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    try {
      await onUpdateProfile({
        ...profile,
        fullName: fullName.trim() || profile.username,
        email: email.trim(),
        department: department.trim(),
      });
      setFeedback({
        type: 'ok',
        text: language === 'en' ? 'Profile updated.' : 'Đã cập nhật thông tin tài khoản.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Cập nhật thất bại.',
      });
    }
  }

  async function handleSavePassword(e: FormEvent) {
    e.preventDefault();
    if (!newPassword || !confirmPassword) {
      setFeedback({ type: 'err', text: t.passwordRequired });
      return;
    }
    if (newPassword.length < 6) {
      setFeedback({ type: 'err', text: t.passwordTooShort });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({ type: 'err', text: t.passwordMismatch });
      return;
    }
    try {
      await onChangePassword(currentPassword, newPassword);
      setFeedback({
        type: 'ok',
        text: language === 'en' ? 'Password updated successfully.' : 'Đã đổi mật khẩu thành công.',
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Đổi mật khẩu thất bại.',
      });
    }
  }

  const initials = getUserInitials(profile);

  return (
    <>
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={t.userMenuLabel}
          title={`${profile.fullName} · ${t.settingsTitle}`}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold tracking-tight text-white ring-1 ring-slate-300 hover:bg-blue-700 hover:ring-blue-700 dark:bg-blue-600 dark:ring-slate-700 dark:hover:bg-blue-500 transition-colors cursor-pointer shrink-0"
        >
          {initials}
        </button>

        {open && (
          <div
            role="menu"
            className="ei-view-enter absolute right-0 mt-2 w-72 border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900 z-40"
          >
            <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white dark:bg-blue-600">
                {initials}
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-slate-950 dark:text-slate-100">
                  {profile.fullName}
                </div>
                <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {profile.email || profile.username}
                </div>
                <div className="mt-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400">
                  {roleLabel} · <span className="font-mono">{profile.username}</span>
                </div>
              </div>
            </div>

            <div className="border-b border-slate-200 px-4 py-3 space-y-3 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  {theme === 'dark' ? (
                    <Moon className="h-3.5 w-3.5 text-slate-400" />
                  ) : (
                    <Sun className="h-3.5 w-3.5 text-slate-500" />
                  )}
                  <span>{t.themeLabel}</span>
                </span>
                <div className="flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => onChangeTheme('light')}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      theme === 'light'
                        ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {t.light}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTheme('dark')}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      theme === 'dark'
                        ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                        : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {t.dark}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <Globe className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                  <span>{t.languageLabel}</span>
                </span>
                <div className="flex items-center gap-0.5 rounded-md bg-slate-100 p-0.5 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => onChangeLanguage('vi')}
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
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
                    className={`rounded px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      language === 'en'
                        ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-600 dark:text-white'
                        : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>
            </div>

            <div className="py-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => openModal('profile')}
                className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-200/90 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white transition-colors"
              >
                <UserCog className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <span>{t.editProfile}</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => openModal('password')}
                className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-200/90 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white transition-colors"
              >
                <KeyRound className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                <span>{t.changePassword}</span>
              </button>
              {canAccessAdmin && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    onOpenSettings();
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-200/90 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white transition-colors"
                >
                  <Settings className="h-4 w-4 text-slate-500 dark:text-slate-400" />
                  <span>{t.systemSettings}</span>
                </button>
              )}
            </div>

            <div className="border-t border-slate-200 py-1.5 dark:border-slate-800">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onLogout();
                }}
                className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 transition-colors"
              >
                <LogOut className="h-4 w-4" />
                <span>{t.logout}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {modalMode &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
            role="dialog"
            aria-modal="true"
          >
          <div className="ei-view-enter w-full max-w-md border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-950 dark:text-slate-100">
                  {modalMode === 'profile' ? t.editProfile : t.changePassword}
                </h2>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {t.previewNote}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                aria-label={t.closeMenu}
                className="rounded p-1 text-slate-500 hover:bg-slate-300/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/20 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalMode === 'profile' ? (
              <form onSubmit={handleSaveProfile} className="p-5 space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.fullNameLabel}
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.emailLabel}
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.departmentLabel}
                  </label>
                  <input
                    type="text"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                {feedback && (
                  <p
                    className={`text-xs font-medium ${
                      feedback.type === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {feedback.text}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setModalMode(null)}
                    className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200/90 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-white/25"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    className="rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    {t.save}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSavePassword} className="p-5 space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.currentPasswordLabel}
                  </label>
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.newPasswordLabel}
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t.confirmPasswordLabel}
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                {feedback && (
                  <p
                    className={`text-xs font-medium ${
                      feedback.type === 'ok'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {feedback.text}
                  </p>
                )}

                <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setModalMode(null)}
                    className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-200/90 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-white/25"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    className="rounded-md bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                  >
                    {t.save}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
