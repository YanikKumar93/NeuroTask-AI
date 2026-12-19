import React, { useEffect, useState } from 'react';
import { Bell, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useApp } from '../../state/AppContext';
import type {
  Priority,
  TaskCreateInput,
  TaskReminderItem,
  TaskStatus,
} from '../../types/domain';
import {
  computeReminderTriggerDate,
  formatTriggerDisplay,
  REMINDER_PRESETS,
} from '../../utils/reminders';

const STATUSES: TaskStatus[] = ['Not Started', 'In Progress', 'Completed', 'On Hold'];

function createReminderId(): string {
  return `rem-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const TaskFormModal: React.FC = () => {
  const {
    taskModal,
    closeTaskModal,
    categories,
    projects,
    tasks,
    goals,
    settings,
    createTask,
    updateTask,
  } = useApp();

  const isEdit = Boolean(taskModal.editingTask);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [projectId, setProjectId] = useState<string>('');
  const [goalId, setGoalId] = useState('');
  const [dependsOnTaskIds, setDependsOnTaskIds] = useState<string[]>([]);
  const [priority, setPriority] = useState<Priority>('Medium');
  const [status, setStatus] = useState<TaskStatus>('Not Started');
  const [startDate, setStartDate] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('');
  const [deadlineTime, setDeadlineTime] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState('');
  const [actualMinutes, setActualMinutes] = useState('');
  const [notes, setNotes] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [isTodaysFocus, setIsTodaysFocus] = useState(false);
  const [reminders, setReminders] = useState<TaskReminderItem[]>([]);

  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!taskModal.open) return;
    const t = taskModal.editingTask;
    const d = taskModal.defaults;
    if (t) {
      setTitle(t.title);
      setDescription(t.description);
      setCategoryId(t.categoryId ?? '');
      setProjectId(t.projectId ?? '');
      setGoalId(t.goalId ?? '');
      setDependsOnTaskIds(t.dependsOnTaskIds ?? []);
      setPriority(t.priority);
      setStatus(t.status);
      setStartDate(t.startDate ?? '');
      setDeadlineDate(t.deadlineDate ?? '');
      setDeadlineTime(t.deadlineTime ?? '');
      setEstimatedMinutes(
        t.estimatedDurationMinutes !== null ? String(t.estimatedDurationMinutes) : ''
      );
      setActualMinutes(
        t.actualDurationMinutes !== null ? String(t.actualDurationMinutes) : ''
      );
      setNotes(t.notes);
      setTagsInput(t.tags.join(', '));
      setIsTodaysFocus(t.isTodaysFocus);
      setReminders(t.reminders.map((r) => ({ ...r })));
    } else {
      setTitle(d?.title ?? '');
      setDescription(d?.description ?? '');
      setCategoryId(d?.categoryId ?? settings.tasks.defaultCategoryId ?? '');
      setProjectId(d?.projectId ?? '');
      setGoalId(d?.goalId ?? '');
      setDependsOnTaskIds(d?.dependsOnTaskIds ?? []);
      setPriority(d?.priority ?? 'Medium');
      setStatus(d?.status ?? 'Not Started');
      setStartDate(d?.startDate ?? '');
      setDeadlineDate(d?.deadlineDate ?? '');
      setDeadlineTime(d?.deadlineTime ?? '');
      setEstimatedMinutes(
        String(d?.estimatedDurationMinutes ?? settings.workload.defaultEstimatedDurationMinutes)
      );
      setActualMinutes(d?.actualDurationMinutes ? String(d.actualDurationMinutes) : '');
      setNotes(d?.notes ?? '');
      setTagsInput(d?.tags?.join(', ') ?? '');
      setIsTodaysFocus(d?.isTodaysFocus ?? false);
      setReminders(
        d?.reminders
          ? d.reminders.map((r) => ({ ...r }))
          : settings.tasks.defaultReminderEnabled
            ? [{
              id: `default-${Date.now().toString(36)}`,
              kind: 'preset',
              offsetMinutes: settings.notifications.defaultReminderOffsetMinutes,
              customDateTime: null,
              channel: settings.notifications.defaultReminderChannel,
              enabled: true,
            }]
            : []
      );
    }
    setErrorMsg('');
  }, [taskModal]);

  if (!taskModal.open) return null;

  const addPresetReminder = () => {
    setReminders((prev) => [
      ...prev,
      {
        id: createReminderId(),
        kind: 'preset',
        offsetMinutes: settings.notifications.defaultReminderOffsetMinutes,
        customDateTime: null,
        channel: settings.notifications.defaultReminderChannel,
        enabled: true,
      },
    ]);
  };

  const addCustomReminder = () => {
    setReminders((prev) => [
      ...prev,
      {
        id: createReminderId(),
        kind: 'custom',
        offsetMinutes: null,
        customDateTime: '',
        channel: settings.notifications.defaultReminderChannel,
        enabled: true,
      },
    ]);
  };

  const updateReminderItem = (id: string, patch: Partial<TaskReminderItem>) => {
    setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeReminderItem = (id: string) => {
    setReminders((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setErrorMsg('Task title is required.');
      return;
    }

    const parsedEstimated =
      estimatedMinutes.trim() === '' ? null : Math.max(0, Number(estimatedMinutes));
    const parsedActual =
      actualMinutes.trim() === '' ? null : Math.max(0, Number(actualMinutes));

    if (
      (parsedEstimated !== null && Number.isNaN(parsedEstimated)) ||
      (parsedActual !== null && Number.isNaN(parsedActual))
    ) {
      setErrorMsg('Durations must be valid numbers of minutes.');
      return;
    }

    for (const rem of reminders) {
      if (rem.enabled && rem.kind === 'custom' && !rem.customDateTime) {
        setErrorMsg('Please select a date and time for each enabled custom reminder.');
        return;
      }
    }

    const parsedTags = Array.from(
      new Set(
        tagsInput
          .split(',')
          .map((tag) => tag.trim())
          .filter(Boolean)
      )
    );

    const payload: TaskCreateInput = {
      title: trimmedTitle,
      description: description.trim(),
      categoryId: categoryId || null,
      projectId: projectId || null,
      goalId: goalId || null,
      dependsOnTaskIds,
      priority,
      status,
      startDate: startDate || null,
      deadlineDate: deadlineDate || null,
      deadlineTime: deadlineDate && deadlineTime ? deadlineTime : null,
      estimatedDurationMinutes: parsedEstimated,
      actualDurationMinutes: parsedActual,
      reminders,
      notes: notes.trim(),
      tags: parsedTags,
      isTodaysFocus,
    };

    setSubmitting(true);
    try {
      if (taskModal.editingTask) {
        await updateTask(taskModal.editingTask.id, payload);
      } else {
        await createTask(payload);
      }
      closeTaskModal();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setSubmitting(false);
    }
  };

  const previewTaskSlice = {
    deadlineDate: deadlineDate || null,
    deadlineTime: deadlineDate && deadlineTime ? deadlineTime : null,
    status,
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2
              id="task-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {isEdit ? 'Edit Task' : 'Create New Task'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEdit
                ? 'Update task details, deadline, and smart reminders.'
                : 'Capture a task with priority, schedule, project, and reminders.'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeTaskModal}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm dark:bg-rose-950/50 dark:border-rose-900 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {/* Title & Focus */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Task Title <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Complete Algorithms problem set 4"
                autoFocus
                className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
              />
            </div>

            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-medium text-amber-800 dark:text-amber-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isTodaysFocus}
                onChange={(e) => setIsTodaysFocus(e.target.checked)}
                className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
              />
              <Sparkles className="w-3.5 h-3.5" />
              <span>Pin to Today&apos;s Focus</span>
            </label>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summary of scope, deliverables, or acceptance criteria..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          </div>

          {/* Classification Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Category
              </label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="">Uncategorized</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Project
              </label>
              <select
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                <option value="">No Project</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as Priority)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {settings.tasks.priorityOrder.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Long-term goal
              <select
                value={goalId}
                onChange={(event) => setGoalId(event.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-normal normal-case text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="">No linked goal</option>
                {goals.map((goal) => <option key={goal.id} value={goal.id}>{goal.title}</option>)}
              </select>
            </label>
            <fieldset className="min-w-0">
              <legend className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Depends on
              </legend>
              <div className="mt-1.5 max-h-28 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2 dark:border-slate-700">
                {tasks.filter((task) => task.id !== taskModal.editingTask?.id).length === 0 ? (
                  <p className="text-xs text-slate-500">No other tasks to link.</p>
                ) : tasks.filter((task) => task.id !== taskModal.editingTask?.id).map((task) => (
                  <label key={task.id} className="flex items-center gap-2 text-xs font-normal normal-case text-slate-700 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={dependsOnTaskIds.includes(task.id)}
                      onChange={(event) => setDependsOnTaskIds((current) =>
                        event.target.checked
                          ? [...current, task.id]
                          : current.filter((id) => id !== task.id)
                      )}
                      className="accent-emerald-500"
                    />
                    <span className="truncate">{task.title}</span>
                    <span className="shrink-0 text-[10px] text-slate-500">{task.status}</span>
                  </label>
                ))}
              </div>
              <p className="mt-1 text-[10px] font-normal normal-case text-slate-500">
                The planner schedules prerequisites before this task.
              </p>
            </fieldset>
          </div>

          {/* Dates & Durations */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Start Date (Optional)
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Deadline Date
              </label>
              <input
                type="date"
                value={deadlineDate}
                onChange={(e) => setDeadlineDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Deadline Time (Optional)
              </label>
              <input
                type="time"
                value={deadlineTime}
                disabled={!deadlineDate}
                onChange={(e) => setDeadlineTime(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Est. Duration (mins)
              </label>
              <input
                type="number"
                min={0}
                step={5}
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(e.target.value)}
                placeholder="e.g., 45"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Actual Duration (mins)
              </label>
              <input
                type="number"
                min={0}
                step={5}
                value={actualMinutes}
                onChange={(e) => setActualMinutes(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="exam, dp, urgent"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Phase 2 Smart Reminders (Multiple Presets + Custom) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-300">
                  Smart Reminders ({reminders.length})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={addPresetReminder}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Preset</span>
                </button>
                <button
                  type="button"
                  onClick={addCustomReminder}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Custom</span>
                </button>
              </div>
            </div>

            {reminders.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No reminders configured. Add one or more preset lead times (5m–1d) or a custom
                date/time reminder.
              </p>
            ) : (
              <div className="space-y-2.5">
                {reminders.map((rem) => {
                  const triggerDate = computeReminderTriggerDate(previewTaskSlice, rem);
                  return (
                    <div
                      key={rem.id}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="checkbox"
                          checked={rem.enabled}
                          onChange={(e) =>
                            updateReminderItem(rem.id, { enabled: e.target.checked })
                          }
                          aria-label="Enable reminder"
                          className="rounded border-slate-300 text-indigo-600"
                        />

                        <select
                          value={rem.kind}
                          onChange={(e) => {
                            const kind = e.target.value as 'preset' | 'custom';
                            updateReminderItem(
                              rem.id,
                              kind === 'preset'
                                ? {
                                    kind: 'preset',
                                    offsetMinutes:
                                      settings.notifications.defaultReminderOffsetMinutes,
                                    customDateTime: null,
                                  }
                                : {
                                    kind: 'custom',
                                    offsetMinutes: null,
                                    customDateTime: rem.customDateTime ?? '',
                                  }
                            );
                          }}
                          aria-label="Reminder mode"
                          className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="preset">Preset Lead Time</option>
                          <option value="custom">Custom Date &amp; Time</option>
                        </select>

                        {rem.kind === 'preset' ? (
                          <select
                            value={String(rem.offsetMinutes ?? 30)}
                            onChange={(e) =>
                              updateReminderItem(rem.id, {
                                offsetMinutes: Number(e.target.value),
                              })
                            }
                            aria-label="Reminder preset"
                            className="flex-1 min-w-[145px] px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                          >
                            {REMINDER_PRESETS.map((p) => (
                              <option key={p.value} value={p.value}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="datetime-local"
                            value={rem.customDateTime ?? ''}
                            onChange={(e) =>
                              updateReminderItem(rem.id, {
                                customDateTime: e.target.value,
                              })
                            }
                            aria-label="Custom reminder date and time"
                            className="flex-1 min-w-[175px] px-2.5 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                          />
                        )}

                        <select
                          value={rem.channel}
                          onChange={(e) =>
                            updateReminderItem(rem.id, {
                              channel: e.target.value as TaskReminderItem['channel'],
                            })
                          }
                          aria-label="Reminder channel"
                          className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                        >
                          <option value="both">Desktop + In-App</option>
                          <option value="desktop">Desktop Only</option>
                          <option value="in-app">In-App Only</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => removeReminderItem(rem.id)}
                          aria-label="Remove reminder"
                          className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="text-[11px] text-slate-500 dark:text-slate-400 pl-6">
                        {rem.enabled
                          ? `Scheduled trigger: ${formatTriggerDisplay(triggerDate)}`
                          : 'Paused'}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400 mb-1.5">
              Notes
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Implementation notes, links, reminders, or context..."
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={closeTaskModal}
              className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white shadow-xs cursor-pointer"
            >
              {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
