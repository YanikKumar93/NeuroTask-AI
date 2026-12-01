import assert from 'node:assert/strict';
import test from 'node:test';
import type { AppSettings, Task } from '../src/types/domain';
import { DEFAULT_SETTINGS } from '../src/storage/seedData';
import { LocalStorageAdapter } from '../src/storage/localStorageAdapter';
import { mergeAppSettings } from '../src/storage/indexedDbAdapter';
import { getMonthGridDates, getWeekDates } from '../src/utils/calendar';
import { filterAndSortTasks } from '../src/utils/metrics';
import { classifyWorkloadRatio } from '../src/utils/workload';

function makeTask(id: string, priority: Task['priority']): Task {
  return {
    id,
    title: id,
    description: '',
    categoryId: null,
    projectId: null,
    priority,
    status: 'Not Started',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    startDate: null,
    plannedDate: null,
    deadlineDate: null,
    deadlineTime: null,
    estimatedDurationMinutes: 30,
    actualDurationMinutes: null,
    reminder: { enabled: false, offsetMinutes: null, customDateTime: null, channel: 'none' },
    reminders: [],
    notes: '',
    tags: [],
    isTodaysFocus: false,
    completedAt: null,
  };
}

test('settings merging preserves defaults and normalizes dashboard and priority order', () => {
  const legacySettings = JSON.parse(JSON.stringify({
    theme: 'system',
    accentColor: 'teal',
    dashboard: { order: ['planner', 'planner', 'unknown'], hiddenWidgets: ['radar'] },
    tasks: { priorityOrder: ['Low', 'Critical', 'Low'] },
    planner: { weekStartDay: 0 },
  })) as Partial<AppSettings>;

  const settings = mergeAppSettings(DEFAULT_SETTINGS, legacySettings);

  assert.equal(settings.theme, 'system');
  assert.equal(settings.accentColor, 'teal');
  assert.deepEqual(settings.dashboard.order, [
    'planner', 'welcome', 'metrics', 'analytics', 'radar', 'focus-upcoming', 'projects',
  ]);
  assert.deepEqual(settings.dashboard.hiddenWidgets, ['radar']);
  assert.deepEqual(settings.tasks.priorityOrder, ['Low', 'Critical', 'High', 'Medium']);
  assert.equal(settings.planner.weekStartDay, 0);
  assert.equal(settings.notifications.enabled, DEFAULT_SETTINGS.notifications.enabled);
  assert.equal(settings.workload.dailyCapacityMinutes, DEFAULT_SETTINGS.workload.dailyCapacityMinutes);
});

test('settings merging safely clamps corrupt or out-of-range stored preferences', () => {
  const partial = {
    notifications: 'corrupt',
    workload: { dailyCapacityMinutes: -20, workingDays: ['Monday'], workingHoursStart: '99:99' },
    dashboard: { order: 'invalid', hiddenWidgets: ['invalid'] },
    tasks: { priorityOrder: 'invalid', defaultTaskView: 'broken' },
    planner: { weekStartDay: 8, defaultCalendarView: 'broken' },
    focus: { sessionLengthMinutes: 999, dailyTargetMinutes: -1, breakLengthMinutes: 0 },
  } as unknown as Partial<AppSettings>;

  const settings = mergeAppSettings(DEFAULT_SETTINGS, partial);
  assert.equal(settings.notifications.enabled, DEFAULT_SETTINGS.notifications.enabled);
  assert.equal(settings.workload.dailyCapacityMinutes, 30);
  assert.deepEqual(settings.workload.workingDays, DEFAULT_SETTINGS.workload.workingDays);
  assert.deepEqual(settings.dashboard.order, DEFAULT_SETTINGS.dashboard.order);
  assert.deepEqual(settings.dashboard.hiddenWidgets, []);
  assert.deepEqual(settings.tasks.priorityOrder, DEFAULT_SETTINGS.tasks.priorityOrder);
  assert.equal(settings.focus.sessionLengthMinutes, 180);
  assert.equal(settings.focus.dailyTargetMinutes, 0);
  assert.equal(settings.focus.breakLengthMinutes, 1);
  assert.equal(settings.planner.weekStartDay, DEFAULT_SETTINGS.planner.weekStartDay);
});

test('local settings survive adapter reload', async () => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    },
  });

  try {
    const adapter = new LocalStorageAdapter();
    const preferences = {
      ...DEFAULT_SETTINGS,
      theme: 'dark' as const,
      accentColor: 'rose' as const,
      workload: { ...DEFAULT_SETTINGS.workload, dailyCapacityMinutes: 360, workingDays: [0, 2, 4] },
      dashboard: {
        ...DEFAULT_SETTINGS.dashboard,
        hiddenWidgets: ['analytics' as const],
        order: [...DEFAULT_SETTINGS.dashboard.order].reverse(),
      },
    };
    await adapter.saveSettings(preferences);

    const restored = await adapter.loadAll(DEFAULT_SETTINGS);
    assert.equal(restored.settings.theme, 'dark');
    assert.equal(restored.settings.accentColor, 'rose');
    assert.equal(restored.settings.workload.dailyCapacityMinutes, 360);
    assert.deepEqual(restored.settings.workload.workingDays, [0, 2, 4]);
    assert.deepEqual(restored.settings.dashboard, preferences.dashboard);
  } finally {
    if (originalStorage) {
      Object.defineProperty(globalThis, 'localStorage', originalStorage);
    } else {
      Reflect.deleteProperty(globalThis, 'localStorage');
    }
  }
});

test('calendar week and month grids respect configured week start', () => {
  assert.deepEqual(
    getWeekDates('2025-01-08', 0).map((cell) => cell.dateStr),
    ['2025-01-05', '2025-01-06', '2025-01-07', '2025-01-08', '2025-01-09', '2025-01-10', '2025-01-11']
  );
  assert.equal(getMonthGridDates(2025, 0, 0)[0].dateStr, '2024-12-29');
  assert.equal(getMonthGridDates(2025, 0, 1)[0].dateStr, '2024-12-30');
});

test('task sorting follows the configured priority display order', () => {
  const tasks = [
    makeTask('low', 'Low'),
    makeTask('critical', 'Critical'),
    makeTask('high', 'High'),
  ];
  const sorted = filterAndSortTasks(
    tasks,
    {
      search: '',
      priority: 'All',
      status: 'All',
      categoryId: 'All',
      projectId: 'All',
      onlyTodaysFocus: false,
      hideCompleted: false,
      onlyOverdue: false,
    },
    'priority',
    'asc',
    new Date('2025-01-01T00:00:00.000Z'),
    ['Low', 'High', 'Critical', 'Medium']
  );

  assert.deepEqual(sorted.map((task) => task.id), ['low', 'high', 'critical']);
});

test('workload classification follows configurable capacity thresholds', () => {
  const settings = {
    ...DEFAULT_SETTINGS.workload,
    lightMaxRatio: 0.4,
    moderateMaxRatio: 0.75,
    heavyMaxRatio: 1,
  };

  assert.equal(classifyWorkloadRatio(0.3, settings), 'Light');
  assert.equal(classifyWorkloadRatio(0.6, settings), 'Moderate');
  assert.equal(classifyWorkloadRatio(0.9, settings), 'Heavy');
  assert.equal(classifyWorkloadRatio(1.2, settings), 'Overloaded');
});
