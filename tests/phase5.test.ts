import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  AppSettings,
  Category,
  DailyPlan,
  DailyProductivityRecord,
  FocusSessionRecord,
  HistoryEvent,
  NotificationLogEntry,
  PersistedSnapshot,
  Project,
  Task,
} from '../src/types/domain';
import { DEFAULT_SETTINGS } from '../src/storage/seedData';
import { ProductivityRepository } from '../src/storage/repository';
import type { StorageAdapter, StorageMeta, StorageState } from '../src/storage/types';
import {
  buildDailyProductivityRecord,
  getHistoricalTasksAtDate,
  getRecordedHistoryDates,
} from '../src/utils/history';
import { getProductivityAnalytics } from '../src/utils/analytics';
import { getTodayDateString } from '../src/utils/date';

const today = getTodayDateString();

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Write report',
    description: 'First description',
    categoryId: null,
    projectId: null,
    priority: 'Medium',
    status: 'Not Started',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    startDate: null,
    plannedDate: today,
    deadlineDate: today,
    deadlineTime: '23:59',
    estimatedDurationMinutes: 45,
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
  state: StorageState;

  constructor(settings: AppSettings = DEFAULT_SETTINGS) {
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
      meta: { id: 'app_meta', seeded: true, schemaVersion: 4, lastUpdatedAt: new Date().toISOString() },
    };
  }

  async init(): Promise<void> {}
  async loadAll(): Promise<StorageState> { return structuredClone(this.state); }
  async saveTasks(tasks: Task[]): Promise<void> { this.state.tasks = structuredClone(tasks); }
  async saveProjects(projects: Project[]): Promise<void> { this.state.projects = structuredClone(projects); }
  async saveCategories(categories: Category[]): Promise<void> { this.state.categories = structuredClone(categories); }
  async saveHistoryEvents(events: HistoryEvent[]): Promise<void> { this.state.historyEvents = structuredClone(events); }
  async appendHistoryEvent(event: HistoryEvent): Promise<void> {
    this.state.historyEvents = [structuredClone(event), ...this.state.historyEvents];
  }
  async saveNotificationLogs(logs: NotificationLogEntry[]): Promise<void> { this.state.notificationLogs = structuredClone(logs); }
  async saveDailyPlans(plans: DailyPlan[]): Promise<void> { this.state.dailyPlans = structuredClone(plans); }
  async saveDailyProductivityRecords(records: DailyProductivityRecord[]): Promise<void> {
    this.state.dailyProductivityRecords = structuredClone(records);
  }
  async saveFocusSessions(sessions: FocusSessionRecord[]): Promise<void> {
    this.state.focusSessions = structuredClone(sessions);
  }
  async saveGoals(goals: StorageState['goals']): Promise<void> {
    this.state.goals = structuredClone(goals);
  }
  async saveSettings(settings: AppSettings): Promise<void> { this.state.settings = structuredClone(settings); }
  async saveMeta(meta: StorageMeta): Promise<void> { this.state.meta = structuredClone(meta); }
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

test('task lifecycle and field changes append immutable event snapshots', async () => {
  const adapter = new MemoryAdapter();
  const repo = new ProductivityRepository(adapter);
  await repo.initialize();
  const task = await repo.createTask(makeTask());
  await repo.updateTask(task.id, {
    status: 'In Progress',
    priority: 'High',
    description: 'Revised description',
    deadlineDate: '2099-12-31',
    plannedDate: '2099-12-30',
  });
  await repo.updateTask(task.id, { status: 'Completed' });
  await repo.updateTask(task.id, { status: 'Not Started' });

  const events = repo.getSnapshot().historyEvents;
  assert.ok(events.some((event) => event.type === 'task_started'));
  assert.ok(events.some((event) => event.type === 'task_completed'));
  assert.ok(events.some((event) => event.type === 'task_reopened'));
  assert.ok(events.some((event) => event.type === 'task_priority_changed' && event.previousValue === 'Medium' && event.newValue === 'High'));
  assert.ok(events.some((event) => event.type === 'task_deadline_changed' && event.previousValue === today));
  assert.ok(events.some((event) => event.type === 'task_rescheduled' && event.previousValue === today));
  const descriptionEvent = events.find((event) => event.type === 'task_description_updated');
  assert.equal(descriptionEvent?.taskSnapshot?.description, 'Revised description');

  await repo.deleteTask(task.id);
  const tombstone = repo.getSnapshot().historyEvents.find((event) => event.type === 'task_deleted');
  assert.equal(tombstone?.taskSnapshot?.title, 'Write report');
});

