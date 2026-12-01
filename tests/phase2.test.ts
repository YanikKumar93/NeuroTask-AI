import assert from 'node:assert/strict';
import test from 'node:test';
import { evaluateAndDispatchNotifications, sendTestNotification } from '../src/services/notificationEngine';
import { DEFAULT_SETTINGS } from '../src/storage/seedData';
import type { AppSettings, NotificationLogEntry, Task } from '../src/types/domain';
import { isTimeWithinQuietHours } from '../src/utils/date';
import {
  buildRadarEntries,
  classifyTaskDeadline,
  computeDeadlineOverview,
  DEFAULT_RADAR_RULES,
  generateDailySummaryReport,
} from '../src/utils/deadlineRadar';
import { computeReminderTriggerDate, REMINDER_PRESETS } from '../src/utils/reminders';

function makeTask(overrides: Partial<Task> = {}): Task {
  const nowIso = '2026-12-01T08:00:00.000Z';
  return {
    id: 'task-test-1',
    title: 'Sample Task',
    description: '',
    categoryId: null,
    projectId: null,
    priority: 'Medium',
    status: 'Not Started',
    createdAt: nowIso,
    updatedAt: nowIso,
    startDate: null,
    deadlineDate: '2026-12-01',
    deadlineTime: '18:00',
    estimatedDurationMinutes: 60,
    actualDurationMinutes: null,
    reminder: { enabled: false, offsetMinutes: null, customDateTime: null, channel: 'none' },
    reminders: [],
    notes: '',
    tags: [],
    isTodaysFocus: false,
    completedAt: null,
    ...overrides,
  };
}

function makeSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...overrides,
    radarRules: { ...DEFAULT_RADAR_RULES, ...(overrides.radarRules ?? {}) },
    notifications: {
      ...DEFAULT_SETTINGS.notifications,
      ...(overrides.notifications ?? {}),
      quietHours: {
        ...DEFAULT_SETTINGS.notifications.quietHours,
        ...(overrides.notifications?.quietHours ?? {}),
      },
      types: {
        ...DEFAULT_SETTINGS.notifications.types,
        ...(overrides.notifications?.types ?? {}),
      },
    },
  };
}

test('Reminder presets (5m, 15m, 30m, 1h, 3h, 1d) and custom reminder compute exact local triggers', () => {
  const task = makeTask({ deadlineDate: '2026-12-02', deadlineTime: '14:00' });
  const expectedHoursAndMinutes: Record<number, [number, number, number]> = {
    5: [2, 13, 55],
    15: [2, 13, 45],
    30: [2, 13, 30],
    60: [2, 13, 0],
    180: [2, 11, 0],
    1440: [1, 14, 0],
  };

  assert.equal(REMINDER_PRESETS.length, 6);
  for (const preset of REMINDER_PRESETS) {
    const trigger = computeReminderTriggerDate(task, {
      id: `rem-${preset.value}`,
      kind: 'preset',
      offsetMinutes: preset.value,
      customDateTime: null,
      channel: 'both',
      enabled: true,
    });
    assert.ok(trigger, `Preset ${preset.value} should produce trigger Date`);
    const [expDay, expHr, expMin] = expectedHoursAndMinutes[preset.value];
    assert.equal(trigger.getDate(), expDay);
    assert.equal(trigger.getHours(), expHr);
    assert.equal(trigger.getMinutes(), expMin);
  }

  const customTrigger = computeReminderTriggerDate(task, {
    id: 'rem-custom',
    kind: 'custom',
    offsetMinutes: null,
    customDateTime: '2026-12-01T09:45',
    channel: 'in-app',
    enabled: true,
  });
  assert.ok(customTrigger);
  assert.equal(customTrigger.getFullYear(), 2026);
  assert.equal(customTrigger.getMonth(), 11); // December (0-indexed)
  assert.equal(customTrigger.getDate(), 1);
  assert.equal(customTrigger.getHours(), 9);
  assert.equal(customTrigger.getMinutes(), 45);
});

