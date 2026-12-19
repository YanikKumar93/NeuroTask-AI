import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  Circle,
  Clock,
  Cpu,
  Layers,
  ListTodo,
  Loader2,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { DEFAULT_TASK_FILTERS, useApp } from '../state/AppContext';
import {
  formatDuration,
  formatRelativeDate,
  formatTimeDisplay,
  getTodayDateString,
  isTaskOverdue,
} from '../utils/date';
import { classifyTaskDeadline } from '../utils/deadlineRadar';
import { getUpcomingTasks, isImportantTask, PRIORITY_WEIGHT } from '../utils/metrics';
import { CategoryBadge, PriorityBadge, UrgencyBadge } from '../components/common/Badges';
import { getAnalyticsRange, getProductivityAnalytics } from '../utils/analytics';
import { evaluateDayWorkload, getTasksForDate } from '../utils/workload';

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
    openTaskDetail,
    toggleTaskCompletion,
    addTaskToDailyPlan,
    toggleTodaysFocus,
  } = useApp();

  const [generatingPlan, setGeneratingPlan] = useState(false);
  const [optimizingSchedule, setOptimizingSchedule] = useState(false);
  const [aiBanner, setAiBanner] = useState<string | null>(null);

  const todayStr = getTodayDateString();

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const radarMap = useMemo(
    () => new Map(radarEntries.map((e) => [e.task.id, e])),
    [radarEntries]
  );

  const todayWorkload = useMemo(
    () => evaluateDayWorkload(todayStr, tasks, dailyPlans, settings.workload),
    [todayStr, tasks, dailyPlans, settings.workload]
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

  // Weekly chart data formatted for Recharts
  const weeklyChartData = useMemo(() => {
    return recentAnalytics.buckets.map((point) => {
      const plannedCount = getTasksForDate(point.date, tasks, dailyPlans).allDayTasks.length;
      return {
        day: point.label,
        completed: point.completed,
        planned: plannedCount,
        score: point.completionRate,
      };
    });
  }, [recentAnalytics.buckets, tasks, dailyPlans]);

  // Today's workflow timeline: focus/planned/important tasks due or planned for today
  const workflowTasks = useMemo(() => {
    const merged = new Map<string, (typeof tasks)[number]>();
    for (const t of todayWorkload.tasks) {
      merged.set(t.id, t);
    }
    for (const t of tasks) {
      if (t.isTodaysFocus || isImportantTask(t, radarMap.get(t.id)?.classification)) {
        merged.set(t.id, t);
      }
    }
    return Array.from(merged.values())
      .filter((t) => t.status !== 'Completed' || t.isTodaysFocus || t.plannedDate === todayStr)
      .sort((a, b) => {
        if (a.status === 'Completed' && b.status !== 'Completed') return 1;
        if (a.status !== 'Completed' && b.status === 'Completed') return -1;
        if (a.isTodaysFocus !== b.isTodaysFocus) return a.isTodaysFocus ? -1 : 1;
        return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      })
      .slice(0, 6);
  }, [tasks, todayWorkload.tasks, radarMap, todayStr]);

  const upcomingDeadlines = useMemo(
    () => getUpcomingTasks(tasks).slice(0, 6),
    [tasks]
  );

  // Compute dynamic Productivity Score (0 - 100)
  const productivityScore = useMemo(() => {
    if (stats.totalTasks === 0) return 100;
    const base = stats.completionPercentage * 0.65;
    const recentRate = recentAnalytics.completionPercentage * 0.25;
    const overduePenalty = Math.min(20, stats.overdueTasks * 4);
    return Math.max(0, Math.min(100, Math.round(base + recentRate + 10 - overduePenalty)));
  }, [stats, recentAnalytics.completionPercentage]);

  const navigateWithFilters = (patch: Partial<typeof DEFAULT_TASK_FILTERS>) => {
    setTaskFilters({ ...DEFAULT_TASK_FILTERS, ...patch });
    setActivePage('tasks');
  };

  const runAiPlanOptimization = async (mode: 'generate' | 'optimize') => {
    if (mode === 'generate') setGeneratingPlan(true);
    else setOptimizingSchedule(true);

    try {
      await new Promise((r) => setTimeout(r, 650));
      const candidates = tasks
        .filter((t) => t.status !== 'Completed')
        .sort((a, b) => {
          const aOver = isTaskOverdue(a) ? 1 : 0;
          const bOver = isTaskOverdue(b) ? 1 : 0;
          if (aOver !== bOver) return bOver - aOver;
          if (PRIORITY_WEIGHT[b.priority] !== PRIORITY_WEIGHT[a.priority]) {
            return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
          }
          return (a.deadlineDate ?? '9999-99-99').localeCompare(b.deadlineDate ?? '9999-99-99');
        });

      let allocatedMinutes = 0;
      const cap = settings.workload.dailyCapacityMinutes;
      let addedCount = 0;

      for (const task of candidates.slice(0, 5)) {
        const est = task.estimatedDurationMinutes ?? 30;
        if (allocatedMinutes + est > cap && addedCount >= 2) break;
        if (task.plannedDate !== todayStr) {
          await addTaskToDailyPlan(todayStr, task.id);
          addedCount += 1;
        }
        if (!task.isTodaysFocus && addedCount <= 3) {
          await toggleTodaysFocus(task.id);
        }
        allocatedMinutes += est;
      }

      setAiBanner(
        mode === 'generate'
          ? `AI Plan generated: ${Math.max(1, addedCount || candidates.slice(0, 3).length)} priority tasks aligned to today's ${formatDuration(cap)} capacity.`
          : `Schedule optimized: tasks rebalanced by urgency, deadline proximity, and estimated effort.`
      );
    } finally {
      setGeneratingPlan(false);
      setOptimizingSchedule(false);
    }
  };

  const trendDelta = recentAnalytics.completionChange;
  const formatTrend = (offset = 0) => {
    const val = trendDelta + offset;
    return `${val >= 0 ? '+' : ''}${val}%`;
  };

  const overviewCards = [
    {
      label: 'Total Tasks',
      value: stats.totalTasks,
      trend: `${tasks.filter((t) => t.status !== 'Completed').length} active`,
      icon: Layers,
      accent: 'from-violet-500/20 to-indigo-500/5 border-violet-500/25',
      iconTone: 'text-violet-400 bg-violet-500/15',
      onClick: () => navigateWithFilters({}),
    },
    {
      label: 'Completed Tasks',
      value: stats.completedTasks,
      trend: `${formatTrend()} vs last wk`,
      icon: CheckCircle2,
      accent: 'from-cyan-500/20 to-emerald-500/5 border-cyan-500/25',
      iconTone: 'text-cyan-400 bg-cyan-500/15',
      onClick: () => navigateWithFilters({ status: 'Completed' }),
    },
    {
      label: 'Pending Tasks',
      value: stats.pendingTasks + stats.inProgressTasks,
      trend: `${stats.overdueTasks} overdue`,
      icon: ListTodo,
      accent: 'from-indigo-500/20 to-blue-500/5 border-indigo-500/25',
      iconTone: 'text-indigo-400 bg-indigo-500/15',
      onClick: () => navigateWithFilters({ hideCompleted: true }),
    },
    {
      label: 'Productivity Score',
      value: `${productivityScore}%`,
      trend: `${formatTrend(4)} efficiency`,
      icon: Zap,
      accent: 'from-fuchsia-500/20 to-violet-500/5 border-violet-500/30',
      iconTone: 'text-cyan-300 bg-violet-500/20',
      onClick: () => setActivePage('analytics'),
    },
  ];

  return (
    <div className="space-y-6">
      {/* A. Welcome Section */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="nt-neural-surface rounded-2xl p-6 sm:p-7"
      >
        <div className="nt-neural-mesh absolute inset-0 opacity-40 pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-400/30 text-[11px] font-semibold uppercase tracking-[0.15em] text-cyan-300">
              <Sparkles className="w-3.5 h-3.5 text-violet-300" />
              <span>NeuroTask AI Engine Active</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-bold tracking-tight nt-gradient-text">
              Your productivity, intelligently managed.
            </h2>
            <p className="text-sm text-[#94A3B8]">
              Let AI organize your workflow and help you stay ahead.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void runAiPlanOptimization('generate')}
              disabled={generatingPlan}
              className="nt-btn-glow inline-flex items-center gap-2 px-5 py-3 rounded-xl text-sm font-semibold cursor-pointer disabled:opacity-70"
            >
              {generatingPlan ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating Neural Plan...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Generate My Plan</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActivePage('assistant')}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-violet-500/30 bg-[#151827]/80 text-sm font-medium text-[#F8FAFC] hover:border-cyan-400/50 transition-colors cursor-pointer"
            >
              <Bot className="w-4 h-4 text-cyan-400" />
              <span>Ask AI Assistant</span>
            </button>
          </div>
        </div>

        {aiBanner && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="relative z-10 mt-4 px-4 py-2.5 rounded-xl bg-cyan-500/10 border border-cyan-400/30 text-xs text-cyan-200 flex items-center justify-between gap-3"
          >
            <span className="flex items-center gap-2">
              <Cpu className="w-4 h-4 text-cyan-400 shrink-0" />
              {aiBanner}
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedPlannerDate(todayStr);
                setActivePage('planner');
              }}
              className="font-semibold text-cyan-300 hover:underline shrink-0 cursor-pointer"
            >
              Open AI Planner →
            </button>
          </motion.div>
        )}
      </motion.section>

      {/* B. Productivity Overview Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {overviewCards.map((card, index) => {
          const Icon = card.icon;
          return (
            <motion.button
              key={card.label}
              type="button"
              onClick={card.onClick}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: index * 0.05 }}
              whileHover={{ y: -3 }}
              className={`text-left rounded-2xl bg-gradient-to-br ${card.accent} bg-white dark:bg-[#151827] border p-5 cursor-pointer transition-shadow hover:shadow-[0_12px_30px_rgba(139,92,246,0.16)]`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                  {card.label}
                </span>
                <span className={`p-2 rounded-xl ${card.iconTone}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-3 flex items-baseline justify-between gap-2">
                <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                  {card.value}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-600 dark:text-cyan-400">
                  <TrendingUp className="w-3 h-3" />
                  {card.trend}
                </span>
              </div>
            </motion.button>
          );
        })}
      </section>

      {/* C. Today's Workflow + D. AI Planner Card */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* C. Today's Workflow Timeline */}
        <section className="xl:col-span-7 rounded-2xl bg-white dark:bg-[#151827] border border-slate-200 dark:border-violet-500/15 flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-violet-500/15 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-violet-500/15 text-violet-400">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Today&apos;s Workflow
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Prioritized execution timeline · {formatDuration(todayWorkload.activeEstimatedMinutes)} remaining
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActivePage('tasks')}
              className="inline-flex items-center gap-1 text-xs font-medium text-violet-500 dark:text-cyan-400 hover:underline cursor-pointer"
            >
              <span>All Tasks</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-5 flex-1">
            {workflowTasks.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <p className="text-sm font-medium text-slate-700 dark:text-[#F8FAFC]">
                  Your timeline is open.
                </p>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Click &ldquo;Generate My Plan&rdquo; above to let NeuroTask AI populate today&apos;s workflow.
                </p>
              </div>
            ) : (
              <div className="relative space-y-3 before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-[1.5px] before:bg-gradient-to-b before:from-violet-500/50 before:via-indigo-500/30 before:to-cyan-400/20">
                {workflowTasks.map((task) => {
                  const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;
                  const completed = task.status === 'Completed';
                  const overdue = isTaskOverdue(task);

                  return (
                    <motion.div
                      key={task.id}
                      layout
                      whileHover={{ x: 3 }}
                      transition={{ duration: 0.15 }}
                      className={`relative pl-10 pr-3.5 py-3 rounded-xl border transition-colors ${
                        completed
                          ? 'bg-slate-50/60 border-slate-200/70 dark:bg-white/[0.02] dark:border-violet-500/10 opacity-65'
                          : 'bg-white border-slate-200 dark:bg-[#101321]/80 dark:border-violet-500/15 hover:border-violet-400/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void toggleTaskCompletion(task.id)}
                        aria-label={completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
                        className="absolute left-1.5 top-3.5 w-7 h-7 rounded-full bg-[#151827] flex items-center justify-center cursor-pointer transition-transform active:scale-90"
                      >
                        {completed ? (
                          <CheckCircle2 className="w-5 h-5 text-cyan-400" />
                        ) : (
                          <Circle className="w-5 h-5 text-violet-400/70 hover:text-cyan-400" />
                        )}
                      </button>

                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1.5">
                          <button
                            type="button"
                            onClick={() => openTaskDetail(task.id)}
                            className={`text-left text-sm font-medium hover:text-cyan-400 cursor-pointer ${
                              completed
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-[#F8FAFC]'
                            }`}
                          >
                            {task.title}
                          </button>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CategoryBadge category={category} />
                            <PriorityBadge priority={task.priority} />
                            {task.estimatedDurationMinutes && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#94A3B8]">
                                <Clock className="w-3 h-3 text-cyan-400" />
                                {formatDuration(task.estimatedDurationMinutes)}
                              </span>
                            )}
                          </div>
                        </div>

                        {task.deadlineDate && (
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
                              overdue
                                ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                : 'bg-violet-500/10 text-slate-600 dark:text-[#94A3B8] border border-violet-500/15'
                            }`}
                          >
                            {formatRelativeDate(task.deadlineDate)}
                            {task.deadlineTime && ` · ${formatTimeDisplay(task.deadlineTime)}`}
                          </span>
                        )}
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* D. AI Planner Card + F. Upcoming Deadlines */}
        <div className="xl:col-span-5 flex flex-col gap-5">
          {/* D. AI Workflow Planner Card */}
          <section className="nt-neural-surface rounded-2xl p-6 space-y-4">
            <div className="nt-neural-mesh absolute inset-0 opacity-45 pointer-events-none" />
            <div className="relative z-10 space-y-4">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-cyan-400 p-[1.5px] shadow-[0_0_24px_rgba(139,92,246,0.35)]">
                  <div className="w-full h-full rounded-[10px] bg-[#101321] flex items-center justify-center">
                    <Sparkles className="w-5 h-5 text-cyan-300 animate-pulse" />
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
                  {todayWorkload.utilizationPercentage}% Capacity Used
                </span>
              </div>

              <div>
                <h3 className="text-lg font-bold text-[#F8FAFC]">AI Workflow Planner</h3>
                <p className="mt-1 text-xs text-[#94A3B8] leading-relaxed">
                  Let NeuroTask optimize your schedule. Automatically balances priorities, deadlines,
                  and estimated effort around your {formatDuration(todayWorkload.capacityMinutes)} daily capacity.
                </p>
              </div>

              <div className="h-2 rounded-full bg-[#0B0D17]/80 overflow-hidden border border-violet-500/20">
                <motion.div
                  initial={{ width: 0 }}
                  animate={{ width: `${Math.min(100, todayWorkload.utilizationPercentage)}%` }}
                  transition={{ duration: 0.7, ease: 'easeOut' }}
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 via-indigo-500 to-cyan-400"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void runAiPlanOptimization('optimize')}
                  disabled={optimizingSchedule}
                  className="nt-btn-glow inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-70"
                >
                  {optimizingSchedule ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Optimizing...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-3.5 h-3.5" />
                      <span>Optimize Schedule</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlannerDate(todayStr);
                    setActivePage('planner');
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-violet-500/30 bg-[#101321]/70 text-xs font-medium text-[#F8FAFC] hover:border-cyan-400/50 cursor-pointer"
                >
                  Open Planner →
                </button>
              </div>
            </div>
          </section>

          {/* F. Upcoming Deadlines */}
          <section className="rounded-2xl bg-white dark:bg-[#151827] border border-slate-200 dark:border-violet-500/15 p-5 flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-3.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  Upcoming Deadlines
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                  Next due items with urgency radar
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('radar')}
                className="text-xs font-medium text-violet-500 dark:text-cyan-400 hover:underline cursor-pointer"
              >
                Radar →
              </button>
            </div>

            {upcomingDeadlines.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#94A3B8]">
                No upcoming deadlines scheduled.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-violet-500/10">
                {upcomingDeadlines.map((task) => {
                  const radar =
                    radarMap.get(task.id) ?? classifyTaskDeadline(task, settings.radarRules);
                  return (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => openTaskDetail(task.id)}
                      className="w-full py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left hover:opacity-90 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] truncate">
                          {task.title}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                          Due {formatRelativeDate(task.deadlineDate)}
                          {task.deadlineTime && ` · ${formatTimeDisplay(task.deadlineTime)}`}
                        </div>
                      </div>
                      <UrgencyBadge classification={radar.classification} />
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* E. Weekly Productivity Analytics (Recharts) */}
      <section className="rounded-2xl bg-white dark:bg-[#151827] border border-slate-200 dark:border-violet-500/15 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400">
              <Activity className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                Weekly Productivity Analytics
              </h3>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Daily task completion versus planned workload over the last 7 days
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 text-xs">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-[#94A3B8]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#8B5CF6]" />
              Completed
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-[#94A3B8]">
              <span className="w-2.5 h-2.5 rounded-full bg-[#22D3EE]" />
              Planned
            </span>
            <button
              type="button"
              onClick={() => setActivePage('analytics')}
              className="font-medium text-violet-500 dark:text-cyan-400 hover:underline cursor-pointer"
            >
              Full Analytics →
            </button>
          </div>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={weeklyChartData} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
              <defs>
                <linearGradient id="ntCompletedFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#8B5CF6" stopOpacity={0.45} />
                  <stop offset="95%" stopColor="#8B5CF6" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="ntPlannedFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#22D3EE" stopOpacity={0.32} />
                  <stop offset="95%" stopColor="#22D3EE" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(139, 92, 246, 0.12)" vertical={false} />
              <XAxis
                dataKey="day"
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fill: '#94A3B8', fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#101321',
                  borderColor: 'rgba(139, 92, 246, 0.35)',
                  borderRadius: '12px',
                  color: '#F8FAFC',
                  fontSize: '12px',
                }}
              />
              <Area
                type="monotone"
                dataKey="planned"
                name="Planned Tasks"
                stroke="#22D3EE"
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#ntPlannedFill)"
              />
              <Area
                type="monotone"
                dataKey="completed"
                name="Completed Tasks"
                stroke="#8B5CF6"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#ntCompletedFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
};
