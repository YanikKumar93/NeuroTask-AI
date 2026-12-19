import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bot,
  CalendarClock,
  CheckCircle2,
  Cpu,
  Layers,
  ListTodo,
  Loader2,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  AIPlannerCard,
  DeadlineCard,
  ProductivityChart,
  StatCard,
  TaskCard,
} from '../components/dashboard/DashboardWidgets';
import { DEFAULT_TASK_FILTERS, useApp } from '../state/AppContext';
import {
  formatDuration,
  getTodayDateString,
  isTaskOverdue,
} from '../utils/date';
import { classifyTaskDeadline } from '../utils/deadlineRadar';
import { getUpcomingTasks, isImportantTask, PRIORITY_WEIGHT } from '../utils/metrics';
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
            <p className="text-sm text-[#A7B0AC]">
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
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-violet-500/30 bg-[#1A2823]/80 text-sm font-medium text-[#F1F5F2] hover:border-cyan-400/50 transition-colors cursor-pointer"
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
        {overviewCards.map((card, index) => (
          <StatCard key={card.label} {...card} index={index} />
        ))}
      </section>

      {/* C. Today's Workflow + D. AI Planner Card */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* C. Today's Workflow Timeline */}
        <section className="xl:col-span-7 rounded-2xl bg-white dark:bg-[#1A2823] border border-slate-200 dark:border-violet-500/15 flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-violet-500/15 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-violet-500/15 text-violet-400">
                <CalendarClock className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F2]">
                  Today&apos;s Workflow
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#A7B0AC]">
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
                <p className="text-sm font-medium text-slate-700 dark:text-[#F1F5F2]">
                  Your timeline is open.
                </p>
                <p className="text-xs text-slate-500 dark:text-[#A7B0AC]">
                  Click &ldquo;Generate My Plan&rdquo; above to let NeuroTask AI populate today&apos;s workflow.
                </p>
              </div>
            ) : (
              <div className="relative space-y-3 before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-[1.5px] before:bg-gradient-to-b before:from-violet-500/50 before:via-indigo-500/30 before:to-cyan-400/20">
                {workflowTasks.map((task) => {
                  const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;

                  return (
                    <TaskCard
                      key={task.id}
                      task={task}
                      category={category}
                      onToggleCompletion={() => void toggleTaskCompletion(task.id)}
                      onOpen={() => openTaskDetail(task.id)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* D. AI Planner Card + F. Upcoming Deadlines */}
        <div className="xl:col-span-5 flex flex-col gap-5">
          {/* D. AI Workflow Planner Card */}
            <AIPlannerCard
              utilizationPercentage={todayWorkload.utilizationPercentage}
              capacityMinutes={todayWorkload.capacityMinutes}
              optimizing={optimizingSchedule}
              onOptimize={() => void runAiPlanOptimization('optimize')}
              onOpenPlanner={() => {
                setSelectedPlannerDate(todayStr);
                setActivePage('planner');
              }}
            />

          {/* F. Upcoming Deadlines */}
          <section className="rounded-2xl bg-white dark:bg-[#1A2823] border border-slate-200 dark:border-violet-500/15 p-5 flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-3.5">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F2]">
                  Upcoming Deadlines
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#A7B0AC]">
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
              <p className="py-8 text-center text-xs text-[#A7B0AC]">
                No upcoming deadlines scheduled.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-violet-500/10">
                {upcomingDeadlines.map((task) => {
                  const radar =
                    radarMap.get(task.id) ?? classifyTaskDeadline(task, settings.radarRules);
                  return (
                    <DeadlineCard
                      key={task.id}
                      task={task}
                      classification={radar.classification}
                      onOpen={() => openTaskDetail(task.id)}
                    />
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* E. Weekly Productivity Analytics (Recharts) */}
      <ProductivityChart
        data={weeklyChartData}
        onOpenAnalytics={() => setActivePage('analytics')}
      />
    </div>
  );
};
