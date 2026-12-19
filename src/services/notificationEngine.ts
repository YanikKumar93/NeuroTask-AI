import type {
  AppSettings,
  DailyPlan,
  NotificationCategoryType,
  NotificationLogEntry,
  Priority,
  Task,
} from '../types/domain';
import {
  addDaysToDateString,
  formatCountdown,
  formatDuration,
  formatRelativeDate,
  formatTimeDisplay,
  getCurrentTimeString,
  getTodayDateString,
  isTimeWithinQuietHours,
} from '../utils/date';
import {
  buildRadarEntries,
  computeDeadlineOverview,
  generateDailySummaryReport,
} from '../utils/deadlineRadar';
import { computeReminderTriggerDate, formatOffsetLabel } from '../utils/reminders';
import { evaluateDayWorkload } from '../utils/workload';

export interface NotificationEnvironmentStatus {
  notificationsSupported: boolean;
  permission: NotificationPermission | 'unsupported';
  serviceWorkerSupported: boolean;
  serviceWorkerRegistered: boolean;
  periodicSyncSupported: boolean;
  isStandalonePwa: boolean;
}

export interface CandidateNotification {
  dedupeKey: string;
  type: NotificationCategoryType;
  taskId: string | null;
  title: string;
  body: string;
  priority: Priority | null;
  preferredChannel: 'in-app' | 'desktop' | 'both';
}

const inFlightDedupeKeys = new Set<string>();
let swRegistration: ServiceWorkerRegistration | null = null;

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  if (swRegistration) return swRegistration;

  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    swRegistration = reg;

    // Attempt Periodic Background Sync registration if supported (installed PWA on Edge/Chrome)
    const regAny = reg as ServiceWorkerRegistration & {
      periodicSync?: { register: (tag: string, opts: { minInterval: number }) => Promise<void> };
    };
    if (regAny.periodicSync) {
      try {
        await regAny.periodicSync.register('pcc-reminder-check', {
          minInterval: 15 * 60 * 1000,
        });
      } catch {
        // Periodic sync permission may not be granted unless installed as PWA; ignore silently.
      }
    }

    return reg;
  } catch {
    return null;
  }
}

export function getNotificationEnvironmentStatus(): NotificationEnvironmentStatus {
  const notificationsSupported = typeof window !== 'undefined' && 'Notification' in window;
  const permission: NotificationPermission | 'unsupported' = notificationsSupported
    ? Notification.permission
    : 'unsupported';
  const serviceWorkerSupported =
    typeof window !== 'undefined' && 'serviceWorker' in navigator;
  const periodicSyncSupported =
    typeof window !== 'undefined' &&
    'ServiceWorkerRegistration' in window &&
    'periodicSync' in ServiceWorkerRegistration.prototype;

  const isStandalonePwa =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)')?.matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true);

  return {
    notificationsSupported,
    permission,
    serviceWorkerSupported,
    serviceWorkerRegistered: Boolean(swRegistration),
    periodicSyncSupported,
    isStandalonePwa,
  };
}

export async function requestDesktopPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  return Notification.requestPermission();
}

async function dispatchOsNotification(
  candidate: CandidateNotification,
  onOpenTask?: (taskId: string) => void
): Promise<{ channelUsed: 'service-worker' | 'notification-api' | 'none'; error?: string }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { channelUsed: 'none', error: 'Browser Notifications API unsupported.' };
  }
  if (Notification.permission !== 'granted') {
    return { channelUsed: 'none', error: `Notification permission is "${Notification.permission}".` };
  }

  // Prefer Service Worker showNotification (integrates with Windows Action Center & notificationclick)
  const reg = swRegistration ?? (await registerNotificationServiceWorker());
  if (reg && typeof reg.showNotification === 'function') {
    try {
      await reg.showNotification(candidate.title, {
        body: candidate.body,
        icon: '/icon.svg',
        badge: '/icon.svg',
        tag: candidate.dedupeKey,
        requireInteraction: candidate.priority === 'Critical',
        data: { taskId: candidate.taskId, priority: candidate.priority },
      });
      return { channelUsed: 'service-worker' };
    } catch (err) {
      // Fall back to direct Notification constructor below
      const fallbackMsg = err instanceof Error ? err.message : String(err);
      try {
        const n = new Notification(candidate.title, {
          body: candidate.body,
          icon: '/icon.svg',
          tag: candidate.dedupeKey,
        });
        if (candidate.taskId && onOpenTask) {
          n.onclick = () => {
            window.focus();
            onOpenTask(candidate.taskId!);
            n.close();
          };
        }
        return { channelUsed: 'notification-api' };
      } catch (err2) {
        return {
          channelUsed: 'none',
          error: `${fallbackMsg} / ${err2 instanceof Error ? err2.message : String(err2)}`,
        };
      }
    }
  }

  try {
    const n = new Notification(candidate.title, {
      body: candidate.body,
      icon: '/icon.svg',
      tag: candidate.dedupeKey,
    });
    if (candidate.taskId && onOpenTask) {
      n.onclick = () => {
        window.focus();
        onOpenTask(candidate.taskId!);
        n.close();
      };
    }
    return { channelUsed: 'notification-api' };
  } catch (err) {
    return {
      channelUsed: 'none',
      error: err instanceof Error ? err.message : 'Notification dispatch failed.',
    };
  }
}

