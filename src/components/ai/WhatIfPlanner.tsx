import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, Loader2, Lightbulb, Sparkles } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import { addDaysToDateString, formatDuration, getTodayDateString } from '../../utils/date';
import { generateWhatIfPreviewAsync, parseWhatIfPrompt, type WhatIfPreview } from '../../services/aiWorkflowService';
import { WorkloadBadge } from '../common/Badges';

export const WhatIfPlanner: React.FC = () => {
  const { tasks, dailyPlans, settings, updateTask, openTaskDetail } = useApp();
  const activeTasks = useMemo(() => tasks.filter((task) => task.status !== 'Completed'), [tasks]);
  const invalidatePreview = () => {
    setPreview(null);
    setApplied(false);
  };
  const [prompt, setPrompt] = useState('');
  const [startDate, setStartDate] = useState(getTodayDateString());
  const [days, setDays] = useState(7);
  const [availableHours, setAvailableHours] = useState(settings.workload.dailyCapacityMinutes / 60);
  const [postponeTaskId, setPostponeTaskId] = useState('');
  const [postponeDate, setPostponeDate] = useState(addDaysToDateString(getTodayDateString(), 1));
  const [deadlineTaskId, setDeadlineTaskId] = useState('');
  const [hypotheticalDeadline, setHypotheticalDeadline] = useState('');
  const [preview, setPreview] = useState<WhatIfPreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState(false);

  const interpretPrompt = () => {
    const hints = parseWhatIfPrompt(prompt, activeTasks);
    if (hints.availableHoursPerDay !== undefined) setAvailableHours(hints.availableHoursPerDay);
    if (hints.startDate) setStartDate(hints.startDate);
    if (hints.days) setDays(hints.days);
    if (hints.taskIdToPostpone) {
      const task = activeTasks.find((item) => item.id === hints.taskIdToPostpone);
      setPostponeTaskId(hints.taskIdToPostpone);
      setPostponeDate(addDaysToDateString(task?.plannedDate ?? hints.startDate ?? startDate, 1));
    }
    if (hints.finishAllPendingByDate) {
      setStartDate(getTodayDateString());
      setDays(hints.days ?? Math.max(1, days));
    }
    invalidatePreview();
  };

  const buildPreview = async () => {
    setError('');
    setApplied(false);
    if (!startDate || !Number.isInteger(days) || days < 1 || days > 14) {
      setError('Choose a valid start date and a horizon from 1 to 14 days.');
      return;
    }
    if (!Number.isFinite(availableHours) || availableHours < 0.5 || availableHours > 24) {
      setError('Available capacity must be between 0.5 and 24 hours per day.');
      return;
    }
    if (postponeTaskId && !postponeDate) {
      setError('Choose a hypothetical date for the postponed task.');
      return;
    }
    if (deadlineTaskId && !hypotheticalDeadline) {
      setError('Choose a hypothetical deadline date.');
      return;
    }
    setBusy(true);
    try {
      const plannedDateOverrides = postponeTaskId ? { [postponeTaskId]: postponeDate } : {};
      const deadlineOverrides = deadlineTaskId ? { [deadlineTaskId]: hypotheticalDeadline } : {};
      const result = await generateWhatIfPreviewAsync({
        tasks: activeTasks,
        allTasks: tasks,
        dailyPlans,
        startDate,
        days,
        availableHoursPerDay: availableHours,
        settings: settings.workload,
      }, {
        availableHoursPerDay: availableHours,
        plannedDateOverrides,
        deadlineOverrides,
        minimumPlannedDates: plannedDateOverrides,
      });
      setPreview(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to model this scenario.');
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const applyAlternative = async () => {
    if (!preview) return;
    setError('');
    const taskMap = new Map(tasks.map((task) => [task.id, task]));
    try {
      for (const difference of preview.differences) {
        const currentTask = taskMap.get(difference.task.id);
        if (
          !currentTask ||
          currentTask.status === 'Completed' ||
          currentTask.updatedAt !== difference.task.updatedAt
        ) {
          throw new Error(`${difference.task.title} changed since this scenario was generated.`);
        }
      }
      setBusy(true);
      for (const difference of preview.differences) {
        const currentTask = taskMap.get(difference.task.id);
        if (currentTask && currentTask.plannedDate !== difference.alternativeDate) {
          await updateTask(currentTask.id, { plannedDate: difference.alternativeDate });
        }
      }
      setApplied(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The alternative plan could not be applied.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-emerald-500/20 bg-white p-5 dark:bg-[#1A2823] sm:p-6">
      <header className="flex items-start gap-3">
        <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-600 dark:text-emerald-300"><Lightbulb className="h-5 w-5" /></div>
        <div>
          <h2 className="text-sm font-bold">What-if planning</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Explore an alternative using your real tasks, deadlines, estimates, and prerequisites. A preview never changes your plan.
          </p>
        </div>
      </header>

      <div className="space-y-3">
        <label className="block text-xs font-medium text-slate-600 dark:text-[#D1D5DB]">
          Describe a scenario
          <div className="mt-1 flex gap-2">
            <input value={prompt} onChange={(event) => setPrompt(event.target.value)} onKeyDown={(event) => {
              if (event.key === 'Enter') { event.preventDefault(); interpretPrompt(); }
            }} placeholder="e.g. What if I have only two hours tomorrow?" className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-400" />
            <button type="button" onClick={interpretPrompt} className="shrink-0 rounded-lg border border-emerald-500/30 px-3 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-900/20">Interpret</button>
          </div>
        </label>

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-medium text-slate-600 dark:text-[#D1D5DB]">Start date
            <input type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); invalidatePreview(); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-[#D1D5DB]">Horizon
            <select value={days} onChange={(event) => { setDays(Number(event.target.value)); invalidatePreview(); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              <option value={1}>1 day</option><option value={3}>3 days</option><option value={7}>7 days</option><option value={14}>14 days</option>
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-[#D1D5DB]">Available hours/day
            <input type="number" min="0.5" max="24" step="0.5" value={availableHours} onChange={(event) => { setAvailableHours(Number(event.target.value)); invalidatePreview(); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
          </label>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <label className="text-xs font-medium text-slate-600 dark:text-[#D1D5DB]">Hypothetically postpone
              <select value={postponeTaskId} onChange={(event) => { setPostponeTaskId(event.target.value); invalidatePreview(); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                <option value="">No task selected</option>
                {activeTasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
              </select>
            </label>
            <input aria-label="Hypothetical planned date" type="date" value={postponeDate} onChange={(event) => { setPostponeDate(event.target.value); invalidatePreview(); }} className="w-36 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <label className="text-xs font-medium text-slate-600 dark:text-[#D1D5DB]">Hypothetical deadline for
              <select value={deadlineTaskId} onChange={(event) => { setDeadlineTaskId(event.target.value); invalidatePreview(); }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                <option value="">No deadline override</option>
                {activeTasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
              </select>
            </label>
            <input aria-label="Hypothetical deadline date" type="date" value={hypotheticalDeadline} onChange={(event) => { setHypotheticalDeadline(event.target.value); invalidatePreview(); }} className="w-36 rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
          </div>
        </div>

        <button type="button" disabled={busy} onClick={buildPreview} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}Generate alternative
        </button>
      </div>

      {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      {preview && (
        <div className="space-y-4 border-t border-slate-200 pt-4 dark:border-slate-700">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold">Alternative schedule</h3>
              <p className="text-xs text-slate-500">The real plan remains unchanged until you apply these planned-date changes.</p>
            </div>
            <button type="button" disabled={busy || applied} onClick={() => void applyAlternative()} className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/30 px-3 py-2 text-xs font-semibold text-emerald-700 disabled:opacity-60 dark:text-emerald-300">
              {applied ? <CheckCircle2 className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}{applied ? 'Alternative applied' : 'Apply alternative'}
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <h4 className="text-xs font-semibold">Changes from current plan ({preview.differences.length})</h4>
              {preview.differences.length === 0 ? <p className="mt-2 text-xs text-slate-500">No task dates change under this scenario.</p> : (
                <ul className="mt-2 space-y-2">
                  {preview.differences.map((difference) => (
                    <li key={difference.task.id} className="flex items-start justify-between gap-2 text-xs">
                      <button type="button" onClick={() => openTaskDetail(difference.task.id)} className="truncate text-left font-medium text-emerald-700 hover:underline dark:text-emerald-300">{difference.task.title}</button>
                      <span className="shrink-0 text-right text-slate-500">{difference.currentDate ?? 'Unplanned'} → {difference.alternativeDate ?? 'Unscheduled'}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
              <h4 className="text-xs font-semibold">Trade-offs</h4>
              <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">{preview.tradeOffs.map((item) => <li key={item}>• {item}</li>)}</ul>
            </div>
          </div>

          {preview.deadlineRisks.length > 0 && (
            <div role="alert" className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
              <h4 className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300"><AlertTriangle className="h-4 w-4" />Potential deadline risks</h4>
              <ul className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-300">{preview.deadlineRisks.map((risk) => <li key={risk.taskId}>{risk.title}: {risk.plannedDate ? `planned ${risk.plannedDate}` : 'not scheduled'} · due {risk.deadlineDate}</li>)}</ul>
            </div>
          )}

          {preview.alternative.blocks.length > 0 && (
            <div className="space-y-2">
              <h4 className="flex items-center gap-2 text-xs font-semibold"><CalendarClock className="h-4 w-4 text-emerald-500" />Workload in alternative</h4>
              <div className="flex flex-wrap gap-2">{Array.from(new Set(preview.alternative.blocks.map((block) => block.date))).map((date) => {
                const minutes = preview.alternative.blocks.filter((block) => block.date === date).reduce((sum, block) => sum + block.durationMinutes, 0);
                const ratio = minutes / (availableHours * 60);
                const classification = ratio <= settings.workload.lightMaxRatio
                  ? 'Light'
                  : ratio <= settings.workload.moderateMaxRatio
                    ? 'Moderate'
                    : ratio <= settings.workload.heavyMaxRatio
                      ? 'Heavy'
                      : 'Overloaded';
                return <span key={date} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] dark:border-slate-700">{date} · {formatDuration(minutes)} <WorkloadBadge classification={classification} /></span>;
              })}</div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
