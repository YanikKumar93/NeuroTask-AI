import assert from 'node:assert/strict';
import test from 'node:test';
import { ProductivityRepository } from '../src/storage/repository';
import { createSeedData, DEFAULT_SETTINGS } from '../src/storage/seedData';
import type {
  AppSettings,
  Category,
  DailyPlan,
  DailyProductivityRecord,
  FocusSessionRecord,
  ProductivityGoal,
  HistoryEvent,
  NotificationLogEntry,
  PersistedSnapshot,
  Project,
  Task,
} from '../src/types/domain';
import type { StorageAdapter, StorageMeta, StorageState } from '../src/storage/types';
import { createCsv } from '../src/utils/csvExport';
import { validateBackup } from '../src/utils/backup';
import {
  getRemainingSeconds,
  getResetFocusDurationSeconds,
  getTimerDurationSeconds,
  RESET_FOCUS_MINUTES,
} from '../src/utils/focusTimer';
import { isImportantTask } from '../src/utils/metrics';
import { LocalStorageAdapter } from '../src/storage/localStorageAdapter';

class MemoryAdapter implements StorageAdapter {
  readonly kind = 'localstorage' as const;
  state: StorageState = {
    tasks: [],
    projects: [],
    categories: [],
    historyEvents: [],
    notificationLogs: [],
    dailyPlans: [],
    dailyProductivityRecords: [],
    focusSessions: [],
    goals: [],
    settings: DEFAULT_SETTINGS,
    meta: {
      id: 'app_meta',
      seeded: true,
      schemaVersion: 5,
      lastUpdatedAt: '2026-12-01T00:00:00.000Z',
    },
  };