export async function dispatchNotificationCandidate(
  candidate: CandidateNotification,
  settings: AppSettings,
  onInAppToast: (entry: NotificationLogEntry) => void,
  onPersistLog: (entry: Omit<NotificationLogEntry, 'id'>) => Promise<NotificationLogEntry>,
  onOpenTask?: (taskId: string) => void,
  options: { bypassQuietHours?: boolean; now?: Date } = {}
): Promise<NotificationLogEntry> {
  const now = options.now ?? new Date();
  const qh = settings.notifications.quietHours;
  const inQuietHours =
    !options.bypassQuietHours &&
    qh.enabled &&
    isTimeWithinQuietHours(now, qh.startTime, qh.endTime);

  const quietOverrideAllowed =
    qh.allowCriticalDuringQuietHours && candidate.priority === 'Critical';

  if (inQuietHours && !quietOverrideAllowed) {
    return onPersistLog({
      dedupeKey: candidate.dedupeKey,
      timestamp: now.toISOString(),
      type: candidate.type,
      taskId: candidate.taskId,
      title: candidate.title,
      body: candidate.body,
      priority: candidate.priority,
      status: 'suppressed-quiet-hours',
      channelUsed: 'none',
      read: true,
    });
  }

  let status: NotificationLogEntry['status'] = 'in-app-only';
  let channelUsed: NotificationLogEntry['channelUsed'] = 'in-app';
  let errorMessage: string | undefined;

  const wantsDesktop =
    candidate.preferredChannel === 'desktop' || candidate.preferredChannel === 'both';

  if (wantsDesktop) {
    const desktopResult = await dispatchOsNotification(candidate, onOpenTask);
    if (desktopResult.channelUsed !== 'none') {
      status = 'delivered';
      channelUsed = desktopResult.channelUsed;
    } else {
      status = candidate.preferredChannel === 'desktop' ? 'failed' : 'in-app-only';
      channelUsed = 'in-app';
      errorMessage = desktopResult.error;
    }
  }

  const persisted = await onPersistLog({
    dedupeKey: candidate.dedupeKey,
    timestamp: now.toISOString(),
    type: candidate.type,
    taskId: candidate.taskId,
    title: candidate.title,
    body: candidate.body,
    priority: candidate.priority,
    status,
    channelUsed,
    read: false,
    errorMessage,
  });

  if (candidate.preferredChannel === 'in-app' || candidate.preferredChannel === 'both' || status !== 'delivered') {
    onInAppToast(persisted);
  }

  return persisted;
}

