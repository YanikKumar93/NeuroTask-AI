import React, { useEffect, useState } from 'react';
import { Menu, Moon, Plus, Search, Sun, Tag } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import type { AppPage } from '../../types/domain';
import { NotificationBellPopover } from '../notifications/NotificationCenter';

const PAGE_META: Record<AppPage, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Daily execution overview, focus priorities, and upcoming deadlines.',
  },
  radar: {
    title: 'Deadline Radar',
    subtitle: 'Rule-based deadline urgency classification and smart reminder monitoring.',
  },
  tasks: {
    title: 'My Tasks',
    subtitle: 'Create, organize, filter, and track all your action items.',
  },
  projects: {
    title: 'Projects',
    subtitle: 'Manage multi-step initiatives and track real-time completion progress.',
  },
  calendar: {
    title: 'Calendar',
    subtitle: 'Month, week, day, deadline, and workload views for your schedule.',
  },
  planner: {
    title: 'Planner',
    subtitle: 'Plan tasks, focus, daily goals, and workload for any date.',
  },
  analytics: {
    title: 'Analytics',
    subtitle: 'Explore completion trends, workload, reports, project and category progress.',
  },
  history: {
    title: 'Productivity History',
    subtitle: 'Review recorded daily, weekly, monthly, and task activity.',
  },
  focus: {
    title: 'Focus Mode',
    subtitle: 'Run a Pomodoro timer and save completed sessions to your local history.',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Notifications, categories, workspace preferences, and local data backup.',
  },
};

interface TopHeaderProps {
  onOpenMobileNav: () => void;
}

export const TopHeader: React.FC<TopHeaderProps> = ({ onOpenMobileNav }) => {
  const {
    activePage,
    setActivePage,
    taskFilters,
    setTaskFilters,
    openCreateTaskModal,
    openCategoryModal,
    settings,
    updateSettings,
  } = useApp();
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);

  const meta = PAGE_META[activePage];
  const todayLabel = new Date().toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const handleQuickSearch = (value: string) => {
    setTaskFilters((prev) => ({ ...prev, search: value }));
    if (activePage !== 'tasks' && value.trim().length > 0) {
      setActivePage('tasks');
    }
  };

  return (
    <header className="pcc-header h-16 shrink-0 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            {!online && <span role="status" className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-300"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" />Offline · saved on this device</span>}
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
              {meta.title}
            </h1>
            <span className="hidden xl:inline-block text-xs text-slate-400 dark:text-slate-500 font-medium">
              • {todayLabel}
            </span>
          </div>
          <p className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 truncate">
            {meta.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="relative hidden md:block w-60 lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={taskFilters.search}
            onChange={(e) => handleQuickSearch(e.target.value)}
            placeholder="Search tasks, tags, notes..."
            aria-label="Quick search tasks"
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>

        <button
          type="button"
          onClick={openCategoryModal}
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          title="Manage Categories"
        >
          <Tag className="w-3.5 h-3.5" />
          <span>Categories</span>
        </button>

        <NotificationBellPopover />

        <button
          type="button"
          onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          title={settings.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle color theme"
        >
          {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {(activePage !== 'dashboard' || settings.dashboard.hiddenWidgets.includes('welcome')) && <button
          type="button"
          onClick={() => openCreateTaskModal()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white shadow-xs cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">Add Task</span>
        </button>}
      </div>
    </header>
  );
};