test('Deadline Radar classifies Overdue, Critical, At Risk, On Track, and Completed transparently', () => {
  const now = new Date(2026, 11, 1, 12, 0, 0); // Dec 1, 2026 12:00 local

  const overdueTask = makeTask({
    id: 't-overdue',
    deadlineDate: '2026-11-30',
    deadlineTime: '18:00',
  });
  const criticalTask = makeTask({
    id: 't-critical',
    deadlineDate: '2026-12-01',
    deadlineTime: '20:00', // 8h left <= 24h critical threshold
    priority: 'High',
  });
  const atRiskTask = makeTask({
    id: 't-at-risk',
    deadlineDate: '2026-12-03',
    deadlineTime: '12:00', // 48h left <= 72h at-risk threshold
    priority: 'Medium',
  });
  const onTrackTask = makeTask({
    id: 't-on-track',
    deadlineDate: '2026-12-10',
    deadlineTime: '18:00',
    priority: 'Low',
    status: 'In Progress',
  });
  const completedTask = makeTask({
    id: 't-completed',
    deadlineDate: '2026-11-30',
    status: 'Completed',
  });

  assert.equal(classifyTaskDeadline(overdueTask, DEFAULT_RADAR_RULES, now).classification, 'Overdue');
  assert.equal(classifyTaskDeadline(criticalTask, DEFAULT_RADAR_RULES, now).classification, 'Critical');
  assert.equal(classifyTaskDeadline(atRiskTask, DEFAULT_RADAR_RULES, now).classification, 'At Risk');
  assert.equal(classifyTaskDeadline(onTrackTask, DEFAULT_RADAR_RULES, now).classification, 'On Track');
  assert.equal(classifyTaskDeadline(completedTask, DEFAULT_RADAR_RULES, now).classification, 'Completed');

  // Configurable rule check: tightening critical threshold to 4h shifts 8h-left task to At Risk
  const customRules = { ...DEFAULT_RADAR_RULES, criticalHoursThreshold: 4 };
  assert.equal(classifyTaskDeadline(criticalTask, customRules, now).classification, 'At Risk');

  const entries = buildRadarEntries(
    [overdueTask, criticalTask, atRiskTask, onTrackTask, completedTask],
    DEFAULT_RADAR_RULES,
    now
  );
  const overview = computeDeadlineOverview(entries, now);
  assert.equal(overview.dueToday.length, 1);
  assert.equal(overview.overdue.length, 1);
  assert.equal(overview.dueWithin3Days.length, 2);
  assert.equal(overview.dueWithin7Days.length, 2);
});

test('Daily Summary aggregates today tasks, workload, critical, approaching, and overdue tasks', () => {
  const now = new Date(2026, 11, 1, 9, 0, 0);
  const tasks = [
    makeTask({
      id: '1',
      deadlineDate: '2026-12-01',
      deadlineTime: '18:00',
      estimatedDurationMinutes: 90,
      priority: 'Critical',
    }),
    makeTask({
      id: '2',
      deadlineDate: '2026-12-05',
      isTodaysFocus: true,
      estimatedDurationMinutes: 45,
    }),
    makeTask({
      id: '3',
      deadlineDate: '2026-11-30',
      estimatedDurationMinutes: 30,
    }),
    makeTask({
      id: '4',
      deadlineDate: '2026-12-01',
      status: 'Completed',
      estimatedDurationMinutes: 120,
    }),
  ];

  const report = generateDailySummaryReport(tasks, DEFAULT_RADAR_RULES, now);
  assert.equal(report.todaysTasks.length, 2); // #1 (due today) + #2 (today's focus), excludes completed #4
  assert.equal(report.todaysEstimatedMinutes, 135);
  assert.equal(report.criticalTasks.length, 1);
  assert.equal(report.overdueTasks.length, 1);
  assert.equal(report.approachingTasks.length, 1);
});