export function buildDueCandidates(
  tasks: Task[],
  settings: AppSettings,
  now: Date = new Date(),
  dailyPlans: DailyPlan[] = []
): CandidateNotification[] {
  const notifCfg = settings.notifications;
  if (!notifCfg.enabled) return [];

  const candidates: CandidateNotification[] = [];
  const todayStr = getTodayDateString(now);
  const currentHHMM = getCurrentTimeString(now);
  const radarEntries = buildRadarEntries(tasks, settings.radarRules, now);
  const overview = computeDeadlineOverview(radarEntries, now);

  if (notifCfg.types.scheduledTaskReminders && currentHHMM >= settings.workload.workingHoursStart) {
    const plannedTaskIds = new Set(
      dailyPlans
        .filter((plan) => plan.date === todayStr)
        .flatMap((plan) => plan.taskIds)
    );
    for (const task of tasks) {
      if (
        task.status === 'Completed' ||
        (task.plannedDate !== todayStr && !plannedTaskIds.has(task.id))
      ) continue;
      candidates.push({
        dedupeKey: `scheduled-task:${task.id}:${todayStr}`,
        type: 'scheduled_task_reminder',
        taskId: task.id,
        title: `Planned for today: ${task.title}`,
        body: `${task.estimatedDurationMinutes ?? settings.workload.unestimatedFallbackMinutes} estimated minutes · ${task.priority} priority.`,
        priority: task.priority,
        preferredChannel: notifCfg.defaultReminderChannel,
      });
    }
  }

  if (notifCfg.types.workloadWarnings) {
    for (let offset = 0; offset < 7; offset += 1) {
      const date = addDaysToDateString(todayStr, offset);
      const workload = evaluateDayWorkload(date, tasks, dailyPlans, settings.workload);
      const actionableAdvisory = workload.advisories.find((advisory) =>
        /not have enough preparation|share the .* deadline|due before its prerequisite/i.test(advisory)
      );
      if (workload.classification !== 'Overloaded' && !actionableAdvisory) continue;
      const message = workload.classification === 'Overloaded'
        ? `${workload.activeEstimatedMinutes} estimated minutes against ${workload.capacityMinutes} minutes of capacity.`
        : actionableAdvisory!;
      candidates.push({
        dedupeKey: `workload-warning:${date}`,
        type: 'workload_warning',
        taskId: null,
        title: `Workload warning for ${date}`,
        body: message,
        priority: 'High',
        preferredChannel: notifCfg.defaultReminderChannel,
      });
    }
  }

  // 1. Task-level Smart Reminders (never fire on Completed tasks)
  if (notifCfg.types.taskReminders) {
    const catchupWindowMs = 24 * 60 * 60 * 1000;
    for (const task of tasks) {
      if (task.status === 'Completed') continue;
      for (const rem of task.reminders) {
        if (!rem.enabled) continue;
        const trigger = computeReminderTriggerDate(task, rem);
        if (!trigger) continue;

        const elapsedMs = now.getTime() - trigger.getTime();
        if (elapsedMs >= 0 && elapsedMs <= catchupWindowMs) {
          const deadlineLabel = task.deadlineDate
            ? `${formatRelativeDate(task.deadlineDate, now)}${
                task.deadlineTime ? ` at ${formatTimeDisplay(task.deadlineTime)}` : ''
              }`
            : 'No deadline';
          const leadLabel =
            rem.kind === 'custom' ? 'Scheduled reminder' : formatOffsetLabel(rem.offsetMinutes);

          candidates.push({
            dedupeKey: `reminder:${task.id}:${rem.id}:${trigger.toISOString()}`,
            type: 'task_reminder',
            taskId: task.id,
            title: `Reminder: ${task.title}`,
            body: `${leadLabel} • Priority: ${task.priority} • Due ${deadlineLabel}`,
            priority: task.priority,
            preferredChannel: rem.channel,
          });
        }
      }
    }
  }

  // 2. Overdue Task Reminders (max once per day per overdue task)
  if (notifCfg.types.overdueReminders) {
    for (const entry of overview.overdue) {
      const t = entry.task;
      candidates.push({
        dedupeKey: `overdue:${t.id}:${todayStr}`,
        type: 'overdue_reminder',
        taskId: t.id,
        title: `Overdue Task: ${t.title}`,
        body: `${formatCountdown(entry.remainingMinutes)} • Priority: ${t.priority} • Status: ${t.status}`,
        priority: t.priority,
        preferredChannel: notifCfg.defaultReminderChannel,
      });
    }
  }

  // 3. Daily Morning Summary
  if (
    notifCfg.types.dailyMorningSummary &&
    currentHHMM >= notifCfg.types.morningSummaryTime
  ) {
    const summary = generateDailySummaryReport(tasks, settings.radarRules, now);
    candidates.push({
      dedupeKey: `summary:morning:${todayStr}`,
      type: 'daily_morning_summary',
      taskId: null,
      title: `ORBIT Morning Summary (${summary.dateLabel})`,
      body: `${summary.todaysTasks.length} today (${formatDuration(
        summary.todaysEstimatedMinutes
      )} est.) • ${summary.criticalTasks.length} critical • ${
        summary.approachingTasks.length
      } approaching • ${summary.overdueTasks.length} overdue`,
      priority: summary.criticalTasks.length > 0 || summary.overdueTasks.length > 0 ? 'High' : 'Medium',
      preferredChannel: notifCfg.defaultReminderChannel,
    });
  }

  // 4. Upcoming Deadlines Summary
  if (
    notifCfg.types.upcomingDeadlinesSummary &&
    currentHHMM >= notifCfg.types.upcomingSummaryTime &&
    overview.dueWithin3Days.length > 0
  ) {
    candidates.push({
      dedupeKey: `summary:upcoming:${todayStr}`,
      type: 'upcoming_deadlines_summary',
      taskId: null,
      title: 'Upcoming Deadlines Summary',
      body: `${overview.dueToday.length} due today, ${overview.dueTomorrow.length} tomorrow, ${overview.dueWithin3Days.length} within 3 days, ${overview.dueWithin7Days.length} within 7 days.`,
      priority: overview.dueToday.length > 0 ? 'High' : 'Medium',
      preferredChannel: notifCfg.defaultReminderChannel,
    });
  }

  // 5. End-of-Day Summary
  if (
    notifCfg.types.endOfDaySummary &&
    currentHHMM >= notifCfg.types.endOfDaySummaryTime
  ) {
    const completedToday = tasks.filter(
      (t) =>
        t.status === 'Completed' &&
        t.completedAt &&
        getTodayDateString(new Date(t.completedAt)) === todayStr
    ).length;
    candidates.push({
      dedupeKey: `summary:eod:${todayStr}`,
      type: 'eod_summary',
      taskId: null,
      title: 'End-of-Day Progress Summary',
      body: `Completed ${completedToday} task${completedToday === 1 ? '' : 's'} today • ${
        overview.dueTomorrow.length
      } due tomorrow • ${overview.overdue.length} overdue remaining.`,
      priority: 'Low',
      preferredChannel: notifCfg.defaultReminderChannel,
    });
  }

  return candidates;
}

