import React from 'react';
import { BarChart3, CalendarDays, Clock, History, Layers } from 'lucide-react';
import { useApp } from '../state/AppContext';

type PlaceholderKind = 'calendar' | 'planner' | 'analytics' | 'history';

const PLACEHOLDER_CONFIG: Record<
  PlaceholderKind,
  {
    title: string;
    phase: string;
    summary: string;
    plannedCapabilities: string[];
    foundationReady: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  calendar: {
    title: 'Calendar View',
    phase: 'Planned for Phase 2',
    summary:
      'Monthly, weekly, and daily schedule view visualizing task deadlines, project milestones, and reminder triggers.',
    plannedCapabilities: [
      'Month and week grid synced with task start dates and deadlines',
      'Drag-and-drop deadline rescheduling',
      'Reminder alert indicators and overdue highlights',
    ],
    foundationReady:
      'Phase 1 already stores startDate, deadlineDate, deadlineTime, and reminder configuration on every task.',
    icon: CalendarDays,
  },
  planner: {
    title: 'Daily & Weekly Planner',
    phase: 'Planned for Phase 2',
    summary:
      'Time-blocking workspace for allocating estimated task durations against daily focus capacity.',
    plannedCapabilities: [
      'Time-block scheduling from Today’s Focus and backlog tasks',
      'Estimated vs. actual workload capacity gauge',
      'Session focus timer integration',
    ],
    foundationReady:
      'Phase 1 already captures estimatedDurationMinutes, actualDurationMinutes, and isTodaysFocus flags.',
    icon: Clock,
  },
  analytics: {
    title: 'Productivity Analytics',
    phase: 'Planned for Phase 3',
    summary:
      'Visual charts for completion velocity, category time distribution, estimation accuracy, and project burndown.',
    plannedCapabilities: [
      'Weekly and monthly completion trends',
      'Category & project effort breakdown',
      'Estimated vs. actual duration variance tracking',
    ],
    foundationReady:
      'Phase 1 already records completedAt timestamps and structured category/project relationships.',
    icon: BarChart3,
  },
  history: {
    title: 'Productivity History',
    phase: 'Planned for Phase 3',
    summary:
      'Immutable timeline of completed tasks, focus streaks, and historical workspace snapshots.',
    plannedCapabilities: [
      'Chronological daily/weekly completion archive',
      'Streak and consistency audit trail',
      'Filterable activity history across tasks and projects',
    ],
    foundationReady:
      'Phase 1 already logs structured HistoryEvent records into local storage whenever tasks, projects, or categories change.',
    icon: History,
  },
};

export const PlaceholderPage: React.FC<{ kind: PlaceholderKind }> = ({ kind }) => {
  const { setActivePage, historyEvents } = useApp();
  const cfg = PLACEHOLDER_CONFIG[kind];
  const Icon = cfg.icon;

  return (
    <div className="max-w-3xl mx-auto py-6">
      <div className="rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 p-8 space-y-6">
        <div className="flex items-start gap-4">
          <div className="p-3 rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400 shrink-0">
            <Icon className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold uppercase tracking-wide bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800">
                {cfg.phase} — Placeholder
              </span>
            </div>
            <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {cfg.title}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {cfg.summary}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 p-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2.5">
              Planned Capabilities
            </h3>
            <ul className="space-y-2 text-xs text-slate-700 dark:text-slate-300 list-disc pl-4">
              {cfg.plannedCapabilities.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Layers className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Phase 1 Data Readiness</span>
            </div>
            <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
              {cfg.foundationReady}
            </p>
            {kind === 'history' && (
              <div className="pt-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                {historyEvents.length} historical event{historyEvents.length === 1 ? '' : 's'} already
                captured in local storage.
              </div>
            )}
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setActivePage('dashboard')}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
          >
            Back to Dashboard
          </button>
          <button
            type="button"
            onClick={() => setActivePage('tasks')}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Go to My Tasks
          </button>
        </div>
      </div>
    </div>
  );
};
