import React, { useRef, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Database,
  Download,
  Info,
  RotateCcw,
  Send,
  ShieldCheck,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type {
  DashboardWidgetId,
  NotificationSettings,
  PersistedSnapshot,
  ReminderPresetMinutes,
  SortDirection,
  TaskSortField,
} from '../types/domain';
import { formatDateTimeIso } from '../utils/date';
import { REMINDER_PRESETS } from '../utils/reminders';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { DEFAULT_SETTINGS } from '../storage/seedData';
import { validateBackup } from '../utils/backup';
import { createCsv, downloadTextFile } from '../utils/csvExport';

const DASHBOARD_WIDGETS: Array<{ id: DashboardWidgetId; label: string }> = [
  { id: 'welcome', label: 'Command summary' },
  { id: 'metrics', label: 'Task metrics' },
  { id: 'analytics', label: '7-day analytics' },
  { id: 'planner', label: 'Today planner and workload' },
  { id: 'radar', label: 'Deadline radar' },
  { id: 'focus-upcoming', label: "Today's focus and upcoming tasks" },
  { id: 'projects', label: 'Project progress' },
];

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const SettingsPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    categories,
    tasks,
    projects,
    historyEvents,
    dailyProductivityRecords,
    focusSessions,
    notificationLogs,
    notificationEnv,
    requestNotificationPermission,
    triggerTestNotification,
    clearNotificationLogs,
    storageKind,
    openCategoryModal,
    exportSnapshot,
    importSnapshot,
    resetToSampleData,
    clearAllTasksAndProjects,
    setActivePage,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmAction, setConfirmAction] = useState<'reset' | 'clear' | null>(null);
  const [pendingImport, setPendingImport] = useState<PersistedSnapshot | null>(null);

  const notif = settings.notifications;

  const updateNotif = (patch: Partial<NotificationSettings>) =>
    updateSettings({
      notifications: {
        ...notif,
        ...patch,
      },
    });

  const updateTaskPreferences = (patch: Partial<typeof settings.tasks>) =>
    void updateSettings({ tasks: { ...settings.tasks, ...patch } });
  const updatePlannerPreferences = (patch: Partial<typeof settings.planner>) =>
    void updateSettings({ planner: { ...settings.planner, ...patch } });
  const updateWorkloadPreferences = (patch: Partial<typeof settings.workload>) =>
    void updateSettings({ workload: { ...settings.workload, ...patch } });
  const updateWorkloadThreshold = (
    field: 'lightMaxRatio' | 'moderateMaxRatio' | 'heavyMaxRatio',
    percentage: number
  ) => {
    if (!Number.isFinite(percentage)) return;
    const ratio = Math.max(0.01, Math.min(5, percentage / 100));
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

  const moveDashboardWidget = (id: DashboardWidgetId, offset: -1 | 1) => {
    const order = [...settings.dashboard.order];
    const currentIndex = order.indexOf(id);
    const nextIndex = currentIndex + offset;
    if (currentIndex < 0 || nextIndex < 0 || nextIndex >= order.length) return;
    [order[currentIndex], order[nextIndex]] = [order[nextIndex], order[currentIndex]];
    void updateSettings({ dashboard: { ...settings.dashboard, order } });
  };

  const toggleDashboardWidget = (id: DashboardWidgetId) => {
    const hiddenWidgets = settings.dashboard.hiddenWidgets.includes(id)
      ? settings.dashboard.hiddenWidgets.filter((widget) => widget !== id)
      : [...settings.dashboard.hiddenWidgets, id];
    void updateSettings({ dashboard: { ...settings.dashboard, hiddenWidgets } });
  };

  const handleRequestPermission = async () => {
    const result = await requestNotificationPermission();
    setStatusMessage({
      type: result === 'granted' ? 'success' : 'error',
      text:
        result === 'granted'
          ? 'Desktop notification permission granted.'
          : result === 'denied'
            ? 'Browser notification permission is blocked. You can still receive in-app banners or allow notifications in browser site settings.'
            : `Notification permission status: ${result}.`,
    });
  };

  const handleTestNotification = async () => {
    const entry = await triggerTestNotification();
    setStatusMessage({
      type: entry.status === 'failed' ? 'error' : 'success',
      text:
        entry.status === 'delivered'
          ? `Test notification delivered via ${entry.channelUsed} + in-app toast.`
          : `Test delivered in-app (${entry.status}${
              entry.errorMessage ? `: ${entry.errorMessage}` : ''
            }).`,
    });
  };

  const handleExport = async () => {
    const snap = await exportSnapshot();
    downloadTextFile(
      `command-center-backup-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(snap, null, 2),
      'application/json'
    );
    setStatusMessage({ type: 'success', text: 'Backup exported successfully.' });
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 50 * 1024 * 1024) throw new Error('Backup exceeds the 50 MB import limit.');
      const raw = await file.text();
      const parsed: unknown = JSON.parse(raw);
      validateBackup(parsed);
      setPendingImport(parsed);
      setStatusMessage({
        type: 'error',
        text: 'Backup validated. Restoring replaces local data; confirm to download a safety backup and continue.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to import backup.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async () => {
    if (!pendingImport) return;
    try {
      const current = await exportSnapshot();
      downloadTextFile(
        `command-center-before-restore-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify(current, null, 2),
        'application/json'
      );
      await importSnapshot(pendingImport);
      setPendingImport(null);
      setStatusMessage({
        type: 'success',
        text: 'Backup restored. A safety backup of the replaced local data was downloaded.',
      });
    } catch (err) {
      setStatusMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to restore backup.',
      });
    }
  };

  const exportCsv = (filename: string, headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>) => {
    downloadTextFile(
      `${filename}-${new Date().toISOString().slice(0, 10)}.csv`,
      createCsv(headers, rows),
      'text/csv;charset=utf-8'
    );
  };

  const exportTasksCsv = () => exportCsv('command-center-tasks', [
    'id', 'title', 'description', 'priority', 'status', 'category', 'project',
    'createdAt', 'plannedDate', 'deadlineDate', 'deadlineTime',
    'estimatedMinutes', 'actualMinutes', 'completedAt', 'tags', 'notes',
  ], tasks.map((task) => [
    task.id, task.title, task.description, task.priority, task.status,
    categories.find((category) => category.id === task.categoryId)?.name ?? '',
    projects.find((project) => project.id === task.projectId)?.name ?? '',
    task.createdAt, task.plannedDate, task.deadlineDate, task.deadlineTime,
    task.estimatedDurationMinutes, task.actualDurationMinutes, task.completedAt,
    task.tags.join('; '), task.notes,
  ]));

  const exportProjectsCsv = () => exportCsv('command-center-projects', [
    'id', 'name', 'description', 'status', 'priority', 'startDate', 'deadline', 'createdAt', 'updatedAt',
  ], projects.map((project) => [
    project.id, project.name, project.description, project.status, project.priority,
    project.startDate, project.deadline, project.createdAt, project.updatedAt,
  ]));

  const exportCategoriesCsv = () => exportCsv('command-center-categories', [
    'id', 'name', 'color', 'createdAt', 'updatedAt',
  ], categories.map((category) => [
    category.id, category.name, category.color, category.createdAt, category.updatedAt,
  ]));

  const exportHistoryCsv = () => exportCsv('command-center-task-events', [
    'id', 'timestamp', 'type', 'entityType', 'entityId', 'entityTitle',
    'previousValue', 'newValue', 'metadata',
  ], historyEvents.map((event) => [
    event.id, event.timestamp, event.type, event.entityType, event.entityId, event.entityTitle,
    event.previousValue, event.newValue, JSON.stringify(event.metadata ?? {}),
  ]));

  const exportDailyRecordsCsv = () => exportCsv('command-center-daily-history', [
    'date', 'plannedTasks', 'completedTasks', 'pendingTasks', 'carriedForwardTasks',
    'completionPercentage', 'estimatedWorkloadMinutes', 'focusSessions', 'focusMinutes', 'notes',
  ], dailyProductivityRecords.map((record) => [
    record.date, record.plannedTasks.length, record.completedTasks.length,
    record.pendingTasks.length, record.carriedForwardTasks.length, record.completionPercentage,
    record.estimatedWorkloadMinutes, record.focusSessionsCompleted,
    record.focusSessionsMinutes, record.notes,
  ]));

  const exportFocusSessionsCsv = () => exportCsv('command-center-focus-sessions', [
    'id', 'startedAt', 'completedAt', 'durationMinutes', 'taskId', 'taskTitle', 'projectId',
  ], focusSessions.map((session) => [
    session.id, session.startedAt, session.completedAt, session.durationMinutes,
    session.taskId, session.taskTitle, session.projectId,
  ]));

  return (
    <div className="max-w-4xl space-y-6">
      {statusMessage && (
        <div
          className={`px-4 py-3 rounded-xl border text-sm ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 border-rose-200 text-rose-700 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Phase 2: Smart Notification Settings */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Desktop &amp; Smart Notification Settings
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Configure Windows desktop alerts, reminder defaults, quiet hours, and summary schedules.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={notif.enabled}
              onChange={(e) => updateNotif({ enabled: e.target.checked })}
              aria-label="Enable notifications"
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>{notif.enabled ? 'Notifications Enabled' : 'Notifications Disabled'}</span>
          </label>
        </div>

        {/* Permission & Service Worker Status Card */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="text-slate-700 dark:text-slate-200">
                Browser Permission:
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border ${
                  notificationEnv.permission === 'granted'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                    : notificationEnv.permission === 'denied'
                      ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                      : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                }`}
              >
                {notificationEnv.permission}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                SW: {notificationEnv.serviceWorkerRegistered ? 'Registered' : 'Not active'}
              </span>
              {notificationEnv.isStandalonePwa && (
                <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300">
                  PWA Standalone
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Uses Service Worker Notifications + Notifications API with IndexedDB deduplication.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRequestPermission}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Request Permission</span>
            </button>
            <button
              type="button"
              onClick={handleTestNotification}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Test Notification</span>
            </button>
          </div>
        </div>

        {/* Defaults & Duplicate Prevention */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Default Reminder Lead Time
            </label>
            <select
              value={String(notif.defaultReminderOffsetMinutes)}
              onChange={(e) =>
                updateNotif({
                  defaultReminderOffsetMinutes: Number(e.target.value) as ReminderPresetMinutes,
                })
              }
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              {REMINDER_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
              Default Delivery Channel
            </label>
            <select
              value={notif.defaultReminderChannel}
              onChange={(e) =>
                updateNotif({
                  defaultReminderChannel: e.target.value as NotificationSettings['defaultReminderChannel'],
                })
              }
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="both">Desktop + In-App</option>
              <option value="desktop">Desktop Only</option>
              <option value="in-app">In-App Only</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
                Duplicate Prevention
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Persist dedupe keys in IndexedDB
              </div>
            </div>
            <input
              type="checkbox"
              checked={notif.duplicatePrevention}
              onChange={(e) => updateNotif({ duplicatePrevention: e.target.checked })}
              aria-label="Enable duplicate notification prevention"
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 cursor-pointer"
            />
          </div>
        </div>

        {/* Quiet Hours */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Quiet Hours
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Suppress notifications during rest hours (supports overnight windows like 22:00–07:00).
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={notif.quietHours.enabled}
                onChange={(e) =>
                  updateNotif({
                    quietHours: { ...notif.quietHours, enabled: e.target.checked },
                  })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Enable Quiet Hours</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">Start Time</label>
              <input
                type="time"
                value={notif.quietHours.startTime}
                disabled={!notif.quietHours.enabled}
                onChange={(e) =>
                  updateNotif({
                    quietHours: { ...notif.quietHours, startTime: e.target.value },
                  })
                }
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">End Time</label>
              <input
                type="time"
                value={notif.quietHours.endTime}
                disabled={!notif.quietHours.enabled}
                onChange={(e) =>
                  updateNotif({
                    quietHours: { ...notif.quietHours, endTime: e.target.value },
                  })
                }
                className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 pt-4 cursor-pointer">
              <input
                type="checkbox"
                checked={notif.quietHours.allowCriticalDuringQuietHours}
                disabled={!notif.quietHours.enabled}
                onChange={(e) =>
                  updateNotif({
                    quietHours: {
                      ...notif.quietHours,
                      allowCriticalDuringQuietHours: e.target.checked,
                    },
                  })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Allow Critical priority bypass</span>
            </label>
          </div>
        </div>

        {/* Notification Types & Summary Schedules */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Notification Types &amp; Summaries
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">Task Reminders</div>
                <div className="text-[11px] text-slate-500">Per-task preset &amp; custom alerts</div>
              </div>
              <input
                type="checkbox"
                checked={notif.types.taskReminders}
                onChange={(e) =>
                  updateNotif({ types: { ...notif.types, taskReminders: e.target.checked } })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">Scheduled Task Reminders</div>
                <div className="text-[11px] text-slate-500">Alert when planned workday tasks are due to start</div>
              </div>
              <input
                type="checkbox"
                checked={notif.types.scheduledTaskReminders}
                onChange={(e) =>
                  updateNotif({ types: { ...notif.types, scheduledTaskReminders: e.target.checked } })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">Workload Warnings</div>
                <div className="text-[11px] text-slate-500">Daily alert for overloaded planned days</div>
              </div>
              <input
                type="checkbox"
                checked={notif.types.workloadWarnings}
                onChange={(e) =>
                  updateNotif({ types: { ...notif.types, workloadWarnings: e.target.checked } })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
            </label>

            <label className="flex items-center justify-between p-3 rounded-lg border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">
                  Overdue Reminders
                </div>
                <div className="text-[11px] text-slate-500">Daily alert for past-due active tasks</div>
              </div>
              <input
                type="checkbox"
                checked={notif.types.overdueReminders}
                onChange={(e) =>
                  updateNotif({ types: { ...notif.types, overdueReminders: e.target.checked } })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
            </label>

            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notif.types.dailyMorningSummary}
                  onChange={(e) =>
                    updateNotif({
                      types: { ...notif.types, dailyMorningSummary: e.target.checked },
                    })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    Daily Morning Summary
                  </div>
                  <div className="text-[11px] text-slate-500">Today, workload &amp; critical digest</div>
                </div>
              </label>
              <input
                type="time"
                value={notif.types.morningSummaryTime}
                disabled={!notif.types.dailyMorningSummary}
                onChange={(e) =>
                  updateNotif({
                    types: { ...notif.types, morningSummaryTime: e.target.value },
                  })
                }
                className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50"
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notif.types.upcomingDeadlinesSummary}
                  onChange={(e) =>
                    updateNotif({
                      types: { ...notif.types, upcomingDeadlinesSummary: e.target.checked },
                    })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    Upcoming Deadlines Summary
                  </div>
                  <div className="text-[11px] text-slate-500">Midday 3-day &amp; 7-day horizon</div>
                </div>
              </label>
              <input
                type="time"
                value={notif.types.upcomingSummaryTime}
                disabled={!notif.types.upcomingDeadlinesSummary}
                onChange={(e) =>
                  updateNotif({
                    types: { ...notif.types, upcomingSummaryTime: e.target.value },
                  })
                }
                className="px-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50"
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 dark:border-slate-800 md:col-span-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notif.types.endOfDaySummary}
                  onChange={(e) =>
                    updateNotif({
                      types: { ...notif.types, endOfDaySummary: e.target.checked },
                    })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    End-of-Day Summary
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Daily completions recap and tomorrow&apos;s queue
                  </div>
                </div>
              </label>
              <input
                type="time"
                value={notif.types.endOfDaySummaryTime}
                disabled={!notif.types.endOfDaySummary}
                onChange={(e) =>
                  updateNotif({
                    types: { ...notif.types, endOfDaySummaryTime: e.target.value },
                  })
                }
                className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 disabled:opacity-50"
              />
            </div>
          </div>
        </div>

        {/* Supported Windows Operating Conditions */}
        <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-4 space-y-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-800 dark:text-indigo-300">
            <Info className="w-4 h-4" />
            <span>Supported Windows Notification Operating Conditions</span>
          </div>
          <ul className="text-xs text-slate-600 dark:text-slate-300 list-disc pl-5 space-y-1">
            <li>
              <strong>Active / Minimized Browser or Installed Windows PWA:</strong> Windows desktop
              notifications fire via the Service Worker Notifications API when permission is granted
              and Windows Focus Assist is not blocking browser notifications.
            </li>
            <li>
              <strong>Sleep / Tab Wake Recovery:</strong> Timestamp-based scheduling evaluates missed
              reminders within a 24h window upon page focus or visibility resume without duplicating
              already-sent alerts.
            </li>
            <li>
              <strong>When Browser Is Fully Closed:</strong> Because this app does not use an external
              Web Push server, notifications cannot wake a completely terminated browser
              process. Install as a Windows Edge/Chrome PWA and keep background apps enabled if you
              want persistent background checks.
            </li>
          </ul>
        </div>

        {/* Recent Notification Log */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Recent Notification Delivery Log ({notificationLogs.length})
            </h3>
            {notificationLogs.length > 0 && (
              <button
                type="button"
                onClick={() => void clearNotificationLogs()}
                className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
              >
                Clear Log
              </button>
            )}
          </div>
          {notificationLogs.length === 0 ? (
            <p className="text-xs text-slate-500">No deliveries logged yet.</p>
          ) : (
            <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {notificationLogs.slice(0, 12).map((log) => (
                <div
                  key={log.id}
                  className="px-3.5 py-2.5 text-xs flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {log.title}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {formatDateTimeIso(log.timestamp)} • channel: {log.channelUsed}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium shrink-0 ${
                      log.status === 'delivered'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : log.status === 'suppressed-quiet-hours'
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    {log.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Appearance & Defaults */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Workspace Preferences
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Personalize visual appearance and task list behavior.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Theme
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Choose light, dark, or follow your operating system.
              </div>
            </div>
            <select
              aria-label="Color theme"
              value={settings.theme}
              onChange={(event) => updateSettings({ theme: event.target.value as typeof settings.theme })}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="light">Light</option><option value="dark">Dark</option><option value="system">System</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <label htmlFor="accent-color" className="block text-sm font-medium text-slate-900 dark:text-slate-100">Accent color</label>
            <select
              id="accent-color"
              value={settings.accentColor}
              onChange={(event) => updateSettings({ accentColor: event.target.value as typeof settings.accentColor })}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
            >
              <option value="blue">Blue</option><option value="teal">Green</option><option value="amber">Yellow</option>
            </select>
            <span className="inline-block h-5 w-5 rounded-full" style={{ backgroundColor: 'var(--pcc-accent)' }} aria-label={`${settings.accentColor} accent preview`} />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                Focus Completed Items
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Keep completed items visible in Today&apos;s Focus
              </div>
            </div>
            <input
              type="checkbox"
              checked={settings.showCompletedInFocus}
              onChange={(e) => updateSettings({ showCompletedInFocus: e.target.checked })}
              aria-label="Show completed items in Today's Focus"
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <label className="block text-sm font-medium text-slate-900 dark:text-slate-100">
              Default Task Sort Field
            </label>
            <select
              value={settings.defaultSortField}
              onChange={(e) =>
                updateSettings({ defaultSortField: e.target.value as TaskSortField })
              }
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
            >
              <option value="deadline">Deadline</option>
              <option value="priority">Priority</option>
              <option value="createdAt">Creation Date</option>
              <option value="status">Status</option>
              <option value="title">Title</option>
              <option value="estimatedDuration">Estimated Duration</option>
            </select>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2">
            <label className="block text-sm font-medium text-slate-900 dark:text-slate-100">
              Default Sort Direction
            </label>
            <select
              value={settings.defaultSortDirection}
              onChange={(e) =>
                updateSettings({ defaultSortDirection: e.target.value as SortDirection })
              }
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200"
            >
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
          </div>
        </div>
      </section>

      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
        <div>
          <h2 className="text-base font-semibold">Dashboard</h2>
          <p className="text-xs text-slate-500">Choose visible widgets and their display order. Use the arrows to reorder reliably on any device.</p>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {settings.dashboard.order.map((id, index) => {
            const widget = DASHBOARD_WIDGETS.find((item) => item.id === id);
            if (!widget) return null;
            return (
              <div key={id} className="flex items-center gap-3 py-2.5">
                <input type="checkbox" checked={!settings.dashboard.hiddenWidgets.includes(id)} onChange={() => toggleDashboardWidget(id)} aria-label={`Show ${widget.label}`} className="rounded border-slate-300 text-indigo-600" />
                <span className="flex-1 text-sm">{widget.label}</span>
                <button type="button" disabled={index === 0} onClick={() => moveDashboardWidget(id, -1)} aria-label={`Move ${widget.label} up`} className="rounded border px-2 py-1 text-xs disabled:opacity-30 dark:border-slate-700">↑</button>
                <button type="button" disabled={index === settings.dashboard.order.length - 1} onClick={() => moveDashboardWidget(id, 1)} aria-label={`Move ${widget.label} down`} className="rounded border px-2 py-1 text-xs disabled:opacity-30 dark:border-slate-700">↓</button>
              </div>
            );
          })}
        </div>
        <button type="button" onClick={() => updateSettings({ dashboard: DEFAULT_SETTINGS.dashboard })} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800">Restore default dashboard</button>
      </section>

      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold">Tasks &amp; priorities</h2>
          <p className="text-xs text-slate-500">Set defaults for new tasks and choose how the task list is presented.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Default task view
            <select value={settings.tasks.defaultTaskView} onChange={(event) => updateTaskPreferences({ defaultTaskView: event.target.value as typeof settings.tasks.defaultTaskView })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
              <option value="comfortable">Comfortable</option><option value="compact">Compact</option>
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Default category for new tasks
            <select value={settings.tasks.defaultCategoryId ?? ''} onChange={(event) => updateTaskPreferences({ defaultCategoryId: event.target.value || null })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">
              <option value="">No default</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Default estimated duration (minutes)
            <input type="number" min="1" max="1440" value={settings.workload.defaultEstimatedDurationMinutes} onChange={(event) => updateWorkloadPreferences({ defaultEstimatedDurationMinutes: Math.max(1, Number(event.target.value) || 1) })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3 text-xs">Add the default reminder to new tasks<input type="checkbox" checked={settings.tasks.defaultReminderEnabled} onChange={(event) => updateTaskPreferences({ defaultReminderEnabled: event.target.checked })} /></label>
          <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3 text-xs">Show priority column<input type="checkbox" checked={settings.tasks.displayPriority} onChange={(event) => updateTaskPreferences({ displayPriority: event.target.checked })} /></label>
          <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-700 p-3 text-xs">Show deadline time<input type="checkbox" checked={settings.tasks.displayDeadlineTime} onChange={(event) => updateTaskPreferences({ displayDeadlineTime: event.target.checked })} /></label>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4">
          <h3 className="text-sm font-medium">Priority display order</h3>
          <p className="mt-1 text-xs text-slate-500">Changes display and sorting order only; stored priority values remain unchanged.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {settings.tasks.priorityOrder.map((priority, index) => (
              <div key={priority} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs">
                {priority}
                <button type="button" disabled={index === 0} onClick={() => {
                  const order = [...settings.tasks.priorityOrder];
                  [order[index - 1], order[index]] = [order[index], order[index - 1]];
                  updateTaskPreferences({ priorityOrder: order });
                }} aria-label={`Move ${priority} priority up`} className="disabled:opacity-30">↑</button>
                <button type="button" disabled={index === settings.tasks.priorityOrder.length - 1} onClick={() => {
                  const order = [...settings.tasks.priorityOrder];
                  [order[index + 1], order[index]] = [order[index], order[index + 1]];
                  updateTaskPreferences({ priorityOrder: order });
                }} aria-label={`Move ${priority} priority down`} className="disabled:opacity-30">↓</button>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => updateTaskPreferences({ priorityOrder: DEFAULT_SETTINGS.tasks.priorityOrder })} className="mt-3 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs">Restore priority order</button>
        </div>
      </section>

      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold">Workload</h2>
          <p className="text-xs text-slate-500">Capacity and hours are planning preferences; they do not alter task deadlines.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Daily capacity (minutes)<input type="number" min="30" max="1440" value={settings.workload.dailyCapacityMinutes} onChange={(event) => updateWorkloadPreferences({ dailyCapacityMinutes: Math.max(30, Number(event.target.value) || 30) })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" /></label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Fallback estimate (minutes)<input type="number" min="1" max="1440" value={settings.workload.unestimatedFallbackMinutes} onChange={(event) => updateWorkloadPreferences({ unestimatedFallbackMinutes: Math.max(1, Number(event.target.value) || 1) })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" /></label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Workday starts<input type="time" value={settings.workload.workingHoursStart} onChange={(event) => updateWorkloadPreferences({ workingHoursStart: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" /></label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Workday ends<input type="time" value={settings.workload.workingHoursEnd} onChange={(event) => updateWorkloadPreferences({ workingHoursEnd: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" /></label>
        </div>
        <div>
          <h3 className="text-xs font-semibold">Working days</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {WEEKDAYS.map((day, index) => (
              <label key={day} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs">
                <input type="checkbox" checked={settings.workload.workingDays.includes(index)} onChange={(event) => {
                  const workingDays = event.target.checked
                    ? [...settings.workload.workingDays, index].sort()
                    : settings.workload.workingDays.filter((item) => item !== index);
                  updateWorkloadPreferences({ workingDays });
                }} />{day.slice(0, 3)}
              </label>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {([
            ['Light threshold', 'lightMaxRatio'],
            ['Moderate threshold', 'moderateMaxRatio'],
            ['Heavy threshold', 'heavyMaxRatio'],
          ] as const).map(([label, key]) => (
            <label key={key} className="text-xs font-medium text-slate-600 dark:text-slate-300">{label} (% capacity)
              <input type="number" min="1" max="500" value={Math.round(settings.workload[key] * 100)} onChange={(event) => updateWorkloadThreshold(key, Number(event.target.value))} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
            </label>
          ))}
        </div>
      </section>

      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold">Planner &amp; Focus</h2>
          <p className="text-xs text-slate-500">Choose calendar defaults and personal planning targets.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Planner overview
            <select value={settings.planner.preferredPlannerView} onChange={(event) => updatePlannerPreferences({ preferredPlannerView: event.target.value as typeof settings.planner.preferredPlannerView })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"><option value="day">Daily</option><option value="week">Weekly</option></select>
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Default calendar view
            <select value={settings.planner.defaultCalendarView} onChange={(event) => updatePlannerPreferences({ defaultCalendarView: event.target.value as typeof settings.planner.defaultCalendarView })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2"><option value="month">Month</option><option value="week">Week</option><option value="day">Day</option><option value="deadlines">Deadlines</option><option value="workload">Workload</option></select>
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Week starts on
            <select value={settings.planner.weekStartDay} onChange={(event) => updatePlannerPreferences({ weekStartDay: Number(event.target.value) })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2">{WEEKDAYS.map((day, index) => <option key={day} value={index}>{day}</option>)}</select>
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Default daily task goal
            <input type="number" min="1" max="100" value={settings.planner.dailyGoalTarget} onChange={(event) => updatePlannerPreferences({ dailyGoalTarget: Math.max(1, Number(event.target.value) || 1) })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Focus session length (minutes)
            <input type="number" min="5" max="180" value={settings.focus.sessionLengthMinutes} onChange={(event) => void updateSettings({ focus: { ...settings.focus, sessionLengthMinutes: Math.max(5, Number(event.target.value) || 5) } })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Break duration (minutes)
            <input type="number" min="1" max="60" value={settings.focus.breakLengthMinutes} onChange={(event) => void updateSettings({ focus: { ...settings.focus, breakLengthMinutes: Math.max(1, Math.min(60, Number(event.target.value) || 1)) } })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Daily focus target (minutes)
            <input type="number" min="0" max="1440" value={settings.focus.dailyTargetMinutes} onChange={(event) => void updateSettings({ focus: { ...settings.focus, dailyTargetMinutes: Math.max(0, Number(event.target.value) || 0) } })} className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2" />
          </label>
        </div>
        <p className="text-xs text-slate-500">Focus preferences are stored for future timer integration; this application does not currently track timed focus sessions.</p>
      </section>

      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-base font-semibold">Projects</h2><p className="text-xs text-slate-500">Manage projects and their task assignments.</p></div>
        <button type="button" onClick={() => setActivePage('projects')} className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium">Open projects ({projects.length})</button>
      </section>

      {/* Categories Section */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Categories ({categories.length})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage custom categories and color tags for your tasks.
            </p>
          </div>
          <button
            type="button"
            onClick={openCategoryModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
          >
            <Tag className="w-3.5 h-3.5" />
            <span>Open Category Manager</span>
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <span
              key={cat.id}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50/70 dark:bg-slate-800/50"
            >
              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
              <span>{cat.name}</span>
            </span>
          ))}
        </div>
      </section>

      {/* Account Data & Backup */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Account Workspace & Backup
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {storageKind === 'supabase'
                ? 'Workspace data is synced to your authenticated Supabase account. Export a backup before restoring or clearing data.'
                : 'Workspace records are stored in this browser on your PC. Export a backup before restoring or clearing data.'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
            <Database className="w-3.5 h-3.5" />
            <span>{storageKind === 'supabase' ? 'Supabase Cloud Active' : storageKind === 'indexeddb' ? 'IndexedDB Active' : 'LocalStorage Active'}</span>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200 dark:border-slate-800">
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{tasks.length}</div>
            <div className="text-[11px] text-slate-500">Tasks</div>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200 dark:border-slate-800">
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{projects.length}</div>
            <div className="text-[11px] text-slate-500">Projects</div>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200 dark:border-slate-800">
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{categories.length}</div>
            <div className="text-[11px] text-slate-500">Categories</div>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200 dark:border-slate-800">
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {historyEvents.length}
            </div>
            <div className="text-[11px] text-slate-500">History Events</div>
          </div>
          <div className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3 border border-slate-200 dark:border-slate-800">
            <div className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {dailyProductivityRecords.length}
            </div>
            <div className="text-[11px] text-slate-500">Daily Snapshots</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON Backup</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON Backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          <div className="w-full border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Export reusable CSV data</h3>
            <p className="mt-1 text-[11px] text-slate-500">CSV files contain the selected record fields and can be opened in spreadsheet software.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={exportTasksCsv} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">Tasks CSV</button>
              <button type="button" onClick={exportProjectsCsv} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">Projects CSV</button>
              <button type="button" onClick={exportCategoriesCsv} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">Categories CSV</button>
              <button type="button" onClick={exportHistoryCsv} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">Task events CSV</button>
              <button type="button" onClick={exportDailyRecordsCsv} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">Daily history CSV</button>
              <button type="button" onClick={exportFocusSessionsCsv} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs dark:border-slate-700">Focus sessions CSV</button>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setConfirmAction('reset')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Sample Data</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmAction('clear')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Tasks &amp; Projects</span>
          </button>
        </div>
      </section>

      <ConfirmDialog
        open={confirmAction === 'reset'}
        title="Reset to sample data?"
        description="This will replace your current tasks, projects, categories, and logs with the sample dataset."
        confirmLabel="Reset Sample Data"
        tone="primary"
        onConfirm={async () => {
          await resetToSampleData();
          setConfirmAction(null);
          setStatusMessage({ type: 'success', text: 'Sample dataset restored.' });
        }}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={confirmAction === 'clear'}
        title="Clear all tasks and projects?"
        description="This will remove all tasks, projects, categories, task history, plans, daily snapshots, focus sessions, and notification logs. This cannot be undone without a backup."
        confirmLabel="Clear Everything"
        tone="danger"
        onConfirm={async () => {
          await clearAllTasksAndProjects();
          setConfirmAction(null);
          setStatusMessage({ type: 'success', text: 'All tasks and projects cleared.' });
        }}
        onCancel={() => setConfirmAction(null)}
      />

      <ConfirmDialog
        open={pendingImport !== null}
        title="Restore this backup?"
        description="Restoring replaces all local tasks, projects, categories, history, plans, focus sessions, notification settings, and preferences. A JSON safety backup of the current data will be downloaded first. Keep both files somewhere safe."
        confirmLabel="Download safety backup & restore"
        tone="danger"
        onConfirm={() => { void handleConfirmImport(); }}
        onCancel={() => setPendingImport(null)}
      />
    </div>
  );
};
