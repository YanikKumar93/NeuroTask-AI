import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calendar, Clock, RefreshCw, X } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import {
  addDaysToDateString,
  formatDuration,
  formatRelativeDate,
  getTodayDateString,
} from '../../utils/date';
import { evaluateDayWorkload } from '../../utils/workload';
import { PriorityBadge, WorkloadBadge } from '../common/Badges';

export const RescheduleTaskModal: React.FC = () => {
  const {
    rescheduleModal,
    closeRescheduleModal,
    tasks,
    dailyPlans,
    settings,
    rescheduleTask,
  } = useApp();

  const task = rescheduleModal.task;

  const [newPlannedDate, setNewPlannedDate] = useState('');
  const [updateDeadline, setUpdateDeadline] = useState(false);
  const [newDeadlineDate, setNewDeadlineDate] = useState('');
  const [newDeadlineTime, setNewDeadlineTime] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!rescheduleModal.open || !task) return;
    const today = getTodayDateString();
    const initialPlanned =
      rescheduleModal.suggestedDate ??
      task.plannedDate ??
      addDaysToDateString(today, 1);
    setNewPlannedDate(initialPlanned);
    setUpdateDeadline(false);
    setNewDeadlineDate(task.deadlineDate ?? initialPlanned);
    setNewDeadlineTime(task.deadlineTime ?? '');
    setReason('');
  }, [rescheduleModal, task]);

  const currentWorkload = useMemo(() => {
    if (!newPlannedDate) return null;
    return evaluateDayWorkload(newPlannedDate, tasks, dailyPlans, settings.workload);
  }, [newPlannedDate, tasks, dailyPlans, settings.workload]);

  const projectedWorkload = useMemo(() => {
    if (!newPlannedDate || !task) return null;
    // Preview projected workload if task is scheduled onto newPlannedDate
    return evaluateDayWorkload(newPlannedDate, tasks, dailyPlans, settings.workload, [
      { ...task, plannedDate: newPlannedDate },
    ]);
  }, [newPlannedDate, task, tasks, dailyPlans, settings.workload]);

  if (!rescheduleModal.open || !task) return null;

  const today = getTodayDateString();
  const quickDates = [
    { label: 'Today', date: today },
    { label: 'Tomorrow', date: addDaysToDateString(today, 1) },
    { label: '+3 Days', date: addDaysToDateString(today, 3) },
    { label: '+1 Week', date: addDaysToDateString(today, 7) },
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await rescheduleTask({
        taskId: task.id,
        newPlannedDate: newPlannedDate || null,
        updateDeadline,
        newDeadlineDate: updateDeadline ? newDeadlineDate || null : undefined,
        newDeadlineTime: updateDeadline ? newDeadlineTime || null : undefined,
        reason,
      });
      closeRescheduleModal();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reschedule-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2
              id="reschedule-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Reschedule Task
            </h2>
          </div>
          <button
            type="button"
            onClick={closeRescheduleModal}
            aria-label="Close reschedule modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          {/* Task Snapshot */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {task.title}
              </span>
              <PriorityBadge priority={task.priority} />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
              <span>
                Planned: {task.plannedDate ? formatRelativeDate(task.plannedDate) : 'Unplanned'}
              </span>
              <span>
                Deadline: {task.deadlineDate ? formatRelativeDate(task.deadlineDate) : 'None'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3" />
                {task.estimatedDurationMinutes
                  ? formatDuration(task.estimatedDurationMinutes)
                  : `${settings.workload.unestimatedFallbackMinutes}m fallback`}
              </span>
            </div>
          </div>

          {/* Destination Planned Date */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Destination Planned Date
            </label>
            <div className="flex flex-wrap gap-1.5">
              {quickDates.map((q) => (
                <button
                  key={q.label}
                  type="button"
                  onClick={() => setNewPlannedDate(q.date)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                    newPlannedDate === q.date
                      ? 'bg-indigo-600 border-indigo-600 text-white'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
            <input
              type="date"
              value={newPlannedDate}
              onChange={(e) => setNewPlannedDate(e.target.value)}
              aria-label="Destination planned date"
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Destination Workload Inspection */}
          {currentWorkload && projectedWorkload && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Destination Workload ({formatRelativeDate(newPlannedDate)})</span>
                </div>
                <WorkloadBadge classification={projectedWorkload.classification} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-2.5">
                  <div className="text-slate-400">Current Load</div>
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                    {currentWorkload.activeTasks.length} tasks •{' '}
                    {formatDuration(currentWorkload.activeEstimatedMinutes)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-2.5">
                  <div className="text-slate-400">Projected After Move</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {projectedWorkload.activeTasks.length} tasks •{' '}
                    {formatDuration(projectedWorkload.activeEstimatedMinutes)} /{' '}
                    {formatDuration(projectedWorkload.capacityMinutes)}
                  </div>
                </div>
              </div>

              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    projectedWorkload.classification === 'Overloaded'
                      ? 'bg-rose-600'
                      : projectedWorkload.classification === 'Heavy'
                        ? 'bg-amber-500'
                        : projectedWorkload.classification === 'Moderate'
                          ? 'bg-sky-500'
                          : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, projectedWorkload.utilizationPercentage)}%` }}
                />
              </div>

              {projectedWorkload.classification === 'Overloaded' && (
                <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg p-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Moving this task makes {formatRelativeDate(newPlannedDate)} Overloaded (
                    {projectedWorkload.utilizationPercentage}% of daily capacity). Consider picking a
                    Light or Moderate day instead.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Explicit Deadline Change Opt-In */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={updateDeadline}
                onChange={(e) => setUpdateDeadline(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Also update task deadline (never changed automatically)</span>
            </label>

            {updateDeadline && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    New Deadline Date
                  </label>
                  <input
                    type="date"
                    value={newDeadlineDate}
                    onChange={(e) => setNewDeadlineDate(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    New Deadline Time
                  </label>
                  <input
                    type="time"
                    value={newDeadlineTime}
                    onChange={(e) => setNewDeadlineTime(e.target.value)}
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Reason */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
              Reschedule Note (Optional)
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Balancing Tuesday workload, awaiting dependency..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={closeRescheduleModal}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white cursor-pointer"
            >
              {submitting ? 'Rescheduling...' : 'Confirm Reschedule'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
