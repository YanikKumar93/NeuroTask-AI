import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, CheckCircle2, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import { formatDuration, formatRelativeDate, getTodayDateString } from '../../utils/date';
import { generateSchedule, type SchedulePreview } from '../../services/aiWorkflowService';
import { PriorityBadge } from '../common/Badges';

export const AIScheduleGenerator: React.FC = () => {
  const { tasks, dailyPlans, settings, updateTask, openTaskDetail } = useApp();
  const [period, setPeriod] = useState<'day' | 'week'>('day');
  const [startDate, setStartDate] = useState(getTodayDateString());
  const [availableHours, setAvailableHours] = useState(
    Math.max(0.5, settings.workload.dailyCapacityMinutes / 60)
  );
  const [selectedTaskIds, setSelectedTaskIds] = useState<string[]>(() =>
    tasks.filter((task) => task.status !== 'Completed').map((task) => task.id)
  );
  const [rebalanceExisting, setRebalanceExisting] = useState(false);
  const [preview, setPreview] = useState<SchedulePreview | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [applied, setApplied] = useState(false);
  const [error, setError] = useState('');

  const activeTasks = useMemo(
    () => tasks.filter((task) => task.status !== 'Completed'),
    [tasks]
  );
  const activeTaskMap = useMemo(
    () => new Map(activeTasks.map((task) => [task.id, task])),
    [activeTasks]
  );

  useEffect(() => {
    setSelectedTaskIds((current) => current.filter((id) => activeTaskMap.has(id)));
  }, [activeTaskMap]);

  const toggleTask = (taskId: string) => {
    setSelectedTaskIds((current) =>
      current.includes(taskId) ? current.filter((id) => id !== taskId) : [...current, taskId]
    );
    setPreview(null);
    setApplied(false);
  };

  const buildPreview = async () => {
    setError('');
    setApplied(false);
    if (!startDate) {
      setError('Choose a start date before generating a schedule.');
      return;
    }
    if (!Number.isFinite(availableHours) || availableHours <= 0 || availableHours > 24) {
      setError('Available hours must be between 0.5 and 24.');
      return;
    }
    setIsGenerating(true);
    try {
      const selectedTasks = activeTasks.filter((task) => selectedTaskIds.includes(task.id));
      const result = await generateSchedule({
        tasks: selectedTasks,
        allTasks: tasks,
        dailyPlans,
        startDate,
        days: period === 'day' ? 1 : 7,
        availableHoursPerDay: availableHours,
        settings: settings.workload,
        movableTaskIds: rebalanceExisting ? selectedTaskIds : [],
      });
      setPreview(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to generate a schedule.');
      setPreview(null);
    } finally {
      setIsGenerating(false);
    }
  };

  const applyPreview = async () => {
    if (!preview) return;
    setError('');

    const changes = preview.blocks.flatMap((block) => {
      const task = activeTaskMap.get(block.taskId);
      if (!task) return [];
      if (block.isExisting && task.plannedDate === block.date) return [];
      if (block.isExisting && !task.plannedDate) return [];
      return task.plannedDate === block.date ? [] : [{ task, date: block.date }];
    });

    if (preview.blocks.some((block) => !activeTaskMap.has(block.taskId))) {
      setError('Some tasks changed after this preview was generated. Regenerate the plan before applying it.');
      setPreview(null);
      return;
    }

    setIsApplying(true);
    try {
      for (const change of changes) {
        await updateTask(change.task.id, { plannedDate: change.date });
      }
      setApplied(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The schedule could not be fully applied.');
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <section className="rounded-2xl border border-violet-500/20 bg-white p-5 shadow-sm dark:bg-[#1A2823] sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-violet-500/15 p-2.5 text-violet-600 dark:text-cyan-300">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-[#F1F5F2]">AI Schedule Generator</h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-500 dark:text-[#A7B0AC]">
              Preview a capacity-aware plan before applying it. Existing planned tasks stay fixed unless you choose to rebalance them.
            </p>
          </div>
        </div>
        <span className="rounded-full border border-cyan-500/25 bg-cyan-500/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-cyan-700 dark:text-cyan-300">
          {import.meta.env.VITE_AI_BACKEND_URL ? 'Secure backend' : 'Mock AI'}
        </span>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.8fr)]">
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="space-y-1.5 text-xs font-medium text-slate-600 dark:text-[#D1D5DB]">
              Plan range
              <select
                value={period}
                onChange={(event) => {
                  setPeriod(event.target.value as 'day' | 'week');
                  setPreview(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
              >
                <option value="day">Daily plan</option>
                <option value="week">Weekly plan</option>
              </select>
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-600 dark:text-[#D1D5DB]">
              Start date
              <input
                type="date"
                value={startDate}
                onChange={(event) => {
                  setStartDate(event.target.value);
                  setPreview(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
              />
            </label>
            <label className="space-y-1.5 text-xs font-medium text-slate-600 dark:text-[#D1D5DB]">
              Available hours/day
              <input
                type="number"
                min={0.5}
                max={24}
                step={0.5}
                value={availableHours}
                onChange={(event) => {
                  setAvailableHours(Number(event.target.value));
                  setPreview(null);
                }}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400"
              />
            </label>
          </div>

          <label className="flex items-start gap-2 text-xs text-slate-600 dark:text-[#D1D5DB]">
            <input
              type="checkbox"
              checked={rebalanceExisting}
              onChange={(event) => {
                setRebalanceExisting(event.target.checked);
                setPreview(null);
              }}
              className="mt-0.5 rounded border-slate-300 text-indigo-600"
            />
            Rebalance selected tasks that already have a planned date
          </label>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-700 dark:text-white">Tasks to schedule</h3>
              <button
                type="button"
                onClick={() => setSelectedTaskIds(activeTasks.map((task) => task.id))}
                className="text-[11px] font-medium text-indigo-600 hover:underline dark:text-cyan-300"
              >
                Select all
              </button>
            </div>
            <div className="max-h-44 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700">
              {activeTasks.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-slate-400 dark:text-[#D1D5DB]">No unfinished tasks to schedule.</p>
              ) : activeTasks.map((task) => (
                <label key={task.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800/60">
                  <input
                    type="checkbox"
                    checked={selectedTaskIds.includes(task.id)}
                    onChange={() => toggleTask(task.id)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span className="min-w-0 flex-1 truncate text-xs text-slate-700 dark:text-[#D1D5DB]">{task.title}</span>
                  <PriorityBadge priority={task.priority} />
                </label>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => void buildPreview()}
            disabled={isGenerating || isApplying || selectedTaskIds.length === 0}
            className="nt-btn-glow inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isGenerating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarClock className="h-4 w-4" />}
            {preview ? 'Regenerate Plan' : 'Generate Schedule'}
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/50">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-slate-800 dark:text-white">Schedule preview</h3>
            {preview && <span className="text-[10px] text-slate-500">{preview.blocks.length} blocks</span>}
          </div>
          {!preview ? (
            <p className="py-8 text-center text-xs leading-relaxed text-slate-400 dark:text-[#D1D5DB]">
              Select tasks and generate a plan. Nothing changes in your calendar until you apply it.
            </p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto">
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">{preview.explanation}</p>
              {preview.blocks.map((block) => {
                const task = activeTaskMap.get(block.taskId);
                if (!task) return null;
                return (
                  <div key={`${block.date}-${block.taskId}`} className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-700 dark:bg-[#1A2823]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono font-semibold text-cyan-700 dark:text-cyan-300">
                        {block.startTime}–{block.endTime}
                      </span>
                      <span className="text-[10px] text-slate-400">{formatRelativeDate(block.date)}</span>
                    </div>
                    <button type="button" onClick={() => openTaskDetail(task.id)} className="mt-1 block max-w-full truncate text-left text-xs font-semibold text-slate-800 hover:text-indigo-600 dark:text-white dark:hover:text-cyan-300">
                      {task.title}
                    </button>
                    <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                      {formatDuration(block.durationMinutes)} · {block.rationale}
                    </p>
                  </div>
                );
              })}
              {preview.unscheduled.map((entry) => (
                <div key={entry.taskId} className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{activeTaskMap.get(entry.taskId)?.title}: {entry.reason}</span>
                </div>
              ))}
              {preview.warnings.map((warning) => (
                <div key={warning} className="flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  <span>{warning}</span>
                </div>
              ))}
            </div>
          )}
          {preview && (
            <div className="mt-3 flex gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
              <button
                type="button"
                onClick={() => void applyPreview()}
                disabled={applied || isApplying || preview.blocks.length === 0}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold ${
                  applied
                    ? 'border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'nt-btn-glow'
                } disabled:opacity-60`}
              >
                {isApplying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : applied ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                {isApplying ? 'Applying…' : applied ? 'Schedule applied' : 'Apply Schedule'}
              </button>
              <button
                type="button"
                onClick={() => void buildPreview()}
                disabled={isGenerating || isApplying}
                aria-label="Regenerate schedule"
                title="Regenerate plan"
                className="rounded-lg border border-slate-200 px-3 py-2 text-slate-500 hover:bg-white dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
              </button>
            </div>
          )}
        </div>
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{error}</p>}
    </section>
  );
};
