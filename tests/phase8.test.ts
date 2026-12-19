import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_SETTINGS } from '../src/storage/seedData';
import { ProductivityRepository } from '../src/storage/repository';
import type {
  AppSettings,
  Category,
  DailyPlan,
  DailyProductivityRecord,
  FocusSessionRecord,
  GoalCreateInput,
  HistoryEvent,
  NotificationLogEntry,
  PersistedSnapshot,
  Project,
  ProductivityGoal,
  Task,
  TaskCreateInput,
} from '../src/types/domain';
import type { StorageAdapter, StorageMeta, StorageState } from '../src/storage/types';
import {
  generateMockSchedule,
  generateWhatIfPreview,
  parseWhatIfPrompt,
  type ScheduleRequest,
} from '../src/services/aiWorkflowService';
import { buildProgressAnalystReport } from '../src/utils/progressAnalyst';
import { buildDueCandidates } from '../src/services/notificationEngine';

const NOW = '2026-12-18T12:00:00.000Z';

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
    dependsOnTaskIds: [],
    goalId: null,
    ...overrides,
  };
}

function createInput(overrides: Partial<Task> = {}): TaskCreateInput {
  const task = makeTask(overrides);
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, completedAt: _completedAt, ...input } = task;
  return input;
}

function scheduleRequest(tasks: Task[], overrides: Partial<ScheduleRequest> = {}): ScheduleRequest {
  return {
    tasks,
    allTasks: tasks,
    dailyPlans: [],
    startDate: '2026-12-21',
    days: 7,
    availableHoursPerDay: 4,
    settings: {
      ...DEFAULT_SETTINGS.workload,
      workingDays: [0, 1, 2, 3, 4, 5, 6],
    },
    ...overrides,
  };
}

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
    meta: { id: 'app_meta', seeded: true, schemaVersion: 5, lastUpdatedAt: NOW },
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

test('scheduler places prerequisites before higher-priority dependent tasks', () => {
  const prerequisite = makeTask({ id: 'code', title: 'Write code', priority: 'Low' });
  const dependent = makeTask({
    id: 'submit',
    title: 'Submit project',
    priority: 'Critical',
    dependsOnTaskIds: ['code'],
  });
  const preview = generateMockSchedule(scheduleRequest([dependent, prerequisite]));
  const codeBlock = preview.blocks.find((block) => block.taskId === 'code');
  const submitBlock = preview.blocks.find((block) => block.taskId === 'submit');
  assert.ok(codeBlock && submitBlock);
  assert.ok(
    codeBlock.date < submitBlock.date ||
      (codeBlock.date === submitBlock.date && codeBlock.endTime <= submitBlock.startTime)
  );
});

test('cyclic and unavailable prerequisites leave dependent tasks unscheduled', () => {
  const first = makeTask({ id: 'first', dependsOnTaskIds: ['second'] });
  const second = makeTask({ id: 'second', dependsOnTaskIds: ['first'] });
  const preview = generateMockSchedule(scheduleRequest([first, second]));
  assert.equal(preview.blocks.length, 0);
  assert.equal(preview.unscheduled.length, 2);
  assert.ok(preview.unscheduled.every((item) => item.reason.includes('cycle')));
});

test('what-if previews compare capacity changes and never mutate actual tasks', () => {
  const task = makeTask({
    id: 'physics',
    title: 'Physics Assignment',
    deadlineDate: '2026-12-21',
    estimatedDurationMinutes: 120,
  });
  const request = scheduleRequest([task], {
    startDate: '2026-12-21',
    days: 1,
  });
  const preview = generateWhatIfPreview(request, { availableHoursPerDay: 0.5 });
  assert.equal(task.plannedDate, null);
  assert.equal(preview.baseline.blocks.length, 1);
  assert.equal(preview.alternative.blocks.length, 0);
  assert.equal(preview.differences[0]?.status, 'removed');
  assert.equal(preview.deadlineRisks[0]?.taskId, 'physics');
  assert.match(preview.alternative.explanation, /actual task dates and deadlines are unchanged/i);
});

test('what-if prompt interpretation extracts capacity, dates, and finish-by goals', () => {
  const task = makeTask({ id: 'physics', title: 'Physics Assignment' });
  assert.deepEqual(
    parseWhatIfPrompt('What if I have only two hours tomorrow?', [task], '2026-12-18'),
    { availableHoursPerDay: 2, startDate: '2026-12-19', days: 1 }
  );
  const finishHints = parseWhatIfPrompt('What if I finish all pending tasks by Sunday?', [task], '2026-12-18');
  assert.equal(finishHints.finishAllPendingByDate, '2026-12-20');
  assert.equal(finishHints.days, 3);
  assert.equal(finishHints.startDate, '2026-12-18');
});

