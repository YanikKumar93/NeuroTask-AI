import React from 'react';
import {
  BarChart3,
  CalendarDays,
  CheckSquare,
  Clock,
  FolderKanban,
  History,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Settings,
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
}

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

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

  const coreItems: NavItem[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    {
      id: 'radar',
      label: 'Deadline Radar',
      icon: Radar,
      badge: radarAlertCount,
    },
    {
      id: 'tasks',
      label: 'My Tasks',
      icon: CheckSquare,
      badge: stats.pendingTasks + stats.inProgressTasks,
    },
    {
      id: 'projects',
      label: 'Projects',
      icon: FolderKanban,
      badge: activeProjectsCount,
    },
  ];

  const upcomingItems: NavItem[] = [
    { id: 'calendar', label: 'Calendar', icon: CalendarDays },
    { id: 'planner', label: 'Planner', icon: Clock },
    { id: 'analytics', label: 'Analytics', icon: BarChart3 },
    { id: 'history', label: 'Productivity History', icon: History },
    { id: 'focus', label: 'Focus Mode', icon: Timer },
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
        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
          isActive
            ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
        } ${collapsed ? 'justify-center px-2' : ''}`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-indigo-600 dark:text-indigo-400' : ''}`} />
        {!collapsed && (
          <>
            <span className="flex-1 text-left truncate">{item.label}</span>
            {item.badge !== undefined && item.badge > 0 && (
              <span
                className={`px-1.5 py-0.5 text-[11px] font-semibold rounded-md ${
                  isActive
                    ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900 dark:text-indigo-200'
                    : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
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
    <div className="pcc-sidebar flex flex-col h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Brand */}
      <div
        className={`h-16 flex items-center border-b border-slate-200 dark:border-slate-800 px-4 ${
          collapsed ? 'justify-center' : 'justify-between'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="pcc-brand-mark w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
            <img src="/icon.svg" alt="" className="w-full h-full rounded-xl" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                ORBIT
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Personal Productivity
              </div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Nav Groups */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="Main navigation">
        <div>
          {!collapsed && (
            <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Workspace
            </div>
          )}
          <div className="space-y-1">{coreItems.map(renderItem)}</div>
        </div>

        <div>
          {!collapsed && (
            <div className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Planning &amp; Insights
            </div>
          )}
          <div className="space-y-1">{upcomingItems.map(renderItem)}</div>
        </div>
      </nav>

      {/* Bottom Settings & Collapse */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
        {renderItem({ id: 'settings', label: 'Settings', icon: Settings })}

        {!collapsed && (
          <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Local Storage
            </span>
            <span className="font-medium uppercase">{storageKind === 'indexeddb' ? 'IndexedDB' : 'WebStorage'}</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => updateSettings({ sidebarCollapsed: !collapsed })}
          className={`hidden lg:flex w-full items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer ${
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
      {/* Desktop persistent rail */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-150 ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {sidebarContent}
      </aside>

      {/* Mobile overlay drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] h-full z-50">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
};
