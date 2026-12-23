import { useEffect, useState } from 'react';
import { FolderTree, LayoutGrid, ShieldAlert } from 'lucide-react';
import AdminConfigView from './components/AdminConfigView';
import LoginView from './components/LoginView';
import OverviewView from './components/OverviewView';
import ToolsMenu from './components/ToolsMenu';
import TreeDrawer from './components/TreeDrawer';
import UserMenu from './components/UserMenu';
import PdfHighlightView from './components/modules/PdfHighlightView';
import PdfSplittingView from './components/modules/PdfSplittingView';
import ServerDrawingSyncView from './components/modules/ServerDrawingSyncView';
import TemplateSpaceView from './components/modules/TemplateSpaceView';
import {
  changePassword,
  fetchMe,
  logout,
  updateProfile,
  type AuthSessionResponse,
} from './services/authApi';
import {
  DEFAULT_GUEST_PERMISSIONS,
  canAccessView,
  canUseFeature,
  type AuthUser,
  type PermissionMatrix,
} from './types/auth';
import {
  UI_STRINGS,
  type LanguageCode,
  type ThemeMode,
  type UserProfile,
} from './types/preferences';
import type { ViewId } from './types/ui';

const STORAGE_KEYS = {
  theme: 'ei_theme',
  language: 'ei_language',
};