  async init(): Promise<void> {}
  async loadAll(): Promise<StorageState> { return structuredClone(this.state); }
  async saveTasks(tasks: Task[]): Promise<void> { this.state.tasks = structuredClone(tasks); }
  async saveProjects(projects: Project[]): Promise<void> { this.state.projects = structuredClone(projects); }
  async saveCategories(categories: Category[]): Promise<void> { this.state.categories = structuredClone(categories); }
  async saveHistoryEvents(events: HistoryEvent[]): Promise<void> { this.state.historyEvents = structuredClone(events); }
  async appendHistoryEvent(event: HistoryEvent): Promise<void> { this.state.historyEvents.unshift(structuredClone(event)); }
  async saveNotificationLogs(logs: NotificationLogEntry[]): Promise<void> { this.state.notificationLogs = structuredClone(logs); }
  async saveDailyPlans(plans: DailyPlan[]): Promise<void> { this.state.dailyPlans = structuredClone(plans); }
  async saveDailyProductivityRecords(records: DailyProductivityRecord[]): Promise<void> { this.state.dailyProductivityRecords = structuredClone(records); }
  async saveFocusSessions(sessions: FocusSessionRecord[]): Promise<void> { this.state.focusSessions = structuredClone(sessions); }
  async saveGoals(goals: ProductivityGoal[]): Promise<void> { this.state.goals = structuredClone(goals); }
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

function session(overrides: Partial<FocusSessionRecord> = {}): FocusSessionRecord {
  return {
    id: 'focus-1',
    startedAt: '2026-12-01T10:00:00.000Z',
    completedAt: '2026-12-01T10:25:00.000Z',
    durationMinutes: 25,
    taskId: null,
    taskTitle: null,
    projectId: null,
    ...overrides,
  };
}

test('fresh NeuroTask workspace includes the requested academic and hackathon sample tasks', () => {
  const { tasks } = createSeedData(new Date(2026, 11, 11, 12, 0, 0));
  const titles = new Set(tasks.map((task) => task.title));

  for (const title of [
    'Physics Assignment',
    'Mathematics Test Preparation',
    'C Programming Project',
    'Electronics Lab Report',
    'Hackathon Project Development',
  ]) {
    assert.ok(titles.has(title), `Expected seeded sample task: ${title}`);
  }
});

test('focus timer remaining time clamps at zero and rounds partial seconds up', () => {
  assert.equal(getRemainingSeconds(10_000, 1_001), 9);
  assert.equal(getRemainingSeconds(1_000, 1_001), 0);
});

test('focus timer reset duration matches the active focus or break configuration', () => {
  assert.equal(getTimerDurationSeconds('focus', 25, 5), 1500);
  assert.equal(getTimerDurationSeconds('break', 25, 5), 300);
  assert.equal(RESET_FOCUS_MINUTES, 20);
  assert.equal(getResetFocusDurationSeconds(), 1200);
});

test('dashboard importance follows approaching deadlines rather than a manual priority flag', () => {
  const now = new Date(2026, 11, 11, 12, 0, 0);
  const baseTask: Task = {
    id: 't1',
    title: 'Sample',
    description: '',
    categoryId: null,
    projectId: null,
    priority: 'Low',
    status: 'Not Started',
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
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

  assert.equal(isImportantTask(baseTask), false);
  assert.equal(isImportantTask({ ...baseTask, priority: 'Medium' }), false);
  assert.equal(isImportantTask({ ...baseTask, priority: 'High' }), false);
  assert.equal(isImportantTask({ ...baseTask, priority: 'Critical' }), false);
  assert.equal(isImportantTask({ ...baseTask, isTodaysFocus: true }), false);
  assert.equal(isImportantTask(baseTask, 'Overdue'), false);
  assert.equal(
    isImportantTask({ ...baseTask, deadlineDate: '2026-12-10' }, 'Overdue'),
    true
  );
  assert.equal(
    isImportantTask({ ...baseTask, deadlineDate: '2026-12-12' }, 'At Risk'),
    true
  );
  assert.equal(
    isImportantTask({ ...baseTask, deadlineDate: '2026-12-30' }, 'On Track'),
    false
  );
  assert.equal(
    isImportantTask({ ...baseTask, deadlineDate: '2026-12-12' }, undefined, now),
    true
  );
  assert.equal(
    isImportantTask({ ...baseTask, deadlineDate: '2026-12-30' }, undefined, now),
    false
  );
  assert.equal(
    isImportantTask({
      ...baseTask,
      priority: 'Critical',
      deadlineDate: '2026-12-10',
      status: 'Completed',
    }, 'Overdue'),
    false
  );
});

test('completed focus sessions persist once and restore from JSON snapshots', async () => {
  const firstRepository = new ProductivityRepository(new MemoryAdapter());
  await firstRepository.initialize();
  await firstRepository.addFocusSession(session({ taskId: 'task-1', taskTitle: 'Write report', projectId: 'project-1' }));
  await firstRepository.addFocusSession(session());

  const backup = await firstRepository.exportSnapshot();
  assert.equal(backup.focusSessions?.length, 1);
  assert.equal(backup.focusSessions?.[0].taskTitle, 'Write report');
  validateBackup(backup);

  const restored = new ProductivityRepository(new MemoryAdapter());
  await restored.initialize();
  await restored.importSnapshot(backup);
  assert.deepEqual(restored.getSnapshot().focusSessions, backup.focusSessions);
});

test('daily snapshot freezes focus-session count and minutes', async () => {
  const repository = new ProductivityRepository(new MemoryAdapter());
  await repository.initialize();
  await repository.addFocusSession(session());
  const record = await repository.saveDailyProductivityRecord('2026-12-01');
  assert.equal(record.focusSessionsCompleted, 1);
  assert.equal(record.focusSessionsMinutes, 25);

  await repository.addFocusSession(session({
    id: 'focus-2',
    startedAt: '2026-12-01T11:00:00.000Z',
    completedAt: '2026-12-01T11:25:00.000Z',
  }));
  const sameRecord = await repository.saveDailyProductivityRecord('2026-12-01');
  assert.equal(sameRecord.focusSessionsCompleted, 1);
  assert.equal(sameRecord.focusSessionsMinutes, 25);
});

test('backup validation accepts supported legacy records and rejects malformed restores', async () => {
  const oldBackup = {
    version: 4,
    tasks: [],
    categories: [],
    settings: DEFAULT_SETTINGS,
  };
  validateBackup(oldBackup);

  const repository = new ProductivityRepository(new MemoryAdapter());
  await repository.initialize();
  const before = repository.getSnapshot();
  await assert.rejects(
    repository.importSnapshot({
      ...before,
      version: 99,
    } as PersistedSnapshot),
    /unsupported/
  );
  assert.deepEqual(repository.getSnapshot(), before);
});

test('failed backup persistence leaves the live repository unchanged', async () => {
  const adapter = new MemoryAdapter();
  const repository = new ProductivityRepository(adapter);
  await repository.initialize();
  const before = repository.getSnapshot();
  const originalReplace = adapter.replaceSnapshot.bind(adapter);
  adapter.replaceSnapshot = async () => { throw new Error('simulated storage failure'); };
  await assert.rejects(repository.importSnapshot(before), /simulated storage failure/);
  assert.deepEqual(repository.getSnapshot(), before);
  adapter.replaceSnapshot = originalReplace;
});

test('corrupt local JSON is surfaced instead of silently appearing as empty data', async () => {
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const data = new Map<string, string>([['pcc_v1_tasks', '{not valid json']]);
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    },
  });
  try {
    await assert.rejects(new LocalStorageAdapter().loadAll(DEFAULT_SETTINGS), /invalid JSON/);
    assert.equal(data.get('pcc_v1_tasks'), '{not valid json');
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

test('CSV export quotes delimiters and neutralizes spreadsheet formulas', () => {
  const csv = createCsv(['title', 'notes'], [['=HYPERLINK("https://example.invalid")', 'two, lines\nhere']]);
  assert.match(csv, /"'=HYPERLINK\(""https:\/\/example\.invalid""\)"/);
  assert.match(csv, /"two, lines\nhere"/);
});