test('Duplicate prevention, completed tasks, deleted tasks, and rescheduled tasks behave reliably', async () => {
  const now = new Date(2026, 11, 1, 17, 35, 0);
  const settings = makeSettings({
    notifications: {
      ...DEFAULT_SETTINGS.notifications,
      types: {
        ...DEFAULT_SETTINGS.notifications.types,
        dailyMorningSummary: false,
        upcomingDeadlinesSummary: false,
        endOfDaySummary: false,
        overdueReminders: false,
        taskReminders: true,
      },
    },
  });

  const activeTask = makeTask({
    id: 'task-active',
    title: 'Active Task',
    deadlineDate: '2026-12-01',
    deadlineTime: '18:00',
    reminders: [
      {
        id: 'r1',
        kind: 'preset',
        offsetMinutes: 30, // triggers at 17:30 <= 17:35
        customDateTime: null,
        channel: 'in-app',
        enabled: true,
      },
    ],
  });

  const completedTask = makeTask({
    id: 'task-done',
    title: 'Done Task',
    status: 'Completed',
    deadlineDate: '2026-12-01',
    deadlineTime: '18:00',
    reminders: [
      {
        id: 'r2',
        kind: 'preset',
        offsetMinutes: 30,
        customDateTime: null,
        channel: 'in-app',
        enabled: true,
      },
    ],
  });

  const logs: NotificationLogEntry[] = [];
  const toasts: NotificationLogEntry[] = [];

  const persist = async (entry: Omit<NotificationLogEntry, 'id'>) => {
    const saved: NotificationLogEntry = { ...entry, id: `log-${logs.length + 1}` };
    logs.push(saved);
    return saved;
  };

  // First evaluation fires only activeTask reminder (completedTask ignored)
  const firstRun = await evaluateAndDispatchNotifications({
    tasks: [activeTask, completedTask],
    settings,
    existingLogs: logs,
    onInAppToast: (t) => toasts.push(t),
    onPersistLog: persist,
    now,
  });
  assert.equal(firstRun.length, 1);
  assert.equal(firstRun[0].taskId, 'task-active');

  // Second evaluation with same tasks & logs triggers 0 duplicates
  const secondRun = await evaluateAndDispatchNotifications({
    tasks: [activeTask, completedTask],
    settings,
    existingLogs: logs,
    onInAppToast: (t) => toasts.push(t),
    onPersistLog: persist,
    now,
  });
  assert.equal(secondRun.length, 0);

  // Rescheduling activeTask to 18:05 shifts 30m trigger to 17:35 -> new dedupeKey fires once
  const rescheduledTask: Task = { ...activeTask, deadlineTime: '18:05' };
  const thirdRun = await evaluateAndDispatchNotifications({
    tasks: [rescheduledTask],
    settings,
    existingLogs: logs,
    onInAppToast: (t) => toasts.push(t),
    onPersistLog: persist,
    now,
  });
  assert.equal(thirdRun.length, 1);

  // Deleted task (empty tasks array) fires nothing
  const fourthRun = await evaluateAndDispatchNotifications({
    tasks: [],
    settings,
    existingLogs: logs,
    onInAppToast: (t) => toasts.push(t),
    onPersistLog: persist,
    now,
  });
  assert.equal(fourthRun.length, 0);
});

test('Quiet hours handles overnight windows and Critical priority bypass', async () => {
  assert.equal(isTimeWithinQuietHours(new Date(2026, 11, 1, 23, 30), '22:00', '07:00'), true);
  assert.equal(isTimeWithinQuietHours(new Date(2026, 11, 1, 6, 45), '22:00', '07:00'), true);
  assert.equal(isTimeWithinQuietHours(new Date(2026, 11, 1, 14, 0), '22:00', '07:00'), false);

  const quietNow = new Date(2026, 11, 1, 23, 30, 0);
  const settings = makeSettings({
    notifications: {
      ...DEFAULT_SETTINGS.notifications,
      quietHours: {
        enabled: true,
        startTime: '22:00',
        endTime: '07:00',
        allowCriticalDuringQuietHours: false,
      },
      types: {
        ...DEFAULT_SETTINGS.notifications.types,
        dailyMorningSummary: false,
        upcomingDeadlinesSummary: false,
        endOfDaySummary: false,
        overdueReminders: false,
        taskReminders: true,
      },
    },
  });

  const task = makeTask({
    id: 'quiet-task',
    priority: 'Critical',
    deadlineDate: '2026-12-01',
    deadlineTime: '23:45',
    reminders: [
      {
        id: 'rq',
        kind: 'preset',
        offsetMinutes: 15,
        customDateTime: null,
        channel: 'in-app',
        enabled: true,
      },
    ],
  });

  const logs: NotificationLogEntry[] = [];
  const toasts: NotificationLogEntry[] = [];
  const res = await evaluateAndDispatchNotifications({
    tasks: [task],
    settings,
    existingLogs: logs,
    onInAppToast: (t) => toasts.push(t),
    onPersistLog: async (e) => {
      const saved = { ...e, id: `q-${logs.length + 1}` };
      logs.push(saved);
      return saved;
    },
    now: quietNow,
  });

  assert.equal(res.length, 1);
  assert.equal(res[0].status, 'suppressed-quiet-hours');
  assert.equal(toasts.length, 0);

  // Explicit Test Notification bypasses quiet hours and succeeds in-app in headless Node
  const testResult = await sendTestNotification({
    settings,
    onInAppToast: (t) => toasts.push(t),
    onPersistLog: async (e) => {
      const saved = { ...e, id: `t-${logs.length + 1}` };
      logs.push(saved);
      return saved;
    },
  });
  assert.equal(testResult.type, 'test');
  assert.equal(toasts.length, 1);
});
