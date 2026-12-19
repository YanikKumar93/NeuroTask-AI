import React, { useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  FolderKanban,
  Radar,
  RefreshCw,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../../state/AppContext';
import type { TaskStatus } from '../../types/domain';
import {
  formatCountdown,
  formatDateTimeIso,
  formatDuration,
  formatRelativeDate,
  formatTimeDisplay,
} from '../../utils/date';
import { classifyTaskDeadline } from '../../utils/deadlineRadar';
import {
  computeReminderTriggerDate,
  formatOffsetLabel,
  formatTriggerDisplay,
} from '../../utils/reminders';
import { CategoryBadge, PriorityBadge, StatusBadge, UrgencyBadge } from '../common/Badges';
import { ConfirmDialog } from '../common/ConfirmDialog';

const STATUSES: TaskStatus[] = ['Not Started', 'In Progress', 'Completed', 'On Hold'];

export const TaskDetailDrawer: React.FC = () => {
  const {
    tasks,
    categories,
    projects,
    goals,
    focusSessions,
    settings,
    selectedTaskId,
    closeTaskDetail,
    toggleTaskCompletion,
    toggleTodaysFocus,
    updateTask,
    deleteTask,
    openEditTaskModal,
    openTaskDetail,
    openRescheduleModal,
    openFocusMode,
    setSelectedProjectId,
    setActivePage,
  } = useApp();

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const task = tasks.find((t) => t.id === selectedTaskId);
  if (!task) return null;

  const category = categories.find((c) => c.id === task.categoryId);
  const project = projects.find((p) => p.id === task.projectId);
  const goal = goals.find((item) => item.id === task.goalId);
  const dependencies = (task.dependsOnTaskIds ?? [])
    .map((id) => tasks.find((candidate) => candidate.id === id))
    .filter((candidate): candidate is NonNullable<typeof candidate> => Boolean(candidate));
  const blockedByDependencies = dependencies.some((dependency) => dependency.status !== 'Completed');
  const radarEntry = classifyTaskDeadline(task, settings.radarRules);
  const isCompleted = task.status === 'Completed';
  const overdue = radarEntry.classification === 'Overdue';
  const taskFocusSessions = focusSessions.filter((session) => session.taskId === task.id);

  return (
    <>
      <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/35 backdrop-blur-[1px]">
        <div className="fixed inset-0" onClick={closeTaskDetail} aria-hidden="true" />

        <aside
          className="relative z-50 w-full max-w-lg h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
          aria-label="Task details"
        >
          {/* Top Bar */}
          <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleTaskCompletion(task.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  isCompleted
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:border-emerald-800 dark:text-emerald-300'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200'
                }`}
              >
                {isCompleted ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Completed (Reopen)</span>
                  </>
                ) : (
                  <>
                    <Circle className="w-3.5 h-3.5" />
                    <span>Mark Completed</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => toggleTodaysFocus(task.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  task.isTodaysFocus
                    ? 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-950/50 dark:border-amber-800 dark:text-amber-300'
                    : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{task.isTodaysFocus ? 'In Focus' : 'Add to Focus'}</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => openEditTaskModal(task)}
                className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title="Edit Task"
                aria-label="Edit Task"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => openRescheduleModal(task)}
                className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-indigo-400 dark:hover:bg-slate-800 cursor-pointer"
                title="Reschedule Task"
                aria-label="Reschedule Task"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-400 dark:hover:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                title="Delete Task"
                aria-label="Delete Task"
              >
                <Trash2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={closeTaskDetail}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2.5">
                <UrgencyBadge classification={radarEntry.classification} />
                <PriorityBadge priority={task.priority} />
                <StatusBadge status={task.status} />
                {task.deadlineDate && !isCompleted && (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    • {formatCountdown(radarEntry.remainingMinutes)}
                  </span>
                )}
              </div>
              <h2
                className={`text-xl font-semibold ${
                  isCompleted
                    ? 'line-through text-slate-400 dark:text-slate-500'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {task.title}
              </h2>
              {task.description ? (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {task.description}
                </p>
              ) : (
                <p className="mt-2 text-xs italic text-slate-400">No description provided.</p>
              )}
            </div>

            {/* Deadline Radar Classification Rationale */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50/50 dark:bg-slate-800/30 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <Radar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Deadline Radar Rationale</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300">
                {radarEntry.reasons.join(' • ')}
              </p>
            </div>

            {/* Quick Status Update */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-800/30">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Workflow Status
                </span>
                <select
                  value={task.status}
                  onChange={(e) => updateTask(task.id, { status: e.target.value as TaskStatus })}
                  aria-label="Change task status"
                  className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                >
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1 text-sm">
                <div>
                  <div className="text-[11px] font-medium text-slate-400 mb-1">Category</div>
                  <CategoryBadge category={category} />
                </div>
                <div>
                  <div className="text-[11px] font-medium text-slate-400 mb-1">Project</div>
                  {project ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProjectId(project.id);
                        setActivePage('projects');
                        closeTaskDetail();
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      <FolderKanban className="w-3.5 h-3.5" />
                      <span className="truncate">{project.name}</span>
                    </button>
                  ) : (
                    <span className="text-xs text-slate-500">None</span>
                  )}
                </div>
              </div>
            </div>

            {/* Schedule & Durations */}
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Planned Date</span>
                </div>

                <button type="button" onClick={() => openFocusMode(task.id)} className="w-full rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-300">
                  Start a focus session for this task
                </button>
                <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                  <h3 className="text-sm font-semibold">Focus sessions</h3>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    {taskFocusSessions.length} completed · {taskFocusSessions.reduce((total, session) => total + session.durationMinutes, 0)} minutes
                  </p>
                </section>
                <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {task.plannedDate ? formatRelativeDate(task.plannedDate) : 'Not planned'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Start Date</span>
                </div>
                <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {task.startDate ? formatRelativeDate(task.startDate) : 'Not set'}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Deadline</span>
                </div>
                <div
                  className={`text-sm font-medium ${
                    overdue ? 'text-rose-600 dark:text-rose-400' : 'text-slate-800 dark:text-slate-200'
                  }`}
                >
                  {task.deadlineDate ? (
                    <>
                      {formatRelativeDate(task.deadlineDate)}
                      {task.deadlineTime && ` • ${formatTimeDisplay(task.deadlineTime)}`}
                    </>
                  ) : (
                    'No deadline'
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Estimated Duration</span>
                </div>
                <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {formatDuration(task.estimatedDurationMinutes)}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-400 mb-1">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Actual Duration</span>
                </div>
                <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  {formatDuration(task.actualDurationMinutes)}
                </div>
              </div>
            </div>

            {(goal || dependencies.length > 0) && (
              <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Goal & prerequisites</h3>
                {goal && (
                  <button
                    type="button"
                    onClick={() => { setActivePage('goals'); closeTaskDetail(); }}
                    className="mt-2 text-left text-sm font-medium text-emerald-700 hover:underline dark:text-emerald-300"
                  >
                    Goal: {goal.title}
                  </button>
                )}
                {dependencies.length > 0 && (
                  <div className="mt-2 space-y-1">
                    <p className={`text-xs ${blockedByDependencies ? 'text-amber-600 dark:text-amber-300' : 'text-emerald-600 dark:text-emerald-300'}`}>
                      {blockedByDependencies ? 'Waiting for prerequisites' : 'All prerequisites complete'}
                    </p>
                    {dependencies.map((dependency) => (
                      <button key={dependency.id} type="button" onClick={() => openTaskDetail(dependency.id)} className="flex w-full items-center gap-2 text-left text-xs text-slate-600 hover:text-emerald-600 dark:text-slate-300">
                        {dependency.status === 'Completed' ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" /> : <Circle className="h-3.5 w-3.5 text-amber-500" />}
                        {dependency.title}
                      </button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Smart Reminders */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <Bell className="w-3.5 h-3.5" />
                  <span>Smart Reminders ({task.reminders.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => openEditTaskModal(task)}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                >
                  Configure
                </button>
              </div>
              {task.reminders.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  No reminders scheduled.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {task.reminders.map((rem) => {
                    const trigger = computeReminderTriggerDate(task, rem);
                    return (
                      <div
                        key={rem.id}
                        className="flex items-center justify-between gap-2 text-xs px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700"
                      >
                        <div>
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {rem.kind === 'custom'
                              ? 'Custom reminder'
                              : formatOffsetLabel(rem.offsetMinutes)}
                          </span>
                          <span className="text-slate-400 ml-1.5">({rem.channel})</span>
                        </div>
                        <span className="text-slate-500 dark:text-slate-400">
                          {isCompleted
                            ? 'Paused (Completed)'
                            : rem.enabled
                              ? formatTriggerDisplay(trigger)
                              : 'Disabled'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Tags */}
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                <Tag className="w-3.5 h-3.5" />
                <span>Tags</span>
              </div>
              {task.tags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {task.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-xs text-slate-400">No tags</span>
              )}
            </div>

            {/* Notes */}
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                Notes
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 text-sm text-slate-700 dark:text-slate-300 bg-slate-50/40 dark:bg-slate-800/30 whitespace-pre-wrap">
                {task.notes ? task.notes : <span className="text-slate-400 italic">No notes added.</span>}
              </div>
            </div>

            {/* Timestamps */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
              <div>Created: {formatDateTimeIso(task.createdAt)}</div>
              <div>Last Updated: {formatDateTimeIso(task.updatedAt)}</div>
              {task.completedAt && (
                <div className="text-emerald-600 dark:text-emerald-400 font-medium">
                  Completed: {formatDateTimeIso(task.completedAt)}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete task?"
        description={`"${task.title}" will be permanently removed from your workspace and any scheduled reminders will be canceled.`}
        confirmLabel="Delete Task"
        onConfirm={async () => {
          setConfirmDeleteOpen(false);
          await deleteTask(task.id);
        }}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
};
