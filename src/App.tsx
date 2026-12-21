import { useEffect, useState } from 'react';
import { FolderTree, LayoutGrid } from 'lucide-react';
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
  UI_STRINGS,
  type LanguageCode,
  type ThemeMode,
  type UserProfile,
} from './types/preferences';
import type { ViewId } from './types/ui';

const STORAGE_KEYS = {
  theme: 'ei_theme',
  language: 'ei_language',
  profile: 'ei_profile',
};

const DEFAULT_PROFILE: UserProfile = {
  username: 'ky.su.ei',
  fullName: 'Kỹ sư EI',
  email: 'ky.su.ei@company.local',
  department: 'Electrical & Instrumentation',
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

function readInitialProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.profile);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw) as Partial<UserProfile>;
    return {
      username: parsed.username || DEFAULT_PROFILE.username,
      fullName: parsed.fullName || DEFAULT_PROFILE.fullName,
      email: parsed.email ?? DEFAULT_PROFILE.email,
      department: parsed.department ?? DEFAULT_PROFILE.department,
    };
  } catch {
    return DEFAULT_PROFILE;
  }
}

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [language, setLanguage] = useState<LanguageCode>(readInitialLanguage);
  const [profile, setProfile] = useState<UserProfile>(readInitialProfile);
  const [showLogin, setShowLogin] = useState<boolean>(false);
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

  function handleUpdateProfile(next: UserProfile) {
    setProfile(next);
    try {
      localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(next));
    } catch {
      // ignore storage errors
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

  if (showLogin) {
    return (
      <LoginView
        language={language}
        onLogin={(username, mode) => {
          handleUpdateProfile({
            ...profile,
            username,
          });
          setRuntimeMode(mode);
          setShowLogin(false);
          setActiveView('overview');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 flex transition-colors duration-150">
      <aside
        aria-label="Left navigation ribbon"
        className="group fixed inset-y-0 left-0 z-30 flex w-16 flex-col overflow-hidden border-r border-slate-800 bg-slate-900 text-slate-200 transition-[width,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:w-64 hover:shadow-2xl focus-within:w-64 focus-within:shadow-2xl dark:border-slate-800 dark:bg-slate-950"
      >
        <button
          type="button"
          onClick={() => setActiveView('overview')}
          title={t.appName}
          className="flex h-16 shrink-0 items-center justify-center border-b border-slate-800 px-0 text-left transition-colors hover:bg-slate-800/70 group-hover:justify-start group-hover:px-5 group-focus-within:justify-start group-focus-within:px-5 cursor-pointer"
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
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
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
            className="flex h-10 w-full items-center justify-center gap-3 rounded-lg text-xs font-semibold text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap group-hover:justify-start group-hover:px-3 group-focus-within:justify-start group-focus-within:px-3 cursor-pointer"
          >
            <FolderTree className="h-[18px] w-[18px] shrink-0" />
            <span className="hidden truncate group-hover:inline group-focus-within:inline">
              {t.projectTree}
            </span>
          </button>
        </nav>
      </aside>

      <div className="flex min-h-screen flex-1 flex-col pl-16">
        <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-900/95">
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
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
              <nav
                aria-label="Top ribbon"
                className="flex items-center gap-1"
              >
                <ToolsMenu
                  activeView={activeView}
                  language={language}
                  onNavigate={setActiveView}
                />
              </nav>
              <UserMenu
                profile={profile}
                theme={theme}
                language={language}
                onChangeTheme={setTheme}
                onChangeLanguage={setLanguage}
                onUpdateProfile={handleUpdateProfile}
                onOpenSettings={() => setActiveView('admin_config')}
                onLogout={() => setShowLogin(true)}
              />
            </div>
          </div>
        </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
        <div key={activeView} className="ei-view-enter">
          {activeView === 'overview' && (
            <OverviewView
              runtimeMode={runtimeMode}
              language={language}
              onNavigate={setActiveView}
              onOpenTree={() => setTreeDrawerOpen(true)}
            />
          )}
          {activeView === 'pdf_highlight' && <PdfHighlightView />}
          {activeView === 'pdf_splitting' && <PdfSplittingView />}
          {activeView === 'template_space' && <TemplateSpaceView />}
          {activeView === 'server_drawing_sync' && <ServerDrawingSyncView />}
          {activeView === 'admin_config' && (
            <AdminConfigView
              runtimeMode={runtimeMode}
              theme={theme}
              language={language}
              onChangeRuntimeMode={setRuntimeMode}
              onChangeTheme={setTheme}
              onChangeLanguage={setLanguage}
            />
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
