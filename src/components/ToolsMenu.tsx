import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  FileStack,
  FolderSync,
  Highlighter,
  LayoutTemplate,
  Lock,
  Scissors,
} from 'lucide-react';
import { hasModuleAccess } from '../shared/permissionsRegistry';
import type { PermissionMatrix } from '../types/auth';
import { UI_STRINGS, type LanguageCode } from '../types/preferences';
import { MODULE_LIST, type ViewId } from '../types/ui';

interface ToolsMenuProps {
  activeView: ViewId;
  language: LanguageCode;
  permissions: PermissionMatrix;
  onNavigate: (view: ViewId) => void;
}

const MODULE_ICONS = {
  pdf_highlight: Highlighter,
  pdf_splitting: Scissors,
  template_space: LayoutTemplate,
  server_drawing_sync: FolderSync,
};

export default function ToolsMenu({
  activeView,
  language,
  permissions,
  onNavigate,
}: ToolsMenuProps) {
  const t = UI_STRINGS[language];
  const [open, setOpen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number }>({
    top: 56,
    right: 16,
  });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const moduleLabels: Record<string, string> = {
    pdf_highlight: t.pdfHighlight,
    pdf_splitting: t.pdfSplitting,
    template_space: t.templateSpace,
    server_drawing_sync: t.drawingSync,
  };

  function updateMenuPosition() {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    setMenuPos({
      top: rect.bottom + 10,
      right: Math.max(12, window.innerWidth - rect.right),
    });
  }

  useEffect(() => {
    if (!open) {
      setHoveredId(null);
      return;
    }
    updateMenuPosition();

    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false);
        setHoveredId(null);
      }
    }
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        buttonRef.current &&
        !buttonRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setOpen(false);
        setHoveredId(null);
      }
    }
    function handleViewportChange() {
      updateMenuPosition();
    }

    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, [open]);

  function getItemFocusClasses(id: string, isActive: boolean) {
    const isHovered = hoveredId === id;
    const anotherHovered = hoveredId !== null && hoveredId !== id;

    if (isHovered) {
      return 'relative z-10 scale-[1.01] bg-slate-950 text-white shadow-md dark:bg-white dark:text-slate-950';
    }
    if (anotherHovered) {
      return 'opacity-30 blur-[1.5px] text-slate-700 dark:text-slate-300';
    }
    if (isActive) {
      return 'bg-slate-900 text-white dark:bg-slate-800 dark:text-white';
    }
    return 'text-slate-700 hover:bg-slate-300/70 hover:text-slate-950 dark:text-slate-200 dark:hover:bg-white/20 dark:hover:text-white';
  }

  function handleSelectView(view: ViewId) {
    setOpen(false);
    setHoveredId(null);
    onNavigate(view);
  }

  const spotlightActive = open && hoveredId !== null;
  const hoveredModule = MODULE_LIST.find((m) => m.id === hoveredId) ?? null;

  const portalContent = open
    ? createPortal(
        <>
          <div
            aria-hidden="true"
            onClick={() => {
              setOpen(false);
              setHoveredId(null);
            }}
            className={`fixed inset-0 z-[45] transition-all duration-200 ${
              spotlightActive
                ? 'bg-slate-950/35 backdrop-blur-md dark:bg-slate-950/60'
                : 'bg-slate-950/10 backdrop-blur-[1px] dark:bg-slate-950/30'
            }`}
          />

          {spotlightActive && hoveredModule && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-x-0 top-24 z-[46] hidden justify-center px-6 md:flex"
            >
              <div className="ei-view-enter max-w-md rounded-2xl border border-slate-200/80 bg-white/95 px-6 py-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900/95">
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="font-mono">{hoveredModule.code}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{hoveredModule.folder}/</span>
                </div>
                <div className="mt-1 text-base font-bold text-slate-950 dark:text-slate-100">
                  {moduleLabels[hoveredModule.id] ?? hoveredModule.title}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {hoveredModule.description}
                </p>
              </div>
            </div>
          )}

          <div
            ref={menuRef}
            role="menu"
            style={{ top: `${menuPos.top}px`, right: `${menuPos.right}px` }}
            onMouseLeave={() => setHoveredId(null)}
            className="ei-view-enter fixed z-[50] w-72 rounded-2xl border border-slate-200/90 bg-white/95 p-2 shadow-2xl backdrop-blur-md dark:border-slate-700/80 dark:bg-slate-900/95"
          >
            <div
              className={`px-3 pb-1.5 pt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 transition-opacity duration-150 ${
                spotlightActive ? 'opacity-30' : ''
              }`}
            >
              {t.businessModules}
            </div>

            <div className="space-y-1">
              {MODULE_LIST.map((mod) => {
                const Icon = MODULE_ICONS[mod.id] ?? FileStack;
                const label = moduleLabels[mod.id] ?? mod.title;
                const isAllowed = hasModuleAccess(permissions, mod.id);
                const isActive = activeView === mod.id;
                const isHovered = hoveredId === mod.id;
                return (
                  <button
                    key={mod.id}
                    type="button"
                    role="menuitem"
                    disabled={!isAllowed}
                    onMouseEnter={() => isAllowed && setHoveredId(mod.id)}
                    onFocus={() => isAllowed && setHoveredId(mod.id)}
                    onClick={() => isAllowed && handleSelectView(mod.id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-all duration-150 ${
                      !isAllowed
                        ? 'opacity-45 cursor-not-allowed text-slate-500 dark:text-slate-500'
                        : getItemFocusClasses(mod.id, isActive)
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold">
                        {label}
                      </div>
                      <div
                        className={`truncate font-mono text-[10px] ${
                          isHovered && isAllowed
                            ? 'text-slate-300 dark:text-slate-600'
                            : isActive
                              ? 'text-slate-300'
                              : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isAllowed
                          ? `${mod.folder}/`
                          : language === 'en'
                            ? 'No access'
                            : 'Chưa cấp quyền'}
                      </div>
                    </div>
                    {!isAllowed && <Lock className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </>,
        document.body,
      )
    : null;

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          updateMenuPosition();
          setOpen((prev) => !prev);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`inline-flex items-center gap-1.5 rounded-full text-[13px] font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open
            ? 'px-5 py-1.5 scale-[1.03] bg-slate-950 text-white shadow-[0_10px_28px_-8px_rgba(15,23,42,0.55)] ring-1 ring-white/10 dark:bg-white dark:text-slate-950 dark:shadow-[0_10px_28px_-8px_rgba(0,0,0,0.7)]'
            : 'px-3.5 py-1.5 text-slate-900 bg-transparent hover:px-5 hover:scale-[1.03] hover:bg-slate-950 hover:text-white hover:shadow-[0_10px_28px_-8px_rgba(15,23,42,0.5)] hover:ring-1 hover:ring-white/10 dark:text-slate-100 dark:hover:bg-white dark:hover:text-slate-950 dark:hover:shadow-[0_10px_28px_-8px_rgba(0,0,0,0.65)]'
        }`}
      >
        <span>Tools</span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 opacity-70 transition-transform duration-200 ${
            open ? 'rotate-180 opacity-100' : ''
          }`}
        />
      </button>

      {portalContent}
    </div>
  );
}
