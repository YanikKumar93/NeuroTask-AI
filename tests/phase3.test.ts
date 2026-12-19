import assert from 'node:assert/strict';
import test from 'node:test';
import { ProductivityRepository } from '../src/storage/repository';
import { DEFAULT_SETTINGS } from '../src/storage/seedData';
import type {
  AppSettings,
  DailyPlan,
  FocusSessionRecord,
  HistoryEvent,
  NotificationLogEntry,
  PersistedSnapshot,
  Project,
  Task,
} from '../src/types/domain';
import type { StorageAdapter, StorageMeta, StorageState } from '../src/storage/types';
import {
  getMonthGridDates,
  getWeekDates,
  shiftMonthAnchor,
} from '../src/utils/calendar';
import { addDaysToDateString } from '../src/utils/date';
import {
  computeDailyGoalsProgress,
  evaluateDayWorkload,
  getTasksForDate,
} from '../src/utils/workload';

const NOW = '2026-12-01T08:00:00.000Z';

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Sample task',
    description: '',
    categoryId: null,
    projectId: null,
    priority: 'Medium',
    status: 'Not Started',
    createdAt: NOW,
    updatedAt: NOW,
    startDate: null,
    plannedDate: null,
    deadlineDate: null,
    deadlineTime: null,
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

class MemoryAdapter implements StorageAdapter {
  readonly kind = 'localstorage' as const;
  private state: StorageState;

  constructor(settings: AppSettings) {
    this.state = {
      tasks: [],
      projects: [],
      categories: [],
      historyEvents: [],
      notificationLogs: [],
      dailyPlans: [],
      dailyProductivityRecords: [],
      focusSessions: [],
      goals: [],
      settings,
      meta: {
        id: 'app_meta',
        seeded: true,
        schemaVersion: 3,
        lastUpdatedAt: NOW,
      },
    };
  }

  async init(): Promise<void> {}
  async loadAll(): Promise<StorageState> {
    return structuredClone(this.state);
  }
  async saveTasks(tasks: Task[]): Promise<void> {
    this.state.tasks = structuredClone(tasks);
  }
  async saveProjects(projects: Project[]): Promise<void> {
    this.state.projects = structuredClone(projects);
  }
  async saveCategories(categories: StorageState['categories']): Promise<void> {
    this.state.categories = structuredClone(categories);
  }
  async saveHistoryEvents(events: HistoryEvent[]): Promise<void> {
    this.state.historyEvents = structuredClone(events);
  }
  async appendHistoryEvent(event: HistoryEvent): Promise<void> {
    this.state.historyEvents = [structuredClone(event), ...this.state.historyEvents];
  }
  async saveNotificationLogs(logs: NotificationLogEntry[]): Promise<void> {
    this.state.notificationLogs = structuredClone(logs);
  }
  async saveDailyPlans(plans: DailyPlan[]): Promise<void> {
    this.state.dailyPlans = structuredClone(plans);
  }
  async saveDailyProductivityRecords(records: StorageState['dailyProductivityRecords']): Promise<void> {
    this.state.dailyProductivityRecords = structuredClone(records);
  }
  async saveFocusSessions(sessions: FocusSessionRecord[]): Promise<void> {
    this.state.focusSessions = structuredClone(sessions);
  }
  async saveGoals(goals: StorageState['goals']): Promise<void> {
    this.state.goals = structuredClone(goals);
  }
  async saveSettings(settings: AppSettings): Promise<void> {
    this.state.settings = structuredClone(settings);
  }
  async saveMeta(meta: StorageMeta): Promise<void> {
    this.state.meta = structuredClone(meta);
  }
  async replaceSnapshot(snapshot: PersistedSnapshot, meta: StorageMeta): Promise<void> {
    this.state = {
      ...structuredClone(snapshot),
      dailyProductivityRecords: structuredClone(snapshot.dailyProductivityRecords ?? []),
      focusSessions: structuredClone(snapshot.focusSessions ?? []),
      goals: structuredClone(snapshot.goals ?? []),
      meta: structuredClone(meta),
    };
  }
}

test('calendar date selection helpers navigate month and week boundaries', () => {
  assert.equal(addDaysToDateString('2026-12-31', 1), '2027-01-01');
  assert.deepEqual(
    getWeekDates('2026-12-02').map((day) => day.dateStr),
    [
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]
  );
  assert.equal(shiftMonthAnchor('2026-12-15', 1), '2027-01-01');
  const monthGrid = getMonthGridDates(2026, 11);
  assert.equal(monthGrid.length, 42);
  assert.equal(monthGrid[0].dateStr, '2026-11-30');
});

test('daily plan merges planned and due tasks and calculates duration-based workload', () => {
  const tasks = [
    makeTask({ id: 'planned', plannedDate: '2026-12-01', estimatedDurationMinutes: 100 }),
    makeTask({ id: 'due', deadlineDate: '2026-12-01', estimatedDurationMinutes: 30 }),
    makeTask({
      id: 'both',
      plannedDate: '2026-12-01',
      deadlineDate: '2026-12-01',
      status: 'Completed',
      estimatedDurationMinutes: 90,
    }),
    makeTask({ id: 'elsewhere', plannedDate: '2026-12-02' }),
  ];
  const plan: DailyPlan = {
    date: '2026-12-01',
    taskIds: ['due'],
    goals: [],
    notes: '',
    updatedAt: NOW,
  };
  const day = getTasksForDate('2026-12-01', tasks, [plan]);
  assert.deepEqual(new Set(day.allDayTasks.map((task) => task.id)), new Set(['planned', 'due', 'both']));

  const workload = evaluateDayWorkload('2026-12-01', tasks, [plan], {
    dailyCapacityMinutes: 240,
    lightMaxRatio: 0.5,
    moderateMaxRatio: 0.85,
    heavyMaxRatio: 1.05,
    unestimatedFallbackMinutes: 30,
  });
  assert.equal(workload.activeEstimatedMinutes, 130);
  assert.equal(workload.completedMinutes, 90);
  assert.equal(workload.utilizationPercentage, 54);
  assert.equal(workload.classification, 'Moderate');
  assert.equal(workload.completedTasks.length, 1);
});