test('historical task state and daily records remain stable after later edits', () => {
  const original = makeTask({
    id: 'historical-task',
    title: 'Original title',
    createdAt: '2025-01-01T10:00:00.000Z',
    plannedDate: '2025-01-03',
    deadlineDate: '2025-01-04',
  });
  const originalSnapshot = {
    id: original.id,
    title: original.title,
    description: original.description,
    priority: original.priority,
    status: original.status,
    categoryId: null,
    categoryName: null,
    projectId: null,
    projectName: null,
    plannedDate: original.plannedDate,
    deadlineDate: original.deadlineDate,
    deadlineTime: original.deadlineTime,
    estimatedDurationMinutes: original.estimatedDurationMinutes,
    actualDurationMinutes: null,
    isTodaysFocus: false,
    completedAt: null,
    createdAt: original.createdAt,
  };
  const laterSnapshot = { ...originalSnapshot, title: 'Renamed later', status: 'Completed' as const, completedAt: '2025-01-05T12:00:00.000Z' };
  const events: HistoryEvent[] = [
    { id: 'created', timestamp: '2025-01-01T10:00:00.000Z', type: 'task_created', entityType: 'task', entityId: original.id, entityTitle: original.title, taskSnapshot: originalSnapshot },
    { id: 'planned', timestamp: '2025-01-03T08:00:00.000Z', type: 'daily_plan_updated', entityType: 'daily_plan', entityId: '2025-01-03', entityTitle: 'Added task', metadata: { date: '2025-01-03', taskId: original.id, action: 'added' }, taskSnapshot: originalSnapshot },
    { id: 'completed', timestamp: '2025-01-05T12:00:00.000Z', type: 'task_completed', entityType: 'task', entityId: original.id, entityTitle: 'Renamed later', taskSnapshot: laterSnapshot },
  ];
  const plan: DailyPlan = { date: '2025-01-03', taskIds: [original.id], goals: [], notes: '', updatedAt: '2025-01-03T08:00:00.000Z' };

  const dayBeforeCompletion = buildDailyProductivityRecord('2025-01-03', [{ ...original, ...laterSnapshot }], events, [plan]);
  assert.equal(dayBeforeCompletion.plannedTasks[0]?.title, 'Original title');
  assert.equal(dayBeforeCompletion.pendingTasks.length, 1);
  assert.equal(dayBeforeCompletion.completedTasks.length, 0);

  const historyAfterEdit = getHistoricalTasksAtDate('2025-01-03', [{ ...original, ...laterSnapshot }], events);
  assert.equal(historyAfterEdit[0]?.title, 'Original title');
  assert.equal(getHistoricalTasksAtDate('2025-01-05', [original], events)[0]?.title, 'Renamed later');

  const frozen = { ...dayBeforeCompletion, createdAt: new Date().toISOString() };
  const laterRead = buildDailyProductivityRecord(
    '2025-01-03', [{ ...original, ...laterSnapshot }], events, [plan], 60, [frozen]
  );
  assert.equal(laterRead.plannedTasks[0]?.title, 'Original title');
});

test('daily snapshot is first-write-wins and backup restore includes events and records', async () => {
  const firstAdapter = new MemoryAdapter();
  const repo = new ProductivityRepository(firstAdapter);
  await repo.initialize();
  const task = await repo.createTask(makeTask());
  await repo.addTaskToDailyPlan(today, task.id);
  await repo.updateTask(task.id, { status: 'Completed' });
  const saved = await repo.saveDailyProductivityRecord(today);
  await repo.updateTask(task.id, { title: 'Changed after snapshot' });
  const sameRecord = await repo.saveDailyProductivityRecord(today);
  assert.equal(sameRecord.plannedTasks[0]?.title, saved.plannedTasks[0]?.title);

  const backup = await repo.exportSnapshot();
  const restored = new ProductivityRepository(new MemoryAdapter());
  await restored.initialize();
  await restored.importSnapshot(backup);
  assert.equal(restored.getSnapshot().historyEvents.length, backup.historyEvents.length);
  assert.deepEqual(restored.getSnapshot().dailyProductivityRecords, backup.dailyProductivityRecords);
  assert.equal(restored.getSnapshot().dailyProductivityRecords?.[0]?.completedTasks[0]?.title, 'Write report');
});

