import React from 'react';
import { motion } from 'framer-motion';
import {
  BarChart3,
  Bot,
  CalendarDays,
  CheckSquare,
  FolderKanban,
  History,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Settings,
  Sparkles,
  Target,
  Timer,
  X,
} from 'lucide-react';
import { useApp } from '../../state/AppContext';
import type { AppPage } from '../../types/domain';

interface NavItem {
  id: AppPage;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
  aiTag?: boolean;
}

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NeuralBrandIcon: React.FC = () => (
  <svg viewBox="0 0 36 36" fill="none" className="w-6 h-6" aria-hidden="true">
    <defs>
      <linearGradient id="nt-logo-grad" x1="4" y1="4" x2="32" y2="32" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#6D28D9" />
        <stop offset="55%" stopColor="#2563EB" />
        <stop offset="100%" stopColor="#38BDF8" />
      </linearGradient>
    </defs>
    <path
      d="M10 25L18 9L26 25M10 25H26M10 25L18 18.5M26 25L18 18.5M18 9V18.5"
      stroke="url(#nt-logo-grad)"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="18" cy="9" r="2.6" fill="#38BDF8" />
    <circle cx="10" cy="25" r="2.6" fill="#7C3AED" />
    <circle cx="26" cy="25" r="2.6" fill="#2563EB" />
    <circle cx="18" cy="18.5" r="2.3" fill="#F1F5F2" />
  </svg>
);

export const Sidebar: React.FC<SidebarProps> = ({ mobileOpen, onCloseMobile }) => {
  const {
    activePage,
    setActivePage,
    openFocusMode,
    setSelectedProjectId,
    stats,
    deadlineOverview,
    projects,
    settings,
    updateSettings,
    storageKind,
  } = useApp();

  const collapsed = settings.sidebarCollapsed;
  const activeProjectsCount = projects.filter((p) => p.status !== 'Completed').length;
  const radarAlertCount =
    deadlineOverview.overdue.length + deadlineOverview.critical.length;

  const primaryItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'tasks',
      label: 'My Tasks',
      icon: CheckSquare,
      badge: stats.pendingTasks + stats.inProgressTasks,
    },
    { id: 'planner', label: 'AI Planner', icon: Sparkles, aiTag: true },
    { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    { id: 'assistant', label: 'AI Assistant', icon: Bot, aiTag: true },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'focus', label: 'Focus Mode', icon: Timer },
  ];

  const workspaceModules: NavItem[] = [
    {
      id: 'projects',
      label: 'Projects',
      icon: FolderKanban,
      badge: activeProjectsCount,
    },
    {
      id: 'radar',
      label: 'Deadline Radar',
      icon: Radar,
      badge: radarAlertCount,
    },
    { id: 'history', label: 'History', icon: History },
    { id: 'goals', label: 'Goals', icon: Target },
  ];

  const handleNavigate = (page: AppPage) => {
    if (page === 'focus') openFocusMode();
    else setActivePage(page);
    if (page !== 'projects') {
      setSelectedProjectId(null);
    }
    onCloseMobile();
  };

  const renderItem = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activePage === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNavigate(item.id)}
        title={collapsed ? item.label : undefined}
        className={`relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 cursor-pointer ${
          isActive
            ? 'nt-nav-active'
            : 'text-slate-600 hover:bg-violet-500/10 hover:text-slate-900 dark:text-[#A7B0AC] dark:hover:text-[#F1F5F2]'
        } ${collapsed ? 'justify-center px-2' : ''}`}
      >
        {isActive && (
          <motion.span
            layoutId="nt-active-pill"
            transition={{ type: 'spring', stiffness: 360, damping: 32 }}
            className="absolute inset-0 rounded-xl ring-1 ring-violet-500/35 pointer-events-none"
          />
        )}
        <Icon
          className={`w-4 h-4 shrink-0 transition-colors ${
            isActive ? 'text-cyan-400' : item.aiTag ? 'text-violet-400' : ''
          }`}
        />
        {!collapsed && (
          <>
            <span className="flex-1 text-left truncate">{item.label}</span>
            {item.aiTag && !isActive && (
              <span className="px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider rounded bg-violet-500/15 text-violet-300 border border-violet-500/25">
                AI
              </span>
            )}
            {item.badge !== undefined && item.badge > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[11px] font-semibold rounded-md ${
                  isActive
                    ? 'bg-violet-500/30 text-white border border-violet-400/30'
                    : 'bg-slate-200/70 text-slate-700 dark:bg-white/5 dark:text-[#A7B0AC]'
                }`}
              >
                {item.badge}
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  const sidebarContent = (
    <div className="pcc-sidebar flex flex-col h-full border-r">
      {/* Brand Header */}
      <div
        className={`h-16 flex items-center border-b border-violet-500/15 px-4 ${
          collapsed ? 'justify-center' : 'justify-between'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#1A2823] border border-violet-500/30 flex items-center justify-center shrink-0 shadow-[0_0_20px_rgba(109,40,217,0.2)]">
            <NeuralBrandIcon />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-[#F1F5F2] flex items-center gap-1.5 truncate">
                <span>NeuroTask</span>
                <span className="text-xs font-semibold px-1.5 py-0.2 rounded bg-gradient-to-r from-violet-500 to-cyan-400 text-slate-950">
                  AI
                </span>
              </div>
              <div className="text-[11px] text-slate-500 dark:text-[#A7B0AC] truncate">
                Neural Workflow OS
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        <div>
          {!collapsed && (
            <div className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">
              Command Center
            </div>
          )}
          <div className="space-y-1">{primaryItems.map(renderItem)}</div>
        </div>

        <div>
          {!collapsed && (
            <div className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">
              Workspace Modules
            </div>
          )}
          <div className="space-y-1">{workspaceModules.map(renderItem)}</div>
        </div>
      </nav>

      {/* Bottom Settings & Collapse */}
      <div className="p-3 border-t border-violet-500/15 space-y-2">
        {renderItem({ id: 'settings', label: 'Settings', icon: Settings })}

        {!collapsed && (
          <div className="px-3 py-1.5 rounded-lg bg-slate-100/80 dark:bg-[#1A2823] border border-violet-500/15 flex items-center justify-between text-[11px] text-slate-500 dark:text-[#A7B0AC]">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#38BDF8]" />
              Neural Sync
            </span>
            <span className="font-medium uppercase text-[10px]">
              {storageKind === 'supabase' ? 'Supabase Cloud' : storageKind === 'indexeddb' ? 'IndexedDB' : 'Local'}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={() => updateSettings({ sidebarCollapsed: !collapsed })}
          className={`hidden lg:flex w-full items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 dark:text-[#A7B0AC] hover:bg-violet-500/10 hover:text-slate-900 dark:hover:text-white cursor-pointer ${
            collapsed ? 'justify-center px-2' : ''
          }`}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <>
              <PanelLeftClose className="w-4 h-4" />
              <span>Collapse sidebar</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[82vw] h-full z-50">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
};
