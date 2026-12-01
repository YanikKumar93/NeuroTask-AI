import React from 'react';
import { AlertCircle, CalendarClock, Clock, Flame, Sun, X } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import { formatCountdown, formatDuration, formatRelativeDate } from '../../utils/date';
import { PriorityBadge, UrgencyBadge } from '../common/Badges';

interface DailySummaryModalProps {
  open: boolean;
  onClose: () => void;
}

export const DailySummaryModal: React.FC<DailySummaryModalProps> = ({ open, onClose }) => {
  const { dailySummary, openTaskDetail } = useApp();

  if (!open) return null;

  const openTask = (taskId: string) => {
    openTaskDetail(taskId);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-summary-title"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
              <Sun className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="daily-summary-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Daily Morning Summary
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {dailySummary.dateLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close summary"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5">
          {/* Quick KPI strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] font-medium text-slate-500">Today&apos;s Tasks</div>
              <div className="mt-1 text-xl font-bold text-slate-900 dark:text-slate-100">
                {dailySummary.todaysTasks.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] font-medium text-slate-500">Est. Workload</div>
              <div className="mt-1 text-xl font-bold text-indigo-600 dark:text-indigo-400">
                {formatDuration(dailySummary.todaysEstimatedMinutes)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] font-medium text-slate-500">Critical</div>
              <div className="mt-1 text-xl font-bold text-orange-600 dark:text-orange-400">
                {dailySummary.criticalTasks.length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
              <div className="text-[11px] font-medium text-slate-500">Overdue</div>
              <div className="mt-1 text-xl font-bold text-rose-600 dark:text-rose-400">
                {dailySummary.overdueTasks.length}
              </div>
            </div>
          </div>

          {/* Overdue */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>Overdue Requiring Attention ({dailySummary.overdueTasks.length})</span>
            </div>
            {dailySummary.overdueTasks.length === 0 ? (
              <p className="text-xs text-slate-500">No overdue tasks.</p>
            ) : (
              <div className="space-y-1.5">
                {dailySummary.overdueTasks.map((entry) => (
                  <button
                    key={entry.task.id}
                    type="button"
                    onClick={() => openTask(entry.task.id)}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 flex items-center justify-between gap-3 hover:border-rose-300 cursor-pointer"
                  >
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {entry.task.title}
                    </span>
                    <span className="text-xs font-medium text-rose-600 dark:text-rose-400 shrink-0">
                      {formatCountdown(entry.remainingMinutes)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Critical & Approaching */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-orange-600 dark:text-orange-400">
              <Flame className="w-3.5 h-3.5" />
              <span>Approaching Deadlines ({dailySummary.approachingTasks.length})</span>
            </div>
            {dailySummary.approachingTasks.length === 0 ? (
              <p className="text-xs text-slate-500">No critical or at-risk deadlines right now.</p>
            ) : (
              <div className="space-y-1.5">
                {dailySummary.approachingTasks.map((entry) => (
                  <button
                    key={entry.task.id}
                    type="button"
                    onClick={() => openTask(entry.task.id)}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 hover:border-indigo-300 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {entry.task.title}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {entry.reasons[0]}
                      </div>
                    </div>
                    <UrgencyBadge classification={entry.classification} />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Today's Tasks */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Today&apos;s Tasks &amp; Focus ({dailySummary.todaysTasks.length})</span>
            </div>
            {dailySummary.todaysTasks.length === 0 ? (
              <p className="text-xs text-slate-500">No active tasks scheduled for today.</p>
            ) : (
              <div className="space-y-1.5">
                {dailySummary.todaysTasks.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => openTask(t.id)}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 hover:border-indigo-300 cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {t.title}
                      </span>
                      <PriorityBadge priority={t.priority} />
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 shrink-0">
                      {t.estimatedDurationMinutes && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {formatDuration(t.estimatedDurationMinutes)}
                        </span>
                      )}
                      <span>{formatRelativeDate(t.deadlineDate)}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