test('daily goals create frozen achievement events and task history is not capped at 1000 events', async () => {
  const repo = new ProductivityRepository(new MemoryAdapter());
  await repo.initialize();
  const firstTask = await repo.createTask(makeTask());
  await repo.addDailyGoal(today, { type: 'complete_count', title: 'Finish one task', targetCount: 1 });
  await repo.updateTask(firstTask.id, { status: 'Completed' });
  await repo.saveDailyProductivityRecord(today);
  assert.ok(repo.getSnapshot().historyEvents.some((event) => event.type === 'daily_goal_achieved'));

  for (let index = 0; index < 101; index++) {
    const task = await repo.createTask(makeTask({ title: `Task ${index}`, plannedDate: null }));
    await repo.updateTask(task.id, {
      status: 'In Progress',
      priority: 'High',
      description: 'Updated',
      deadlineDate: '2099-01-01',
      plannedDate: '2099-01-02',
      projectId: 'project-history',
      categoryId: 'category-history',
      isTodaysFocus: true,
    });
  }
  const events = repo.getSnapshot().historyEvents;
  assert.ok(events.length > 1000);
  assert.ok(events.some((event) => event.entityTitle === 'Write report' && event.type === 'task_created'));
});

test('history date index includes task activity and frozen records', () => {
  const events: HistoryEvent[] = [
    { id: 'event-1', timestamp: '2025-02-03T11:00:00.000Z', type: 'task_completed', entityType: 'task', entityId: 'task-1', entityTitle: 'Done' },
  ];
  const record = buildDailyProductivityRecord('2025-02-04', [], events, []);
  assert.equal(record.focusSessionsCompleted, null);
  assert.deepEqual(getRecordedHistoryDates(events, [record]), ['2025-02-04', '2025-02-03']);
});

test('deleting a task on its planned day preserves it in the reconstructed daily record', () => {
  const task = makeTask({ id: 'deleted-task', createdAt: `${today}T08:00:00.000Z` });
  const snapshot = {
    id: task.id,
    title: task.title,
    description: task.description,
    priority: task.priority,
    status: task.status,
    categoryId: null,
    categoryName: null,
    projectId: null,
    projectName: null,
    plannedDate: today,
    deadlineDate: task.deadlineDate,
    deadlineTime: task.deadlineTime,
    estimatedDurationMinutes: task.estimatedDurationMinutes,
    actualDurationMinutes: null,
    isTodaysFocus: false,
    completedAt: null,
    createdAt: task.createdAt,
  };
  const events: HistoryEvent[] = [
    { id: 'create', timestamp: `${today}T08:00:00.000Z`, type: 'task_created', entityType: 'task', entityId: task.id, entityTitle: task.title, taskSnapshot: snapshot },
    { id: 'delete', timestamp: `${today}T09:00:00.000Z`, type: 'task_deleted', entityType: 'task', entityId: task.id, entityTitle: task.title, taskSnapshot: snapshot },
  ];
  const record = buildDailyProductivityRecord(today, [], events, []);
  assert.equal(record.plannedTasks[0]?.id, task.id);
  assert.equal(record.pendingTasks[0]?.id, task.id);
});

test('analytics deadline outcomes use the deadline snapshot recorded at completion', () => {
  const task = makeTask({
    id: 'deadline-history',
    status: 'Completed',
    createdAt: '2025-01-01T08:00:00.000Z',
    plannedDate: null,
    deadlineDate: '2025-01-30',
    completedAt: '2025-01-04T12:00:00.000Z',
  });
  const snapshot = {
    id: task.id,
    title: task.title,
    description: task.description,
    priority: task.priority,
    status: task.status,
    categoryId: null,
    categoryName: null,
    projectId: null,
    projectName: null,
    plannedDate: null,
    deadlineDate: '2025-01-03',
    deadlineTime: '18:00',
    estimatedDurationMinutes: 45,
    actualDurationMinutes: null,
    isTodaysFocus: false,
    completedAt: '2025-01-04T12:00:00.000Z',
    createdAt: task.createdAt,
  };
  const events: HistoryEvent[] = [
    { id: 'created-deadline', timestamp: '2025-01-01T08:00:00.000Z', type: 'task_created', entityType: 'task', entityId: task.id, entityTitle: task.title, taskSnapshot: { ...snapshot, status: 'Not Started', completedAt: null } },
    { id: 'completed-deadline', timestamp: '2025-01-04T12:00:00.000Z', type: 'task_completed', entityType: 'task', entityId: task.id, entityTitle: task.title, taskSnapshot: snapshot },
  ];
  const summary = getProductivityAnalytics(
    [task], [], [], events, { startDate: '2025-01-01', endDate: '2025-01-04' }, new Date(2025, 0, 4, 23, 0)
  );
  assert.equal(summary.completedAfterDeadline, 1);
  assert.equal(summary.completedBeforeDeadline, 0);
});
