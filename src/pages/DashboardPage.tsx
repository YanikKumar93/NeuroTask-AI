import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  FolderKanban,
  ListTodo,
  Plus,
  Radar,
  Sparkles,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import { DEFAULT_TASK_FILTERS, useApp } from '../state/AppContext';
import {
  addDaysToDateString,
  formatCountdown,
  formatDuration,
  formatRelativeDate,
  formatTimeDisplay,
  getTodayDateString,
  isTaskOverdue,
} from '../utils/date';
import { classifyTaskDeadline } from '../utils/deadlineRadar';
import { getUpcomingTasks } from '../utils/metrics';
import {
  CategoryBadge,
  PriorityBadge,
  UrgencyBadge,
  WorkloadBadge,
} from '../components/common/Badges';
import { DailySummaryModal } from '../components/notifications/DailySummaryModal';
import { computeDailyGoalsProgress, evaluateDayWorkload } from '../utils/workload';
import { getAnalyticsRange, getProductivityAnalytics } from '../utils/analytics';
import type { DashboardWidgetId } from '../types/domain';

const DASHBOARD_WIDGETS: Array<{ id: DashboardWidgetId; label: string }> = [
  { id: 'welcome', label: 'Command summary' },
  { id: 'metrics', label: 'Task metrics' },
  { id: 'analytics', label: '7-day analytics' },
  { id: 'planner', label: 'Today planner and workload' },
  { id: 'radar', label: 'Deadline radar' },
  { id: 'focus-upcoming', label: "Today's focus and upcoming tasks" },
  { id: 'projects', label: 'Project progress' },
];