export async function evaluateAndDispatchNotifications(params: {
  tasks: Task[];
  dailyPlans?: DailyPlan[];
  settings: AppSettings;
  existingLogs: NotificationLogEntry[];
  onInAppToast: (entry: NotificationLogEntry) => void;
  onPersistLog: (entry: Omit<NotificationLogEntry, 'id'>) => Promise<NotificationLogEntry>;
  onOpenTask?: (taskId: string) => void;
  now?: Date;
}): Promise<NotificationLogEntry[]> {
  const {
    tasks,
    dailyPlans = [],
    settings,
    existingLogs,
    onInAppToast,
    onPersistLog,
    onOpenTask,
    now = new Date(),
  } = params;

  const candidates = buildDueCandidates(tasks, settings, now, dailyPlans);
  if (candidates.length === 0) return [];

  const existingKeys = new Set(existingLogs.map((l) => l.dedupeKey));
  const dispatched: NotificationLogEntry[] = [];

  for (const candidate of candidates) {
    if (settings.notifications.duplicatePrevention) {
      if (existingKeys.has(candidate.dedupeKey) || inFlightDedupeKeys.has(candidate.dedupeKey)) {
        continue;
      }
    }

    inFlightDedupeKeys.add(candidate.dedupeKey);
    try {
      const log = await dispatchNotificationCandidate(
        candidate,
        settings,
        onInAppToast,
        onPersistLog,
        onOpenTask,
        { now }
      );
      existingKeys.add(candidate.dedupeKey);
      dispatched.push(log);
    } finally {
      inFlightDedupeKeys.delete(candidate.dedupeKey);
    }
  }

  return dispatched;
}

export async function sendTestNotification(params: {
  settings: AppSettings;
  onInAppToast: (entry: NotificationLogEntry) => void;
  onPersistLog: (entry: Omit<NotificationLogEntry, 'id'>) => Promise<NotificationLogEntry>;
  onOpenTask?: (taskId: string) => void;
}): Promise<NotificationLogEntry> {
  const now = new Date();
  return dispatchNotificationCandidate(
    {
      dedupeKey: `test:${now.toISOString()}`,
      type: 'test',
      taskId: null,
      title: 'ORBIT Test Notification',
      body: 'Desktop & in-app notification delivery is active on this Windows browser session.',
      priority: 'High',
      preferredChannel: 'both',
    },
    params.settings,
    params.onInAppToast,
    params.onPersistLog,
    params.onOpenTask,
    { bypassQuietHours: true, now }
  );
}
