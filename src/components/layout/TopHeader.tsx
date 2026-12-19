import React, { useEffect, useState } from 'react';
import { LogOut, Menu, Moon, Plus, Search, Sun, Tag } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import { useAuth } from '../../auth/AuthContext';
import type { AppPage } from '../../types/domain';
import { NotificationBellPopover } from '../notifications/NotificationCenter';

const PAGE_META: Record<AppPage, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Your neural command center is synced and prioritized.',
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
    subtitle: 'Weekly, monthly, deadline, and workload views for your schedule.',
  },
  planner: {
    title: 'AI Planner',
    subtitle: 'Optimize daily schedules, workload capacity, and daily goals.',
  },
  assistant: {
    title: 'AI Assistant',
    subtitle: 'Conversational schedule intelligence powered by your live tasks.',
  },
  analytics: {
    title: 'Analytics',
    subtitle: 'Completion velocity, weekly trends, and category distribution.',
  },
  history: {
    title: 'Productivity History',
    subtitle: 'Review recorded daily, weekly, monthly, and task activity.',
  },
  focus: {
    title: 'Focus Mode',
    subtitle: 'Fliqlo split-flap watch with persistent focus session logging.',
  },
  goals: {
    title: 'Goals',
    subtitle: 'Track longer-term outcomes, milestones, and linked work.',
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
  const { enabled: authEnabled, session, signOut } = useAuth();
  const [online, setOnline] = useState(() => navigator.onLine);
  const [signOutError, setSignOutError] = useState<string | null>(null);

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
    weekday: 'long',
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
  const handleSignOut = async () => {
    setSignOutError(null);
    try {
      await signOut();
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : 'Unable to sign out.');
    }
  };
  const profileName = session?.user.email?.split('@')[0] || 'Yanik';
  const profileLabel = session?.user.email ?? profileName;
  const initials = profileLabel.split('@')[0].split(/[._-]/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');

  return (
    <header className="pcc-header h-16 shrink-0 border-b px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          className="lg:hidden p-2 rounded-lg text-slate-400 hover:bg-violet-500/10 hover:text-white"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            {!online && (
              <span
                role="status"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-300 border border-amber-500/25"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                Offline
              </span>
            )}
            <h1 className="text-base sm:text-lg font-semibold tracking-tight text-slate-900 dark:text-[#F1F5F2] truncate">
              {activePage === 'dashboard' ? `Good morning, ${profileName}` : meta.title}
            </h1>
            <span className="hidden xl:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-violet-500/10 text-violet-600 dark:text-cyan-300 border border-violet-500/20">
              {todayLabel}
            </span>
          </div>
          <p className="hidden sm:block text-xs text-slate-500 dark:text-[#A7B0AC] truncate">
            {activePage === 'dashboard'
              ? `Good morning, ${profileName} · ${todayLabel}`
              : meta.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2.5">
        <div className="relative hidden md:block w-56 lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={taskFilters.search}
            onChange={(e) => handleQuickSearch(e.target.value)}
            placeholder="Search tasks, AI plans, tags..."
            aria-label="Quick search tasks"
            className="w-full pl-9 pr-3 py-1.5 text-sm rounded-xl border border-slate-200 dark:border-violet-500/20 bg-white/80 dark:bg-[#1A2823] text-slate-900 dark:text-[#F1F5F2] placeholder:text-slate-400 dark:placeholder:text-[#A7B0AC] focus:outline-none focus:ring-2 focus:ring-violet-500/40 focus:border-violet-500"
          />
        </div>

        <button
          type="button"
          onClick={openCategoryModal}
          className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-slate-200 dark:border-violet-500/20 bg-white/70 dark:bg-[#1A2823] text-slate-700 dark:text-[#F1F5F2] hover:border-violet-500/40 cursor-pointer"
          title="Manage Categories"
        >
          <Tag className="w-3.5 h-3.5 text-violet-400" />
          <span>Categories</span>
        </button>

        <NotificationBellPopover />

        <button
          type="button"
          onClick={() => updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
          className="p-2 rounded-xl border border-slate-200 dark:border-violet-500/20 bg-white/70 dark:bg-[#1A2823] text-slate-600 dark:text-[#A7B0AC] hover:text-white hover:border-violet-500/40 cursor-pointer"
          title={settings.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle color theme"
        >
          {settings.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        <button
          type="button"
          onClick={() => openCreateTaskModal()}
          className="nt-btn-glow inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-xl cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">Quick Add Task</span>
        </button>

        {authEnabled && (
          <button
            type="button"
            onClick={() => void handleSignOut()}
            title={`Sign out ${profileLabel}`}
            aria-label={`Sign out ${profileLabel}`}
            className="p-2 rounded-xl border border-emerald-500/20 bg-[#1A2823] text-[#A7B0AC] hover:text-rose-300 hover:border-rose-400/40"
          >
            <LogOut className="h-4 w-4" />
          </button>
        )}

        {/* User Profile Avatar */}
        <button
          type="button"
          onClick={() => setActivePage('settings')}
          title={`${profileLabel} · Workspace Settings`}
          aria-label={`${profileLabel} profile`}
          className="w-9 h-9 rounded-full bg-gradient-to-br from-violet-500 via-indigo-500 to-cyan-400 p-[2px] cursor-pointer shrink-0 shadow-[0_0_16px_rgba(109,40,217,0.24)]"
        >
          <span className="w-full h-full rounded-full bg-[#121C19] text-[#F1F5F2] text-xs font-bold flex items-center justify-center">
            {initials || 'AL'}
          </span>
        </button>
        {signOutError && <span role="alert" className="max-w-40 text-[11px] text-rose-300">{signOutError}</span>}
      </div>
    </header>
  );
};
