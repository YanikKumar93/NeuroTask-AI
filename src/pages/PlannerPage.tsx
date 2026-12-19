import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { DailyGoalType, Priority, TaskStatus } from '../types/domain';
import {
  addDaysToDateString,
  formatDuration,
  formatRelativeDate,
  formatTimeDisplay,
  getTodayDateString,
  isTaskOverdue,
} from '../utils/date';
import { computeDailyGoalsProgress, evaluateDayWorkload } from '../utils/workload';
import { getWeekDates } from '../utils/calendar';
import { CategoryBadge, PriorityBadge, WorkloadBadge } from '../components/common/Badges';
import { AIScheduleGenerator } from '../components/ai/AIScheduleGenerator';
import { WhatIfPlanner } from '../components/ai/WhatIfPlanner';

const STATUSES: TaskStatus[] = ['Not Started', 'In Progress', 'Completed', 'On Hold'];

export const PlannerPage: React.FC = () => {
  const {
    tasks,
    categories,
    dailyPlans,
    settings,
    selectedPlannerDate,
    setSelectedPlannerDate,
    updateSettings,
    openCreateTaskModal,
    openTaskDetail,
    openRescheduleModal,
    toggleTaskCompletion,
    toggleTodaysFocus,
    updateTask,
    addTaskToDailyPlan,
    removeTaskFromDailyPlan,
    updateDailyPlanNotes,
    addDailyGoal,
    removeDailyGoal,
  } = useApp();

  const [assistantTab, setAssistantTab] = useState<'deadlines' | 'unfinished'>('deadlines');
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const [goalType, setGoalType] = useState<DailyGoalType>('complete_count');
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTargetCount, setGoalTargetCount] = useState(String(settings.planner.dailyGoalTarget));
  const [goalPriority, setGoalPriority] = useState<Priority>('High');
  const [goalTaskIds, setGoalTaskIds] = useState<string[]>([]);
  const [notesDraft, setNotesDraft] = useState('');
  const [capacityEditorOpen, setCapacityEditorOpen] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const currentPlan = useMemo(
    () => dailyPlans.find((p) => p.date === selectedPlannerDate),
    [dailyPlans, selectedPlannerDate]
  );

  useEffect(() => {
    setNotesDraft(currentPlan?.notes ?? '');
  }, [currentPlan?.notes, selectedPlannerDate]);

  const dayWorkload = useMemo(
    () =>
      evaluateDayWorkload(
        selectedPlannerDate,
        tasks,
        dailyPlans,
        settings.workload
      ),
    [selectedPlannerDate, tasks, dailyPlans, settings.workload]
  );

  const dayTaskIdSet = useMemo(
    () => new Set(dayWorkload.tasks.map((t) => t.id)),
    [dayWorkload.tasks]
  );

  const goalProgressList = useMemo(
    () => computeDailyGoalsProgress(currentPlan, dayWorkload.tasks),
    [currentPlan, dayWorkload.tasks]
  );
  const weekDays = useMemo(
    () => getWeekDates(selectedPlannerDate, settings.planner.weekStartDay),
    [selectedPlannerDate, settings.planner.weekStartDay]
  );

  const focusTasksOnDay = useMemo(
    () => dayWorkload.tasks.filter((t) => t.isTodaysFocus),
    [dayWorkload.tasks]
  );

  // Assistant candidates: deadlines not yet planned onto this date
  const deadlineCandidates = useMemo(() => {
    const horizonEnd = addDaysToDateString(selectedPlannerDate, 7);
    return tasks
      .filter(
        (t) =>
          t.status !== 'Completed' &&
          !dayTaskIdSet.has(t.id) &&
          Boolean(t.deadlineDate) &&
          t.deadlineDate! <= horizonEnd
      )
      .sort((a, b) => (a.deadlineDate ?? '').localeCompare(b.deadlineDate ?? ''));
  }, [tasks, dayTaskIdSet, selectedPlannerDate]);

  // Assistant candidates: unfinished tasks not in this day's plan
  const unfinishedCandidates = useMemo(() => {
    return tasks
      .filter((t) => t.status !== 'Completed' && !dayTaskIdSet.has(t.id))
      .sort((a, b) => {
        const aDate = a.deadlineDate ?? '9999-99-99';
        const bDate = b.deadlineDate ?? '9999-99-99';
        return aDate.localeCompare(bDate);
      });
  }, [tasks, dayTaskIdSet]);

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (goalType === 'complete_tasks' && goalTaskIds.length === 0) return;
    const fallbackTitle =
      goalType === 'complete_count'
        ? `Complete ${goalTargetCount || 3} tasks`
        : goalType === 'complete_priority'
          ? `Complete ${goalPriority} priority tasks`
          : `Complete ${goalTaskIds.length} selected tasks`;

    await addDailyGoal(selectedPlannerDate, {
      type: goalType,
      title: goalTitle.trim() || fallbackTitle,
      targetCount: goalType === 'complete_count'
        ? Math.max(1, Number(goalTargetCount) || settings.planner.dailyGoalTarget)
        : undefined,
      targetPriority: goalType === 'complete_priority' ? goalPriority : undefined,
      targetTaskIds: goalType === 'complete_tasks' ? goalTaskIds : undefined,
    });

    setGoalTitle('');
    setGoalTaskIds([]);
    setGoalFormOpen(false);
  };

  const updateWorkloadThreshold = (
    field: 'lightMaxRatio' | 'moderateMaxRatio' | 'heavyMaxRatio',
    percentage: number
  ) => {
    if (!Number.isFinite(percentage) || percentage <= 0) return;
    const ratio = Math.min(5, percentage / 100);
    const workload = { ...settings.workload };

    if (field === 'lightMaxRatio') {
      workload.lightMaxRatio = Math.min(ratio, workload.moderateMaxRatio);
    } else if (field === 'moderateMaxRatio') {
      workload.moderateMaxRatio = Math.max(
        workload.lightMaxRatio,
        Math.min(ratio, workload.heavyMaxRatio)
      );
    } else {
      workload.heavyMaxRatio = Math.max(ratio, workload.moderateMaxRatio);
    }

    void updateSettings({ workload });
  };

  const todayStr = getTodayDateString();

  return (
    <div className="space-y-6">
      <AIScheduleGenerator />
      <WhatIfPlanner />
      {settings.planner.preferredPlannerView === 'week' && (
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
          <h2 className="text-sm font-semibold">Week overview</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-7">
            {weekDays.map((day) => {
              const workload = evaluateDayWorkload(day.dateStr, tasks, dailyPlans, settings.workload);
              return (
                <button
                  key={day.dateStr}
                  type="button"
                  onClick={() => setSelectedPlannerDate(day.dateStr)}
                  className={`rounded-lg border p-3 text-left hover:border-indigo-400 ${
                    day.dateStr === selectedPlannerDate ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30' : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="text-xs text-slate-500">{new Date(`${day.dateStr}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short' })}</div>
                  <div className="mt-1 text-sm font-medium">{day.dateStr.slice(5)}</div>
                  <div className="mt-2 text-xs">{workload.completedTasks.length} done · {workload.activeTasks.length} open</div>
                  <div className="mt-1 text-[11px] text-slate-500">{formatDuration(workload.activeEstimatedMinutes)} planned</div>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {/* Step 1: Date Selector & Workflow Header */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
            <button
              type="button"
              onClick={() => setSelectedPlannerDate(addDaysToDateString(selectedPlannerDate, settings.planner.preferredPlannerView === 'week' ? -7 : -1))}
              aria-label="Previous day"
              className="p-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSelectedPlannerDate(todayStr)}
              className="px-3 py-1.5 text-xs font-semibold border-x border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setSelectedPlannerDate(addDaysToDateString(selectedPlannerDate, settings.planner.preferredPlannerView === 'week' ? 7 : 1))}
              aria-label="Next day"
              className="p-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <input
            type="date"
            value={selectedPlannerDate}
            onChange={(e) => e.target.value && setSelectedPlannerDate(e.target.value)}
            aria-label="Select planner date"
            className="px-3 py-1.5 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
          />

          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Daily Plan — {formatRelativeDate(selectedPlannerDate)} ({selectedPlannerDate})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {dayWorkload.plannedTasks.length} planned • {dayWorkload.dueTasks.length} due on date •{' '}
              {focusTasksOnDay.length} Today&apos;s Focus • {dayWorkload.completedTasks.length} completed
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCapacityEditorOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Capacity ({formatDuration(settings.workload.dailyCapacityMinutes)})</span>
          </button>

          <button
            type="button"
            onClick={() =>
              openCreateTaskModal({
                plannedDate: selectedPlannerDate,
              })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Task for Day</span>
          </button>
        </div>
      </section>

      {/* Inline Capacity Config */}
      {capacityEditorOpen && (
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              Daily Sustainable Workload Capacity:
            </span>{' '}
            Used to classify days into Light, Moderate, Heavy, and Overloaded based on estimated duration.
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="number"
              min={30}
              max={960}
              step={30}
              value={settings.workload.dailyCapacityMinutes}
              onChange={(e) =>
                updateSettings({
                  workload: {
                    ...settings.workload,
                    dailyCapacityMinutes: Math.min(
                      960,
                      Math.max(30, Number(e.target.value) || 240)
                    ),
                  },
                })
              }
              aria-label="Daily capacity minutes"
              className="w-24 px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            />
            <span className="text-xs text-slate-500">
              mins ({formatDuration(settings.workload.dailyCapacityMinutes)})
            </span>
            {(
              [
                ['Light up to', 'lightMaxRatio'],
                ['Moderate up to', 'moderateMaxRatio'],
                ['Heavy up to', 'heavyMaxRatio'],
              ] as const
            ).map(([label, field]) => (
              <label key={field} className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                {label}
                <input
                  type="number"
                  min={1}
                  max={500}
                  step={5}
                  value={Math.round(settings.workload[field] * 100)}
                  onChange={(e) => updateWorkloadThreshold(field, Number(e.target.value))}
                  aria-label={`${label} workload capacity percentage`}
                  className="w-16 px-2 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                %
              </label>
            ))}
          </div>
        </section>
      )}

      {/* Workload & Stats Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Workload Card */}
        <div className="lg:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Estimated Workload vs. Capacity
              </h3>
            </div>
            <WorkloadBadge classification={dayWorkload.classification} />
          </div>

          <div className="flex items-baseline justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              Remaining Active Load:{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {formatDuration(dayWorkload.activeEstimatedMinutes)}
              </strong>{' '}
              ({dayWorkload.activeTasks.length} pending) • Completed:{' '}
              {formatDuration(dayWorkload.completedMinutes)} ({dayWorkload.completedTasks.length})
            </span>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {dayWorkload.utilizationPercentage}% of {formatDuration(dayWorkload.capacityMinutes)}
            </span>
          </div>

          <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                dayWorkload.classification === 'Overloaded'
                  ? 'bg-rose-600'
                  : dayWorkload.classification === 'Heavy'
                    ? 'bg-amber-500'
                    : dayWorkload.classification === 'Moderate'
                      ? 'bg-sky-500'
                      : 'bg-emerald-500'
              }`}
              style={{ width: `${Math.min(100, dayWorkload.utilizationPercentage)}%` }}
            />
          </div>

          {dayWorkload.advisories.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {dayWorkload.advisories.map((adv) => (
                <span
                  key={adv}
                  className="px-2 py-0.5 rounded-md text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  {adv}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Daily Goals Card */}
        <div className="lg:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Daily Goals ({goalProgressList.filter((g) => g.achieved).length}/{goalProgressList.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setGoalFormOpen((v) => !v)}
              className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {goalFormOpen ? 'Cancel' : '+ Add Goal'}
            </button>
          </div>

          {goalFormOpen && (
            <form
              onSubmit={handleCreateGoal}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={goalType}
                  onChange={(e) => setGoalType(e.target.value as DailyGoalType)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="complete_count">Complete N Tasks</option>
                  <option value="complete_priority">Complete Priority Tasks</option>
                  <option value="complete_tasks">Complete Selected Tasks</option>
                </select>

                {goalType === 'complete_count' && (
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={goalTargetCount}
                    onChange={(e) => setGoalTargetCount(e.target.value)}
                    placeholder="Target count"
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                )}

                {goalType === 'complete_priority' && (
                  <select
                    value={goalPriority}
                    onChange={(e) => setGoalPriority(e.target.value as Priority)}
                    className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  >
                    {settings.tasks.priorityOrder.map((p) => (
                      <option key={p} value={p}>
                        {p} Priority
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {goalType === 'complete_tasks' && (
                <div className="max-h-28 overflow-y-auto space-y-1 border border-slate-200 dark:border-slate-700 rounded-lg p-2 bg-white dark:bg-slate-900">
                  {dayWorkload.tasks.length === 0 ? (
                    <span className="text-[11px] text-slate-400">Add tasks to this day&apos;s plan first.</span>
                  ) : (
                    dayWorkload.tasks.map((t) => (
                      <label key={t.id} className="flex items-center gap-2 text-xs cursor-pointer">
                        <input
                          type="checkbox"
                          checked={goalTaskIds.includes(t.id)}
                          onChange={(e) =>
                            setGoalTaskIds((prev) =>
                              e.target.checked ? [...prev, t.id] : prev.filter((id) => id !== t.id)
                            )
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span className="truncate">{t.title}</span>
                      </label>
                    ))
                  )}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  type="text"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="Optional custom goal label..."
                  className="flex-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                />
                <button
                  type="submit"
                  disabled={goalType === 'complete_tasks' && goalTaskIds.length === 0}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  Save Goal
                </button>
              </div>
            </form>
          )}

          {goalProgressList.length === 0 ? (
            <p className="text-xs text-slate-500">
              No goals set for {formatRelativeDate(selectedPlannerDate)}.
            </p>
          ) : (
            <div className="space-y-2.5">
              {goalProgressList.map(({ goal, current, target, percentage, achieved }) => (
                <div key={goal.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-medium truncate ${
                        achieved
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {achieved ? '✓ ' : ''}
                      {goal.title}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-slate-500">
                        {current}/{target} ({percentage}%)
                      </span>
                      <button
                        type="button"
                        onClick={() => void removeDailyGoal(selectedPlannerDate, goal.id)}
                        aria-label={`Remove goal ${goal.title}`}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        achieved ? 'bg-emerald-500' : 'bg-indigo-600'
                      }`}
                      style={{ width: `${percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Main Split: Day's Planned Tasks + Planning Assistant (Deadlines & Unfinished Tasks) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Day Plan Workspace */}
        <section className="xl:col-span-7 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Planned &amp; Due Tasks for {formatRelativeDate(selectedPlannerDate)} ({dayWorkload.tasks.length})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Adjust priorities, toggle Today&apos;s Focus, track completion, or reschedule.
              </p>
            </div>
          </div>

          <div className="p-4 flex-1 space-y-2.5">
            {dayWorkload.tasks.length === 0 ? (
              <div className="py-12 text-center space-y-2">
                <Calendar className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  No tasks planned or due on {formatRelativeDate(selectedPlannerDate)}.
                </p>
                <p className="text-xs text-slate-400">
                  Add tasks from Deadlines or Unfinished Backlog on the right, or create a new task.
                </p>
              </div>
            ) : (
              dayWorkload.tasks.map((task) => {
                const isCompleted = task.status === 'Completed';
                const isPlanned =
                  task.plannedDate === selectedPlannerDate ||
                  Boolean(currentPlan?.taskIds.includes(task.id));
                const isDue = task.deadlineDate === selectedPlannerDate;
                const overdue = isTaskOverdue(task);
                const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;

                return (
                  <div
                    key={task.id}
                    className={`p-3.5 rounded-xl border space-y-2.5 transition-colors ${
                      isCompleted
                        ? 'bg-slate-50/70 border-slate-200/70 dark:bg-slate-800/30 dark:border-slate-800 opacity-75'
                        : 'bg-white border-slate-200 dark:bg-slate-900 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => void toggleTaskCompletion(task.id)}
                          aria-label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
                          className={`mt-0.5 shrink-0 cursor-pointer ${
                            isCompleted
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-300 hover:text-indigo-600 dark:text-slate-600'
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
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {task.title}
                          </button>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {isPlanned && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                                Planned
                              </span>
                            )}
                            {isDue && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                                Due {task.deadlineTime ? formatTimeDisplay(task.deadlineTime) : 'Today'}
                              </span>
                            )}
                            {overdue && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                                Overdue
                              </span>
                            )}
                            <CategoryBadge category={category} />
                            {task.estimatedDurationMinutes && (
                              <span className="text-[11px] text-slate-500">
                                Est. {formatDuration(task.estimatedDurationMinutes)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void toggleTodaysFocus(task.id)}
                          title="Toggle Today's Focus"
                          className={`p-1.5 rounded-md cursor-pointer ${
                            task.isTodaysFocus
                              ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/50'
                              : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Sparkles className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openRescheduleModal(task)}
                          title="Reschedule task"
                          className="p-1.5 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                        {isPlanned && (
                          <button
                            type="button"
                            onClick={() => void removeTaskFromDailyPlan(selectedPlannerDate, task.id)}
                            title="Remove from this day's plan"
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline Priority & Status Adjustments */}
                    <div className="flex flex-wrap items-center gap-2 pl-8">
                      <select
                        value={task.priority}
                        onChange={(e) =>
                          void updateTask(task.id, { priority: e.target.value as Priority })
                        }
                        aria-label={`Priority for ${task.title}`}
                        className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        {settings.tasks.priorityOrder.map((p) => (
                          <option key={p} value={p}>
                            Priority: {p}
                          </option>
                        ))}
                      </select>

                      <select
                        value={task.status}
                        onChange={(e) =>
                          void updateTask(task.id, { status: e.target.value as TaskStatus })
                        }
                        aria-label={`Status for ${task.title}`}
                        className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                      >
                        {STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Daily Notes */}
          <div className="p-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wide text-slate-500">
                Daily Plan Notes
              </span>
              <button
                type="button"
                onClick={() => void updateDailyPlanNotes(selectedPlannerDate, notesDraft)}
                className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline cursor-pointer"
              >
                Save Notes
              </button>
            </div>
            <textarea
              rows={2}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              onBlur={() => void updateDailyPlanNotes(selectedPlannerDate, notesDraft)}
              placeholder="Reflections, time-block notes, or top objective for this date..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
            />
          </div>
        </section>

        {/* Right: Planning Assistant (Deadlines & Unfinished Backlog) */}
        <section className="xl:col-span-5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Planning Pool
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Review deadlines &amp; unfinished tasks to build this day&apos;s plan.
              </p>
            </div>
            <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-xs">
              <button
                type="button"
                onClick={() => setAssistantTab('deadlines')}
                className={`px-2.5 py-1 font-medium cursor-pointer ${
                  assistantTab === 'deadlines'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Deadlines ({deadlineCandidates.length})
              </button>
              <button
                type="button"
                onClick={() => setAssistantTab('unfinished')}
                className={`px-2.5 py-1 font-medium cursor-pointer ${
                  assistantTab === 'unfinished'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Unfinished ({unfinishedCandidates.length})
              </button>
            </div>
          </div>

          <div className="p-4 space-y-2.5 max-h-[540px] overflow-y-auto">
            {(assistantTab === 'deadlines' ? deadlineCandidates : unfinishedCandidates).length ===
            0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                All matching tasks are already included in this day&apos;s plan.
              </p>
            ) : (
              (assistantTab === 'deadlines' ? deadlineCandidates : unfinishedCandidates).map(
                (task) => (
                  <div
                    key={task.id}
                    className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <button
                        type="button"
                        onClick={() => openTaskDetail(task.id)}
                        className="text-left text-xs font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 truncate block w-full cursor-pointer"
                      >
                        {task.title}
                      </button>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <PriorityBadge priority={task.priority} />
                        {task.deadlineDate && (
                          <span className="text-[11px] text-slate-500">
                            Due {formatRelativeDate(task.deadlineDate)}
                          </span>
                        )}
                        {task.estimatedDurationMinutes && (
                          <span className="text-[11px] text-slate-400">
                            • {formatDuration(task.estimatedDurationMinutes)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openRescheduleModal(task, selectedPlannerDate)}
                        title="Inspect destination workload & reschedule"
                        className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-indigo-600 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void addTaskToDailyPlan(selectedPlannerDate, task.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 text-xs font-medium cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>
                  </div>
                )
              )
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