test('workload capacity and thresholds determine Light, Heavy, and Overloaded days', () => {
  const task = makeTask({ plannedDate: '2026-12-01', estimatedDurationMinutes: 120 });
  const defaults = {
    dailyCapacityMinutes: 240,
    lightMaxRatio: 0.5,
    moderateMaxRatio: 0.85,
    heavyMaxRatio: 1.05,
    unestimatedFallbackMinutes: 30,
  };
  assert.equal(
    evaluateDayWorkload('2026-12-01', [task], [], defaults).classification,
    'Light'
  );
  assert.equal(
    evaluateDayWorkload('2026-12-01', [task], [], {
      ...defaults,
      dailyCapacityMinutes: 120,
    }).classification,
    'Heavy'
  );
  assert.equal(
    evaluateDayWorkload('2026-12-01', [task], [], {
      ...defaults,
      dailyCapacityMinutes: 100,
    }).classification,
    'Overloaded'
  );

  const approaching = makeTask({
    id: 'approaching',
    plannedDate: '2026-12-01',
    deadlineDate: '2026-12-03',
    priority: 'Critical',
  });
  const pressure = evaluateDayWorkload('2026-12-01', [approaching], [], defaults);
  assert.equal(pressure.criticalCount, 1);
  assert.ok(pressure.advisories.some((advisory) => advisory.includes('due within two days')));
});

test('daily goal progress tracks task counts, selected tasks, and priority tasks', () => {
  const tasks = [
    makeTask({ id: 'one', status: 'Completed', priority: 'High' }),
    makeTask({ id: 'two', status: 'Not Started', priority: 'High' }),
  ];
  const plan: DailyPlan = {
    date: '2026-12-01',
    taskIds: ['one', 'two'],
    goals: [
      { id: 'count', type: 'complete_count', title: 'Finish one', targetCount: 1, createdAt: NOW },
      { id: 'selected', type: 'complete_tasks', title: 'Finish selected', targetTaskIds: ['one', 'two'], createdAt: NOW },
      { id: 'priority', type: 'complete_priority', title: 'Finish priority', targetPriority: 'High', createdAt: NOW },
    ],
    notes: '',
    updatedAt: NOW,
  };
  const [count, selected, priority] = computeDailyGoalsProgress(plan, tasks);
  assert.deepEqual([count.current, count.target, count.achieved], [1, 1, true]);
  assert.deepEqual([selected.current, selected.target, selected.percentage], [1, 2, 50]);
  assert.deepEqual([priority.current, priority.target, priority.achieved], [1, 2, false]);
});

test('planned tasks and reschedule history persist without changing deadlines unless approved', async () => {
  const adapter = new MemoryAdapter(DEFAULT_SETTINGS);
  const repo = new ProductivityRepository(adapter);
  await repo.initialize();

  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, completedAt: _completedAt, ...input } =
    makeTask({ deadlineDate: '2026-12-05' });
  const task = await repo.createTask(input);
  await repo.addTaskToDailyPlan('2026-12-02', task.id);
  await repo.toggleTodaysFocus(task.id);
  await repo.addTaskToDailyPlan('2026-12-03', task.id);
  assert.equal(
    repo.getSnapshot().tasks.find((item) => item.id === task.id)?.deadlineDate,
    '2026-12-05'
  );
  await repo.rescheduleTask({
    taskId: task.id,
    newPlannedDate: '2026-12-04',
    updateDeadline: true,
    newDeadlineDate: '2026-12-06',
    reason: 'Balance workload',
  });
  await repo.updateSettings({
    workload: { ...DEFAULT_SETTINGS.workload, dailyCapacityMinutes: 300 },
  });

  const refreshedRepo = new ProductivityRepository(adapter);
  await refreshedRepo.initialize();
  const restored = refreshedRepo.getSnapshot();
  const restoredTask = restored.tasks.find((item) => item.id === task.id);
  assert.equal(restoredTask?.plannedDate, '2026-12-04');
  assert.equal(restoredTask?.deadlineDate, '2026-12-06');
  assert.equal(restoredTask?.isTodaysFocus, true);
  assert.equal(restored.settings.workload.dailyCapacityMinutes, 300);
  assert.ok(!restored.dailyPlans.some((plan) => plan.date === '2026-12-02' && plan.taskIds.includes(task.id)));
  assert.ok(!restored.dailyPlans.some((plan) => plan.date === '2026-12-03' && plan.taskIds.includes(task.id)));
  assert.ok(restored.dailyPlans.some((plan) => plan.date === '2026-12-04' && plan.taskIds.includes(task.id)));
  assert.ok(restored.historyEvents.some((event) => event.type === 'task_rescheduled'));
});