export const DashboardPage: React.FC = () => {
  const {
    tasks,
    dailyPlans,
    historyEvents,
    categories,
    stats,
    projectsWithMetrics,
    radarEntries,
    deadlineOverview,
    dailySummary,
    notificationEnv,
    settings,
    setActivePage,
    setSelectedPlannerDate,
    setTaskFilters,
    setSelectedProjectId,
    openCreateTaskModal,
    openFocusMode,
    openTaskDetail,
    toggleTaskCompletion,
    toggleTodaysFocus,
  } = useApp();
  const dashboardOrder = (id: DashboardWidgetId) => {
    const index = settings.dashboard.order.indexOf(id);
    return index < 0 ? DASHBOARD_WIDGETS.findIndex((widget) => widget.id === id) : index;
  };
  const isWidgetVisible = (id: DashboardWidgetId) => !settings.dashboard.hiddenWidgets.includes(id);

  const [focusPickerOpen, setFocusPickerOpen] = useState(false);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const radarMap = useMemo(
    () => new Map(radarEntries.map((e) => [e.task.id, e])),
    [radarEntries]
  );

  const focusTasks = useMemo(() => {
    return tasks
      .filter((t) => t.isTodaysFocus && (settings.showCompletedInFocus || t.status !== 'Completed'))
      .sort((a, b) => {
        if (a.status === 'Completed' && b.status !== 'Completed') return 1;
        if (a.status !== 'Completed' && b.status === 'Completed') return -1;
        return (a.deadlineDate ?? '9999-99-99').localeCompare(b.deadlineDate ?? '9999-99-99');
      });
  }, [tasks, settings.showCompletedInFocus]);

  const nonFocusCandidates = useMemo(
    () => tasks.filter((t) => !t.isTodaysFocus && t.status !== 'Completed'),
    [tasks]
  );

  const upcomingTasks = useMemo(() => getUpcomingTasks(tasks).slice(0, 7), [tasks]);
  const todayStr = getTodayDateString();
  const todayWorkload = useMemo(
    () => evaluateDayWorkload(todayStr, tasks, dailyPlans, settings.workload),
    [todayStr, tasks, dailyPlans, settings.workload]
  );
  const todayPlan = dailyPlans.find((plan) => plan.date === todayStr);
  const todayGoals = useMemo(
    () => computeDailyGoalsProgress(todayPlan, todayWorkload.tasks),
    [todayPlan, todayWorkload.tasks]
  );
  const recentAnalytics = useMemo(() => {
    const recentRange = getAnalyticsRange('7d', tasks, historyEvents, '', '');
    return getProductivityAnalytics(
      tasks,
      projectsWithMetrics,
      categories,
      historyEvents,
      recentRange,
      new Date(),
      settings.workload
    );
  }, [tasks, historyEvents, projectsWithMetrics, categories, settings.workload]);
  const upcomingDays = useMemo(
    () =>
      [1, 2, 3].map((offset) => {
        const date = addDaysToDateString(todayStr, offset);
        return {
          date,
          workload: evaluateDayWorkload(date, tasks, dailyPlans, settings.workload),
        };
      }),
    [todayStr, tasks, dailyPlans, settings.workload]
  );

  const openPlannerDate = (date: string) => {
    setSelectedPlannerDate(date);
    setActivePage('planner');
  };

  const urgentRadarSlice = useMemo(
    () =>
      radarEntries
        .filter(
          (e) =>
            e.classification === 'Overdue' ||
            e.classification === 'Critical' ||
            e.classification === 'At Risk'
        )
        .slice(0, 5),
    [radarEntries]
  );

  const navigateWithFilters = (patch: Partial<typeof DEFAULT_TASK_FILTERS>) => {
    setTaskFilters({ ...DEFAULT_TASK_FILTERS, ...patch });
    setActivePage('tasks');
  };

  const statCards = [
    {
      label: 'Total Tasks',
      value: stats.totalTasks,
      sub: 'All tracked items',
      icon: ListTodo,
      tone: 'text-slate-700 bg-slate-100 dark:text-slate-200 dark:bg-slate-800',
      onClick: () => navigateWithFilters({}),
    },
    {
      label: 'Completed',
      value: stats.completedTasks,
      sub: 'Finished tasks',
      icon: CheckCircle2,
      tone: 'text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/60',
      onClick: () => navigateWithFilters({ status: 'Completed' }),
    },
    {
      label: 'Pending',
      value: stats.pendingTasks,
      sub: 'Not Started & On Hold',
      icon: Clock,
      tone: 'text-sky-600 bg-sky-50 dark:text-sky-400 dark:bg-sky-950/60',
      onClick: () => navigateWithFilters({ status: 'Not Started' }),
    },
    {
      label: 'In Progress',
      value: stats.inProgressTasks,
      sub: 'Currently active',
      icon: TrendingUp,
      tone: 'text-indigo-600 bg-indigo-50 dark:text-indigo-400 dark:bg-indigo-950/60',
      onClick: () => navigateWithFilters({ status: 'In Progress' }),
    },
    {
      label: 'Overdue',
      value: stats.overdueTasks,
      sub: 'Past deadline',
      icon: AlertCircle,
      tone:
        stats.overdueTasks > 0
          ? 'text-rose-600 bg-rose-50 dark:text-rose-400 dark:bg-rose-950/60'
          : 'text-slate-500 bg-slate-100 dark:text-slate-400 dark:bg-slate-800',
      onClick: () => navigateWithFilters({ onlyOverdue: true }),
    },
    {
      label: "Today's Tasks",
      value: stats.todaysTasks,
      sub: 'Due today',
      icon: CalendarClock,
      tone: 'text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/60',
      onClick: () => navigateWithFilters({}),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Top Action & Completion Banner */}
      {isWidgetVisible('welcome') && <section style={{ order: dashboardOrder('welcome') }} className="pcc-hero rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              ORBIT Overview
            </span>
            <button
              type="button"
              onClick={() => setActivePage('settings')}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Bell className="w-3 h-3" />
              <span>
                {!settings.notifications.enabled
                  ? 'Notifications Off'
                  : notificationEnv.permission === 'granted'
                    ? 'Desktop Alerts Ready'
                    : 'In-App Alerts Active'}
              </span>
            </button>
          </div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {stats.totalTasks === 0
              ? 'Your workspace is ready — add your first task.'
              : `${stats.completedTasks} of ${stats.totalTasks} tasks completed (${stats.completionPercentage}%)`}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {stats.todaysFocusCount} active focus task{stats.todaysFocusCount === 1 ? '' : 's'} •{' '}
            {deadlineOverview.critical.length} critical • {stats.overdueTasks} overdue •{' '}
            {formatDuration(dailySummary.todaysEstimatedMinutes)} today&apos;s est. workload
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="w-full sm:w-44">
            <div className="flex items-center justify-between text-xs font-medium mb-1.5">
              <span className="text-slate-500 dark:text-slate-400">Completion Rate</span>
              <span className="text-slate-900 dark:text-slate-100 font-semibold">
                {stats.completionPercentage}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${stats.completionPercentage}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setSummaryModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-medium hover:bg-amber-100/70 cursor-pointer shrink-0"
          >
            <Sun className="w-4 h-4" />
            <span>Daily Summary</span>
          </button>

          <button
            type="button"
            onClick={() => openCreateTaskModal()}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium shadow-xs cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Quick Add Task</span>
          </button>
        </div>
      </section>}

      {/* Metrics Grid */}
      {isWidgetVisible('metrics') && <section style={{ order: dashboardOrder('metrics') }} className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="text-left rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {card.label}
                </span>
                <span className={`p-1.5 rounded-lg ${card.tone}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-2.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {card.value}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400 dark:text-slate-500">
                {card.sub}
              </div>
            </button>
          );
        })}
      </section>}

      {isWidgetVisible('analytics') && <section style={{ order: dashboardOrder('analytics') }} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Last 7 days</div>
            <div className="text-[11px] text-slate-500">
              {recentAnalytics.completed} completed · {recentAnalytics.created} created ·{' '}
              {recentAnalytics.completionChange > 0 ? '+' : ''}{recentAnalytics.completionChange} pts vs prior week
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {recentAnalytics.completionPercentage}%
            </div>
            <div className="text-[10px] text-slate-400">created-task completion</div>
          </div>
          <button
            type="button"
            onClick={() => setActivePage('analytics')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            View Analytics
          </button>
          <button
            type="button"
            onClick={() => setActivePage('history')}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            View History
          </button>
        </div>
      </section>}

      {/* Daily planner snapshot */}
      {isWidgetVisible('planner') && <section style={{ order: dashboardOrder('planner') }} className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Today&apos;s Planner
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {todayWorkload.plannedTasks.length} planned • {todayWorkload.dueTasks.length} due •{' '}
                  {focusTasks.length} in focus
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => openFocusMode()}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer shrink-0"
            >
              Start Focus
            </button>
            <button
              type="button"
              onClick={() => openPlannerDate(todayStr)}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer shrink-0"
            >
              Open Planner <ArrowRight className="inline w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <WorkloadBadge classification={todayWorkload.classification} />
              <span className="text-slate-600 dark:text-slate-300">
                {formatDuration(todayWorkload.activeEstimatedMinutes)} of{' '}
                {formatDuration(todayWorkload.capacityMinutes)}
              </span>
            </div>
            <span className="text-slate-500">
              {todayWorkload.completedTasks.length} completed • {todayWorkload.activeTasks.length} pending
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full ${
                todayWorkload.classification === 'Overloaded'
                  ? 'bg-rose-600'
                  : todayWorkload.classification === 'Heavy'
                    ? 'bg-amber-500'
                    : todayWorkload.classification === 'Moderate'
                      ? 'bg-sky-500'
                      : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, todayWorkload.utilizationPercentage)}%` }}
            />
          </div>

          {todayWorkload.tasks.length === 0 ? (
            <p className="text-xs text-slate-500">
              No tasks planned or due today. Open the planner to add tasks and set your focus.
            </p>
          ) : (
            <div className="space-y-1.5">
              {todayWorkload.tasks.slice(0, 3).map((task) => (
                <button
                  key={task.id}
                  type="button"
                  onClick={() => openTaskDetail(task.id)}
                  className="w-full flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 cursor-pointer"
                >
                  <span
                    className={`truncate text-xs font-medium ${
                      task.status === 'Completed'
                        ? 'line-through text-slate-400'
                        : 'text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    {task.title}
                  </span>
                  <PriorityBadge priority={task.priority} />
                </button>
              ))}
              {todayWorkload.tasks.length > 3 && (
                <button
                  type="button"
                  onClick={() => openPlannerDate(todayStr)}
                  className="px-2.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  View {todayWorkload.tasks.length - 3} more tasks
                </button>
              )}
            </div>
          )}
        </div>

        <div className="xl:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Daily Goals
            </h3>
            <button
              type="button"
              onClick={() => openPlannerDate(todayStr)}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              {todayGoals.length > 0 ? 'Manage goals' : 'Set goals'}
            </button>
          </div>
          {todayGoals.length === 0 ? (
            <p className="text-xs text-slate-500">Set simple completion goals from today&apos;s planner.</p>
          ) : (
            <div className="space-y-2.5">
              {todayGoals.slice(0, 2).map(({ goal, current, target, percentage, achieved }) => (
                <div key={goal.id} className="space-y-1">
                  <div className="flex justify-between gap-2 text-xs">
                    <span className="truncate text-slate-700 dark:text-slate-300">{goal.title}</span>
                    <span className={achieved ? 'text-emerald-600' : 'text-slate-500'}>
                      {current}/{target}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${achieved ? 'bg-emerald-500' : 'bg-indigo-600'}`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-slate-100 dark:border-slate-800 pt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">
              Upcoming workload
            </div>
            <div className="grid grid-cols-3 gap-2">
              {upcomingDays.map(({ date, workload }) => (
                <button
                  key={date}
                  type="button"
                  onClick={() => openPlannerDate(date)}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-left hover:border-indigo-300 dark:hover:border-indigo-700 cursor-pointer"
                >
                  <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    {formatRelativeDate(date)}
                  </div>
                  <div className="mt-1 text-[11px] text-slate-500">
                    {formatDuration(workload.activeEstimatedMinutes)}
                  </div>
                  <WorkloadBadge classification={workload.classification} />
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>}

      {/* Integrated Deadline Radar Widget */}
      {isWidgetVisible('radar') && <section style={{ order: dashboardOrder('radar') }} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <Radar className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Deadline Radar
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {deadlineOverview.overdue.length} overdue • {deadlineOverview.critical.length}{' '}
                critical • {deadlineOverview.dueWithin3Days.length} due within 3 days •{' '}
                {deadlineOverview.dueWithin7Days.length} within 7 days
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setActivePage('radar')}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
          >
            <span>Open Full Radar</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {urgentRadarSlice.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All active deadlines are currently On Track.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {urgentRadarSlice.map((entry) => {
              const activeReminders = entry.task.reminders.filter((r) => r.enabled).length;
              return (
                <button
                  key={entry.task.id}
                  type="button"
                  onClick={() => openTaskDetail(entry.task.id)}
                  className="text-left rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 hover:border-indigo-300 dark:hover:border-indigo-700 space-y-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <UrgencyBadge classification={entry.classification} />
                    <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      {formatCountdown(entry.remainingMinutes)}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {entry.task.title}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{entry.reasons[0]}</span>
                    {activeReminders > 0 && (
                      <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 shrink-0">
                        <Bell className="w-3 h-3" />
                        {activeReminders}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>}

      {/* Main Split: Today's Focus + Upcoming Tasks */}
      {isWidgetVisible('focus-upcoming') && <div style={{ order: dashboardOrder('focus-upcoming') }} className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Today's Focus */}
        <section className="xl:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-1.5 rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Today&apos;s Focus
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  High-leverage tasks selected for today&apos;s execution.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFocusPickerOpen((v) => !v)}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {focusPickerOpen ? 'Close Picker' : '+ Pin Existing'}
              </button>
              <button
                type="button"
                onClick={() => openCreateTaskModal({ isTodaysFocus: true })}
                className="px-2.5 py-1.5 text-xs font-medium rounded-lg bg-amber-500 hover:bg-amber-600 text-white cursor-pointer"
              >
                + Focus Task
              </button>
            </div>
          </div>

          {focusPickerOpen && (
            <div className="px-5 py-3 bg-amber-50/50 dark:bg-amber-950/20 border-b border-amber-200/70 dark:border-amber-900/50">
              <div className="text-xs font-medium text-amber-900 dark:text-amber-200 mb-2">
                Select tasks to add to Today&apos;s Focus:
              </div>
              {nonFocusCandidates.length === 0 ? (
                <div className="text-xs text-slate-500">All open tasks are already in Today&apos;s Focus.</div>
              ) : (
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                  {nonFocusCandidates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTodaysFocus(t.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-800 text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Plus className="w-3 h-3 text-amber-600" />
                      <span className="truncate max-w-[200px]">{t.title}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="p-4 flex-1">
            {focusTasks.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  No tasks pinned to Today&apos;s Focus yet.
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Pin existing tasks or create a new focus task to structure your day.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {focusTasks.map((task) => {
                  const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;
                  const isCompleted = task.status === 'Completed';
                  const overdue = isTaskOverdue(task);
                  const radar =
                    radarMap.get(task.id) ?? classifyTaskDeadline(task, settings.radarRules);
                  const activeReminders = task.reminders.filter((r) => r.enabled).length;

                  return (
                    <div
                      key={task.id}
                      className={`flex items-start justify-between gap-3 p-3 rounded-xl border transition-colors ${
                        isCompleted
                          ? 'bg-slate-50/70 border-slate-200/70 dark:bg-slate-800/30 dark:border-slate-800 opacity-75'
                          : 'bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800 hover:border-indigo-200 dark:hover:border-indigo-800'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => toggleTaskCompletion(task.id)}
                          aria-label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
                          className={`mt-0.5 shrink-0 cursor-pointer ${
                            isCompleted
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-300 hover:text-indigo-600 dark:text-slate-600 dark:hover:text-indigo-400'
                          }`}
                        >
                          {isCompleted ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <Circle className="w-5 h-5" />
                          )}
                        </button>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openTaskDetail(task.id)}
                            className={`text-left text-sm font-medium hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer ${
                              isCompleted
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {task.title}
                          </button>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            <UrgencyBadge classification={radar.classification} />
                            <PriorityBadge priority={task.priority} />
                            <CategoryBadge category={category} />
                            {activeReminders > 0 && !isCompleted && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                                <Bell className="w-3 h-3" />
                                {activeReminders}
                              </span>
                            )}
                            {task.deadlineDate && (
                              <span
                                className={`text-[11px] font-medium ${
                                  overdue
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {formatRelativeDate(task.deadlineDate)}
                                {task.deadlineTime && ` • ${formatTimeDisplay(task.deadlineTime)}`}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleTodaysFocus(task.id)}
                        title="Remove from Today's Focus"
                        aria-label={`Remove ${task.title} from Today's Focus`}
                        className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Upcoming Tasks */}
        <section className="xl:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Upcoming Deadlines
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Chronological queue of active dated tasks.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateWithFilters({ hideCompleted: true })}
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-4 flex-1">
            {upcomingTasks.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  No upcoming dated tasks.
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  All dated tasks are complete or have no deadline assigned.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {upcomingTasks.map((task) => {
                  const overdue = isTaskOverdue(task);
                  const radar =
                    radarMap.get(task.id) ?? classifyTaskDeadline(task, settings.radarRules);
                  return (
                    <div
                      key={task.id}
                      className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => toggleTaskCompletion(task.id)}
                          aria-label={`Complete ${task.title}`}
                          className="text-slate-300 hover:text-indigo-600 dark:text-slate-600 dark:hover:text-indigo-400 shrink-0 cursor-pointer"
                        >
                          <Circle className="w-4 h-4" />
                        </button>
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openTaskDetail(task.id)}
                            className="text-left text-sm font-medium text-slate-800 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400 truncate block w-full cursor-pointer"
                          >
                            {task.title}
                          </button>
                          <div className="text-[11px] text-slate-400">
                            {task.priority} • {radar.classification}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-medium shrink-0 ${
                          overdue
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {formatRelativeDate(task.deadlineDate)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>}

      {/* Active Projects Progress Snapshot */}
      {isWidgetVisible('projects') && <section style={{ order: dashboardOrder('projects') }} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Projects Progress
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setActivePage('projects')}
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
          >
            <span>Manage Projects</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {projectsWithMetrics.length === 0 ? (
          <p className="text-xs text-slate-500">No projects created yet.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {projectsWithMetrics.slice(0, 3).map((proj) => (
              <button
                key={proj.id}
                type="button"
                onClick={() => {
                  setSelectedProjectId(proj.id);
                  setActivePage('projects');
                }}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-800 p-4 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {proj.name}
                  </span>
                  <PriorityBadge priority={proj.priority} />
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>
                    {proj.completedTasks}/{proj.totalTasks} tasks
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {proj.progressPercentage}%
                  </span>
                </div>
                <div className="mt-1.5 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${proj.progressPercentage}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>}

      <DailySummaryModal open={summaryModalOpen} onClose={() => setSummaryModalOpen(false)} />
    </div>
  );
};
