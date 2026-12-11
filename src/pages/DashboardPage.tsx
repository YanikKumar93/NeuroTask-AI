import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Flame,
  FolderKanban,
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
import { getUpcomingTasks, isImportantTask } from '../utils/metrics';
import {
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
  const isWidgetVisible = (id: DashboardWidgetId) =>
    !settings.dashboard.hiddenWidgets.includes(id);

  const [focusPickerOpen, setFocusPickerOpen] = useState(false);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);

  const radarMap = useMemo(
    () => new Map(radarEntries.map((e) => [e.task.id, e])),
    [radarEntries]
  );

  // Surface active tasks based on deadline urgency, not a manual "important" flag.
  const importantTasks = useMemo(
    () =>
      tasks.filter((task) =>
        isImportantTask(task, radarMap.get(task.id)?.classification)
      ),
    [tasks, radarMap]
  );

  const focusTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (!t.isTodaysFocus) return false;
        if (t.status === 'Completed') return settings.showCompletedInFocus;
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'Completed' && b.status !== 'Completed') return 1;
        if (a.status !== 'Completed' && b.status === 'Completed') return -1;
        return (a.deadlineDate ?? '9999-99-99').localeCompare(b.deadlineDate ?? '9999-99-99');
      });
  }, [tasks, settings.showCompletedInFocus]);

  const nonFocusImportantCandidates = useMemo(
    () =>
      tasks.filter(
        (t) =>
          !t.isTodaysFocus &&
          isImportantTask(t, radarMap.get(t.id)?.classification)
      ),
    [tasks, radarMap]
  );

  const importantUpcomingTasks = useMemo(
    () =>
      getUpcomingTasks(tasks)
        .filter((t) => isImportantTask(t, radarMap.get(t.id)?.classification))
        .slice(0, 5),
    [tasks, radarMap]
  );

  const todayStr = getTodayDateString();
  const todayWorkload = useMemo(
    () => evaluateDayWorkload(todayStr, tasks, dailyPlans, settings.workload),
    [todayStr, tasks, dailyPlans, settings.workload]
  );
  const todayImportantTasks = useMemo(
    () =>
      todayWorkload.tasks.filter((t) =>
        isImportantTask(t, radarMap.get(t.id)?.classification)
      ),
    [todayWorkload.tasks, radarMap]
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
            isImportantTask(e.task, e.classification) &&
            (e.classification === 'Overdue' ||
              e.classification === 'Critical' ||
              e.classification === 'At Risk')
        )
        .slice(0, 3),
    [radarEntries]
  );

  const navigateWithFilters = (patch: Partial<typeof DEFAULT_TASK_FILTERS>) => {
    setTaskFilters({ ...DEFAULT_TASK_FILTERS, ...patch });
    setActivePage('tasks');
  };

  const statCards = [
    {
      label: 'Deadline Focus',
      value: importantTasks.length,
      icon: Flame,
      tone: 'text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/60',
      onClick: () => navigateWithFilters({ hideCompleted: true }),
    },
    {
      label: 'Overdue',
      value: stats.overdueTasks,
      icon: AlertCircle,
      tone:
        stats.overdueTasks > 0
          ? 'text-rose-600 bg-rose-50 dark:text-rose-400 dark:bg-rose-950/60'
          : 'text-slate-600 bg-slate-100 dark:text-slate-300 dark:bg-slate-800',
      onClick: () => navigateWithFilters({ onlyOverdue: true }),
    },
    {
      label: 'Completed',
      value: stats.completedTasks,
      icon: CheckCircle2,
      tone: 'text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/60',
      onClick: () => navigateWithFilters({ status: 'Completed' }),
    },
    {
      label: "Today's Load",
      value: formatDuration(todayWorkload.activeEstimatedMinutes),
      icon: Clock,
      tone: 'text-indigo-600 bg-indigo-50 dark:text-indigo-400 dark:bg-indigo-950/60',
      onClick: () => openPlannerDate(todayStr),
    },
  ];

  return (
    <div className="pcc-dashboard flex flex-col gap-4">
      {/* Minimal Command Hero */}
      {isWidgetVisible('welcome') && (
        <section
          style={{ order: dashboardOrder('welcome') }}
          className="pcc-hero rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-6 py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-indigo-600 dark:text-indigo-400">
              ORBIT · YOUR DAY AT A GLANCE
            </span>
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {importantTasks.length === 0
                ? 'No approaching deadlines need attention.'
                : `${importantTasks.length} task${importantTasks.length === 1 ? '' : 's'} approaching a deadline`}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {stats.todaysFocusCount} in Today&apos;s Focus · {stats.overdueTasks} overdue ·{' '}
              {stats.completionPercentage}% overall completion
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setSummaryModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-xs font-medium hover:bg-amber-100/80 cursor-pointer"
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Daily Summary</span>
            </button>

            <button
              type="button"
              onClick={() => openCreateTaskModal()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Task</span>
            </button>
          </div>
        </section>
      )}

      {/* Clean 4-Card KPI Strip */}
      {isWidgetVisible('metrics') && (
        <section
          style={{ order: dashboardOrder('metrics') }}
          className="grid grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {statCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.label}
                type="button"
                onClick={card.onClick}
                className="text-left rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-5 py-4 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {card.label}
                  </span>
                  <span className={`p-1.5 rounded-lg ${card.tone}`}>
                    <Icon className="w-4 h-4" />
                  </span>
                </div>
                <div className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {card.value}
                </div>
              </button>
            );
          })}
        </section>
      )}

      {/* Primary Focus & Important Deadlines Split */}
      {isWidgetVisible('focus-upcoming') && (
        <div
          style={{ order: dashboardOrder('focus-upcoming') }}
          className="grid grid-cols-1 xl:grid-cols-12 gap-5"
        >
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
                    Pinned high-impact tasks for today
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFocusPickerOpen((v) => !v)}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  {focusPickerOpen ? 'Close' : '+ Pin Important'}
                </button>
              </div>
            </div>

            {focusPickerOpen && (
              <div className="px-5 py-3 bg-amber-50/50 dark:bg-amber-950/20 border-b border-amber-200/70 dark:border-amber-900/50">
                <div className="text-xs font-medium text-amber-900 dark:text-amber-200 mb-2">
                  Choose an approaching-deadline task for Today&apos;s Focus:
                </div>
                {nonFocusImportantCandidates.length === 0 ? (
                  <div className="text-xs text-slate-500">
                    No unpinned tasks with approaching deadlines.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {nonFocusImportantCandidates.map((t) => (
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
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    No tasks pinned to Today&apos;s Focus.
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Add a task, then pin it here when its deadline needs focus.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {focusTasks.map((task) => {
                    const isCompleted = task.status === 'Completed';
                    const overdue = isTaskOverdue(task);
                    const radar =
                      radarMap.get(task.id) ?? classifyTaskDeadline(task, settings.radarRules);

                    return (
                      <div
                        key={task.id}
                        className={`flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border transition-colors ${
                          isCompleted
                            ? 'bg-slate-50/70 border-slate-200/70 dark:bg-slate-800/30 dark:border-slate-800 opacity-70'
                            : 'bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleTaskCompletion(task.id)}
                            aria-label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
                            className={`shrink-0 cursor-pointer ${
                              isCompleted
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-slate-400 hover:text-indigo-600 dark:text-slate-500 dark:hover:text-indigo-400'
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
                              className={`text-left text-sm font-medium hover:text-indigo-600 dark:hover:text-indigo-400 truncate block w-full cursor-pointer ${
                                isCompleted
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {task.title}
                            </button>
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              <PriorityBadge priority={task.priority} />
                              <UrgencyBadge classification={radar.classification} />
                              {task.deadlineDate && (
                                <span
                                  className={`text-[11px] font-medium ${
                                    overdue
                                      ? 'text-rose-600 dark:text-rose-400'
                                      : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {formatRelativeDate(task.deadlineDate)}
                                  {task.deadlineTime && ` · ${formatTimeDisplay(task.deadlineTime)}`}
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

          {/* Important Deadlines */}
          <section className="xl:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Important Deadlines
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Overdue or approaching deadlines
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateWithFilters({ hideCompleted: true })}
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                <span>All tasks</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-4 flex-1">
              {importantUpcomingTasks.length === 0 ? (
                <div className="py-10 text-center">
                  <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                    No important upcoming deadlines.
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Routine tasks remain organized in My Tasks.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {importantUpcomingTasks.map((task) => {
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
                            className="text-slate-400 hover:text-indigo-600 dark:text-slate-500 dark:hover:text-indigo-400 shrink-0 cursor-pointer"
                          >
                            <Circle className="w-4 h-4" />
                          </button>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openTaskDetail(task.id)}
                              className="text-left text-sm font-medium text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 truncate block w-full cursor-pointer"
                            >
                              {task.title}
                            </button>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {task.priority} · {radar.classification}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0 ${
                            overdue
                              ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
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
        </div>
      )}

      {/* Compact Planner & Daily Goals Row */}
      {isWidgetVisible('planner') && (
        <section
          style={{ order: dashboardOrder('planner') }}
          className="grid grid-cols-1 xl:grid-cols-12 gap-5"
        >
          <div className="xl:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Today&apos;s Plan &amp; Deadlines
                </h3>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => openFocusMode()}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Focus Watch
                </button>
                <button
                  type="button"
                  onClick={() => openPlannerDate(todayStr)}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Open Planner →
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <WorkloadBadge classification={todayWorkload.classification} />
                <span className="text-slate-600 dark:text-slate-300 font-medium">
                  {formatDuration(todayWorkload.activeEstimatedMinutes)} /{' '}
                  {formatDuration(todayWorkload.capacityMinutes)}
                </span>
              </div>
              <span className="text-slate-500 dark:text-slate-400">
                {todayImportantTasks.length} deadline-driven planned
              </span>
            </div>

            {todayImportantTasks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No deadline-driven tasks planned for today.
              </p>
            ) : (
              <div className="space-y-1.5">
                {todayImportantTasks.slice(0, 3).map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => openTaskDetail(task.id)}
                    className="w-full flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-left border border-slate-100 dark:border-slate-800 hover:border-indigo-200 dark:hover:border-indigo-700 cursor-pointer"
                  >
                    <span className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                      {task.title}
                    </span>
                    <PriorityBadge priority={task.priority} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="xl:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Daily Goals &amp; Next 3 Days
              </h3>
              <button
                type="button"
                onClick={() => openPlannerDate(todayStr)}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                Manage
              </button>
            </div>

            {todayGoals.length > 0 && (
              <div className="space-y-2">
                {todayGoals.slice(0, 2).map(({ goal, current, target, percentage, achieved }) => (
                  <div key={goal.id} className="space-y-1">
                    <div className="flex justify-between gap-2 text-xs">
                      <span className="truncate text-slate-700 dark:text-slate-200">{goal.title}</span>
                      <span className={achieved ? 'text-emerald-600 font-semibold' : 'text-slate-500'}>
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

            <div className="grid grid-cols-3 gap-2 pt-1">
              {upcomingDays.map(({ date, workload }) => (
                <button
                  key={date}
                  type="button"
                  onClick={() => openPlannerDate(date)}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-2 text-left hover:border-indigo-300 dark:hover:border-indigo-700 cursor-pointer"
                >
                  <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    {formatRelativeDate(date)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {formatDuration(workload.activeEstimatedMinutes)}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Compact Urgent Radar */}
      {isWidgetVisible('radar') && urgentRadarSlice.length > 0 && (
        <section
          style={{ order: dashboardOrder('radar') }}
          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Radar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Urgent Radar
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('radar')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Open Radar →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {urgentRadarSlice.map((entry) => (
              <button
                key={entry.task.id}
                type="button"
                onClick={() => openTaskDetail(entry.task.id)}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-800 p-3 hover:border-indigo-300 dark:hover:border-indigo-700 space-y-1.5 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <UrgencyBadge classification={entry.classification} />
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    {formatCountdown(entry.remainingMinutes)}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {entry.task.title}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Minimal 7-Day Strip */}
      {isWidgetVisible('analytics') && (
        <section
          style={{ order: dashboardOrder('analytics') }}
          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 text-xs">
            <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">Last 7 days:</span>
            <span className="text-slate-600 dark:text-slate-300">
              {recentAnalytics.completed} completed · {recentAnalytics.completionPercentage}% rate
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActivePage('analytics')}
            className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
          >
            Analytics →
          </button>
        </section>
      )}

      {/* Minimal Projects Progress */}
      {isWidgetVisible('projects') && projectsWithMetrics.length > 0 && (
        <section
          style={{ order: dashboardOrder('projects') }}
          className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5"
        >
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Active Projects
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('projects')}
              className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Manage →
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            {projectsWithMetrics.slice(0, 3).map((proj) => (
              <button
                key={proj.id}
                type="button"
                onClick={() => {
                  setSelectedProjectId(proj.id);
                  setActivePage('projects');
                }}
                className="text-left rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {proj.name}
                  </span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {proj.progressPercentage}%
                  </span>
                </div>
                <div className="mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${proj.progressPercentage}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <DailySummaryModal open={summaryModalOpen} onClose={() => setSummaryModalOpen(false)} />
    </div>
  );
};