function readInitialTheme(): ThemeMode {
  try {
    return localStorage.getItem(STORAGE_KEYS.theme) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function readInitialLanguage(): LanguageCode {
  try {
    return localStorage.getItem(STORAGE_KEYS.language) === 'en' ? 'en' : 'vi';
  } catch {
    return 'vi';
  }
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [language, setLanguage] = useState<LanguageCode>(readInitialLanguage);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [permissions, setPermissions] = useState<PermissionMatrix>(DEFAULT_GUEST_PERMISSIONS);
  const [activeView, setActiveView] = useState<ViewId>('overview');
  const [runtimeMode, setRuntimeMode] = useState<'intranet' | 'desktop'>('intranet');
  const [treeDrawerOpen, setTreeDrawerOpen] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem(STORAGE_KEYS.language, language);
    } catch {
      // ignore storage errors
    }
  }, [language]);

  function handleAuthenticated(session: AuthSessionResponse) {
    setAuthUser(session.user);
    setPermissions(session.permissions);
    setRuntimeMode(session.runtimeMode);
    setActiveView('overview');
  }

  async function refreshSession() {
    try {
      const data = await fetchMe();
      setAuthUser(data.user);
      setPermissions(data.permissions);
      if (!canAccessView(activeView, data.permissions)) {
        setActiveView('overview');
      }
    } catch {
      setAuthUser(null);
      setPermissions(DEFAULT_GUEST_PERMISSIONS);
    }
  }

  async function handleUpdateProfile(next: UserProfile) {
    const res = await updateProfile({
      fullName: next.fullName,
      email: next.email,
      department: next.department,
    });
    setAuthUser(res.user);
  }

  async function handleChangePassword(currentPassword: string, newPassword: string) {
    const res = await changePassword({ currentPassword, newPassword });
    setAuthUser(res.user);
  }

  async function handleLogout() {
    try {
      await logout();
    } finally {
      setAuthUser(null);
      setPermissions(DEFAULT_GUEST_PERMISSIONS);
      setActiveView('overview');
    }
  }

  function handleNavigate(view: ViewId) {
    if (canAccessView(view, permissions)) {
      setActiveView(view);
    }
  }

  const t = UI_STRINGS[language];

  const viewLabels: Record<ViewId, string> = {
    overview: t.overview,
    pdf_highlight: t.pdfHighlight,
    pdf_splitting: t.pdfSplitting,
    template_space: t.templateSpace,
    server_drawing_sync: t.drawingSync,
    admin_config: t.adminConfig,
  };

  if (!authUser) {
    return (
      <LoginView
        language={language}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const allowed = canAccessView(activeView, permissions);
  const roleLabel = language === 'en' ? authUser.roleLabelEn : authUser.roleLabelVi;
  const profile: UserProfile = {
    username: authUser.username,
    fullName: authUser.fullName,
    email: authUser.email,
    department: authUser.department,
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex transition-colors duration-150">
      <aside
        aria-label="Left navigation ribbon"
        className="group peer fixed inset-y-0 left-0 z-30 flex w-16 flex-col overflow-hidden border-r border-slate-800 bg-slate-900 text-slate-200 transition-[width,box-shadow] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:w-64 hover:shadow-2xl focus-within:w-64 focus-within:shadow-2xl dark:border-slate-800 dark:bg-slate-950"
      >
        <button
          type="button"
          onClick={() => setActiveView('overview')}
          title={t.appName}
          className="flex h-16 shrink-0 items-center justify-center border-b border-slate-800 px-0 text-left transition-colors hover:bg-white/20 group-hover:justify-start group-hover:px-5 group-focus-within:justify-start group-focus-within:px-5 cursor-pointer"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-xs font-bold tracking-tight text-white group-hover:hidden group-focus-within:hidden">
            EI
          </span>
          <span className="hidden truncate text-lg font-bold tracking-tight text-white group-hover:block group-focus-within:block">
            {t.appName}
          </span>
        </button>

        <nav className="flex flex-1 flex-col gap-1.5 px-2.5 py-4 group-hover:px-3 group-focus-within:px-3">
          <button
            type="button"
            onClick={() => setActiveView('overview')}
            title={t.overview}
            aria-current={activeView === 'overview' ? 'page' : undefined}
            className={`flex h-10 w-full items-center justify-center gap-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap group-hover:justify-start group-hover:px-3 group-focus-within:justify-start group-focus-within:px-3 cursor-pointer ${
              activeView === 'overview'
                ? 'bg-blue-600 text-white'
                : 'text-slate-300 hover:bg-white/20 hover:text-white'
            }`}
          >
            <LayoutGrid className="h-[18px] w-[18px] shrink-0" />
            <span className="hidden truncate group-hover:inline group-focus-within:inline">
              {t.overview}
            </span>
          </button>

          <div className="my-2 border-t border-slate-800" />

          <button
            type="button"
            onClick={() => setTreeDrawerOpen(true)}
            title={t.projectTree}
            className="flex h-10 w-full items-center justify-center gap-3 rounded-lg text-xs font-semibold text-slate-300 transition-colors hover:bg-white/20 hover:text-white whitespace-nowrap group-hover:justify-start group-hover:px-3 group-focus-within:justify-start group-focus-within:px-3 cursor-pointer"
          >
            <FolderTree className="h-[18px] w-[18px] shrink-0" />
            <span className="hidden truncate group-hover:inline group-focus-within:inline">
              {t.projectTree}
            </span>
          </button>
        </nav>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col pl-16 transition-[padding-left] duration-[250ms] ease-[cubic-bezier(0.22,1,0.36,1)] peer-hover:pl-64 peer-focus-within:pl-64">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex h-16 w-full items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setActiveView('overview')}
                className="text-base sm:text-lg font-bold tracking-tight text-slate-950 hover:text-blue-700 dark:text-white dark:hover:text-blue-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {viewLabels[activeView]}
              </button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <nav aria-label="Top ribbon" className="flex items-center gap-1">
                <ToolsMenu
                  activeView={activeView}
                  language={language}
                  permissions={permissions}
                  onNavigate={handleNavigate}
                />
              </nav>
              <UserMenu
                profile={profile}
                roleLabel={roleLabel}
                canAccessAdmin={canAccessView('admin_config', permissions)}
                theme={theme}
                language={language}
                onChangeTheme={setTheme}
                onChangeLanguage={setLanguage}
                onUpdateProfile={handleUpdateProfile}
                onChangePassword={handleChangePassword}
                onOpenSettings={() => handleNavigate('admin_config')}
                onLogout={handleLogout}
              />
            </div>
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-4 py-8 sm:px-6 lg:px-8">
          <div key={activeView} className="ei-view-enter">
            {!allowed ? (
              <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center space-y-3">
                <ShieldAlert className="mx-auto h-8 w-8 text-amber-600 dark:text-amber-400" />
                <h2 className="text-base font-semibold text-slate-950 dark:text-slate-100">
                  {language === 'en'
                    ? 'Access restricted'
                    : 'Không đủ quyền truy cập'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {language === 'en'
                    ? 'Your current role does not have permission to open this section.'
                    : 'Vai trò hiện tại của tài khoản chưa được cấp quyền mở mục này.'}
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('overview')}
                  className="rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 cursor-pointer"
                >
                  {language === 'en' ? 'Back to overview' : 'Về trang Tổng quan'}
                </button>
              </div>
            ) : (
              <>
                {activeView === 'overview' && (
                  <OverviewView
                    runtimeMode={runtimeMode}
                    language={language}
                    permissions={permissions}
                    onNavigate={handleNavigate}
                    onOpenTree={() => setTreeDrawerOpen(true)}
                  />
                )}
                {activeView === 'pdf_highlight' && <PdfHighlightView />}
                {activeView === 'pdf_splitting' && <PdfSplittingView />}
                {activeView === 'template_space' && <TemplateSpaceView />}
                {activeView === 'server_drawing_sync' && (
                  <ServerDrawingSyncView
                    language={language}
                    canViewTracking={canUseFeature(permissions, 'server_drawing_sync', 'view_tracking')}
                    canReviewRows={canUseFeature(permissions, 'server_drawing_sync', 'review_rows')}
                    canImportData={canUseFeature(permissions, 'server_drawing_sync', 'import_data')}
                    canExportData={canUseFeature(permissions, 'server_drawing_sync', 'export_data')}
                    canManageRules={canUseFeature(permissions, 'server_drawing_sync', 'manage_rules')}
                    canManageDisciplines={canUseFeature(permissions, 'server_drawing_sync', 'manage_disciplines')}
                    canDownloadLauncher={canUseFeature(permissions, 'server_drawing_sync', 'download_launcher')}
                  />
                )}
                {activeView === 'admin_config' && (
                  <AdminConfigView
                    currentUsername={authUser.username}
                    runtimeMode={runtimeMode}
                    theme={theme}
                    language={language}
                    onChangeRuntimeMode={setRuntimeMode}
                    onChangeTheme={setTheme}
                    onChangeLanguage={setLanguage}
                    onPermissionsChanged={refreshSession}
                  />
                )}
              </>
            )}
          </div>
        </main>
      </div>

      <TreeDrawer
        open={treeDrawerOpen}
        onClose={() => setTreeDrawerOpen(false)}
      />
    </div>
  );
}