test('repository validates task dependency cycles and persists goal milestones and links', async () => {
  const adapter = new MemoryAdapter();
  const repository = new ProductivityRepository(adapter);
  await repository.initialize();
  const goalInput: GoalCreateInput = {
    title: 'Complete portfolio',
    description: 'Build a project portfolio.',
    targetDate: '2027-01-31',
    milestones: [{ id: 'milestone-1', title: 'Finish first project', dueDate: '2026-12-31', completedAt: null }],
  };
  const goal = await repository.createGoal(goalInput);
  const first = await repository.createTask(createInput({ id: 'unused-first', title: 'Write code', goalId: goal.id }));
  const second = await repository.createTask(createInput({ title: 'Submit project' }));
  await repository.updateTask(second.id, { dependsOnTaskIds: [first.id] });
  await assert.rejects(
    repository.updateTask(first.id, { dependsOnTaskIds: [second.id] }),
    /cycle/
  );
  await repository.updateGoal(goal.id, {
    milestones: [{ ...goal.milestones[0], completedAt: NOW }],
  });
  assert.equal(repository.getSnapshot().goals?.[0].milestones[0].completedAt, NOW);
  assert.equal(repository.getSnapshot().tasks.find((task) => task.id === first.id)?.goalId, goal.id);
  await repository.deleteGoal(goal.id);
  assert.equal(repository.getSnapshot().tasks.find((task) => task.id === first.id)?.goalId, null);
  assert.equal(adapter.state.goals.length, 0);
});

test('progress analyst reports use task events, actual focus sessions, and workload data', () => {
  const completed = makeTask({
    id: 'done',
    title: 'Completed task',
    status: 'Completed',
    completedAt: '2026-12-18T10:00:00.000Z',
  });
  const pending = makeTask({
    id: 'pending',
    title: 'Pending task',
    plannedDate: '2026-12-18',
    deadlineDate: '2026-12-18',
    estimatedDurationMinutes: 60,
  });
  const report = buildProgressAnalystReport(
    'day',
    [completed, pending],
    [],
    [{
      id: 'focus-1',
      startedAt: '2026-12-18T09:00:00.000Z',
      completedAt: '2026-12-18T09:25:00.000Z',
      durationMinutes: 25,
      taskId: 'pending',
      taskTitle: pending.title,
      projectId: null,
    }],
    [],
    DEFAULT_SETTINGS.workload,
    '2026-12-18',
    1,
    new Date('2026-12-18T12:00:00.000Z')
  );
  assert.equal(report.completed, 1);
  assert.equal(report.remaining, 1);
  assert.equal(report.completionPercentage, 50);
  assert.equal(report.focusSessions, 1);
  assert.equal(report.focusMinutes, 25);
  assert.equal(report.workloadDistribution[0].estimatedMinutes, 60);
});

test('workload reminders are generated for overloaded scheduled days', () => {
  const tasks = [
    makeTask({ id: 'a', plannedDate: '2026-12-18', estimatedDurationMinutes: 180 }),
    makeTask({ id: 'b', plannedDate: '2026-12-18', estimatedDurationMinutes: 180 }),
  ];
  const settings = {
    ...DEFAULT_SETTINGS,
    notifications: {
      ...DEFAULT_SETTINGS.notifications,
      enabled: true,
      types: { ...DEFAULT_SETTINGS.notifications.types, workloadWarnings: true },
    },
  };
  const candidates = buildDueCandidates(tasks, settings, new Date('2026-12-18T12:00:00.000Z'));
  assert.ok(candidates.some((candidate) =>
    candidate.type === 'workload_warning' && candidate.dedupeKey === 'workload-warning:2026-12-18'
  ));
});

test('scheduled-task reminders include daily-plan tasks and skip completed tasks', () => {
  const task = makeTask({ id: 'daily-plan-task', plannedDate: null });
  const completed = makeTask({ id: 'completed-task', status: 'Completed', plannedDate: '2026-12-18' });
  const settings = {
    ...DEFAULT_SETTINGS,
    notifications: {
      ...DEFAULT_SETTINGS.notifications,
      enabled: true,
      types: { ...DEFAULT_SETTINGS.notifications.types, scheduledTaskReminders: true },
    },
  };
  const candidates = buildDueCandidates(
    [task, completed],
    settings,
    new Date(2026, 11, 18, 12),
    [{ date: '2026-12-18', taskIds: [task.id], goals: [], notes: '', updatedAt: NOW }]
  );
  assert.ok(candidates.some((candidate) =>
    candidate.type === 'scheduled_task_reminder' &&
    candidate.dedupeKey === 'scheduled-task:daily-plan-task:2026-12-18'
  ));
  assert.ok(!candidates.some((candidate) => candidate.taskId === completed.id));
});
