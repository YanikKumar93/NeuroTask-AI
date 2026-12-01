import assert from 'node:assert/strict';
import test from 'node:test';
import type { Category, HistoryEvent, Project, Task } from '../src/types/domain';
import {
  getAnalyticsRange,
  getPeriodReport,
  getProductivityAnalytics,
  getProjectProgressSeries,
} from '../src/utils/analytics';

const NOW = new Date(2026, 11, 2, 12, 0);

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Sample task',
    description: '',
    categoryId: 'category-1',
    projectId: 'project-1',
    priority: 'High',
    status: 'Completed',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    startDate: null,
    plannedDate: '2026-12-02',
    deadlineDate: '2026-12-02',
    deadlineTime: '18:00',
    estimatedDurationMinutes: 45,
    actualDurationMinutes: null,
    reminder: { enabled: false, offsetMinutes: null, customDateTime: null, channel: 'none' },
    reminders: [],
    notes: '',
    tags: [],
    isTodaysFocus: false,
    completedAt: '2026-12-02T11:00:00.000Z',
    ...overrides,
  };
}

function event(
  id: string,
  type: HistoryEvent['type'],
  entityId: string,
  timestamp: string
): HistoryEvent {
  return { id, type, entityType: 'task', entityId, entityTitle: entityId, timestamp };
}

const categories: Category[] = [
  { id: 'category-1', name: 'Work', color: '#4f46e5', createdAt: '2026-01-01', updatedAt: '2026-01-01' },
];
const projects: Project[] = [
  {
    id: 'project-1',
    name: 'Project A',
    description: '',
    startDate: null,
    deadline: '2026-12-31',
    priority: 'High',
    status: 'In Progress',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
];

test('date range presets return exact rolling windows and custom dates', () => {
  const task = makeTask({ createdAt: '2025-01-01T12:00:00.000Z' });
  assert.deepEqual(
    getAnalyticsRange('7d', [task], [], '', '', NOW),
    { startDate: '2026-11-26', endDate: '2026-12-02' }
  );
  assert.deepEqual(
    getAnalyticsRange('custom', [task], [], '2026-11-01', '2026-11-15', NOW),
    { startDate: '2026-11-01', endDate: '2026-11-15' }
  );
  assert.deepEqual(
    getAnalyticsRange('all', [task], [], '', '', NOW),
    { startDate: '2025-01-01', endDate: '2026-12-02' }
  );
  assert.deepEqual(
    getAnalyticsRange('6m', [], [], '', '', NOW),
    { startDate: '2026-06-02', endDate: '2026-12-02' }
  );
  assert.deepEqual(
    getAnalyticsRange('custom', [], [], '2026-12-01', '2026-11-30', NOW),
    { startDate: '2026-11-30', endDate: '2026-11-30' }
  );
});

test('summary, chart buckets, category and project distributions use stored task events', () => {
  const tasks = [
    makeTask(),
    makeTask({
      id: 'task-2',
      status: 'In Progress',
      createdAt: '2026-12-02T09:00:00.000Z',
      completedAt: null,
      deadlineDate: '2026-11-30',
      plannedDate: '2026-12-02',
      estimatedDurationMinutes: 60,
    }),
    makeTask({
      id: 'task-3',
      status: 'Not Started',
      categoryId: null,
      projectId: null,
      createdAt: '2026-11-20T09:00:00.000Z',
      completedAt: null,
      plannedDate: null,
    }),
    makeTask({
      id: 'task-late',
      status: 'Completed',
      createdAt: '2026-11-28T09:00:00.000Z',
      completedAt: '2026-12-01T22:00:00.000Z',
      deadlineDate: '2026-11-30',
      plannedDate: null,
    }),
  ];
  const events = [
    event('create-1', 'task_created', 'task-1', '2026-12-01T10:00:00.000Z'),
    event('complete-1', 'task_completed', 'task-1', '2026-12-02T11:00:00.000Z'),
    event('create-2', 'task_created', 'task-2', '2026-12-02T09:00:00.000Z'),
    event('create-3', 'task_created', 'task-3', '2026-11-20T09:00:00.000Z'),
    event('create-late', 'task_created', 'task-late', '2026-11-28T09:00:00.000Z'),
    event('complete-late', 'task_completed', 'task-late', '2026-12-01T22:00:00.000Z'),
  ];
  const range = { startDate: '2026-11-26', endDate: '2026-12-02' };
  const summary = getProductivityAnalytics(tasks, projects, categories, events, range, NOW);
  assert.equal(summary.created, 3);
  assert.equal(summary.completed, 2);
  assert.equal(summary.pending, 0);
  assert.equal(summary.inProgress, 1);
  assert.equal(summary.overdue, 1);
  assert.equal(summary.completionPercentage, 67);
  assert.equal(summary.completedBeforeDeadline, 1);
  assert.equal(summary.completedAfterDeadline, 1);
  assert.equal(summary.categoryDistribution.find((item) => item.label === 'Work')?.total, 3);
  assert.equal(summary.projectDistribution.find((item) => item.label === 'Project A')?.total, 3);
  assert.equal(summary.buckets.length, 7);
  assert.equal(summary.buckets.find((bucket) => bucket.date === '2026-12-02')?.created, 1);
  assert.equal(summary.buckets.find((bucket) => bucket.date === '2026-12-02')?.workloadMinutes, 60);
  assert.equal(summary.workloadDistribution.reduce((sum, item) => sum + item.count, 0), 7);
  const tighterCapacity = getProductivityAnalytics(
    tasks,
    projects,
    categories,
    events,
    range,
    NOW,
    {
      dailyCapacityMinutes: 45,
      lightMaxRatio: 0.5,
      moderateMaxRatio: 0.85,
      heavyMaxRatio: 1.05,
      unestimatedFallbackMinutes: 30,
    }
  );
  assert.equal(tighterCapacity.workloadDistribution.find((item) => item.label.startsWith('Overloaded'))?.count, 1);
});

test('weekly and monthly reports compare the prior period; project progress uses history events', () => {
  const tasks = [
    makeTask(),
    makeTask({
      id: 'task-previous',
      status: 'In Progress',
      createdAt: '2026-11-24T10:00:00.000Z',
      completedAt: null,
      deadlineDate: '2026-11-25',
      plannedDate: null,
    }),
  ];
  const events = [
    event('create-current', 'task_created', 'task-1', '2026-12-01T10:00:00.000Z'),
    event('complete-current', 'task_completed', 'task-1', '2026-12-02T11:00:00.000Z'),
    event('create-previous', 'task_created', 'task-previous', '2026-11-24T10:00:00.000Z'),
  ];
  const weekly = getPeriodReport('week', tasks, categories, projects, events, '2026-12-02');
  assert.equal(weekly.created, 1);
  assert.equal(weekly.completed, 1);
  assert.equal(weekly.previousCreated, 1);
  assert.equal(weekly.pending, 0);
  assert.equal(weekly.categories[0].label, 'Work');

  const monthly = getPeriodReport('month', tasks, categories, projects, events, '2026-12-02');
  assert.equal(monthly.startDate, '2026-12-01');
  assert.equal(monthly.endDate, '2026-12-31');
  assert.equal(monthly.previousCreated, 1);

  const trend = getProjectProgressSeries('project-1', tasks, events, {
    startDate: '2026-11-26',
    endDate: '2026-12-02',
  });
  assert.deepEqual(trend, [{ date: '2026-12-02', completed: 1 }]);
});

test('empty data produces zero statistics and usable empty buckets', () => {
  const range = getAnalyticsRange('7d', [], [], '', '', NOW);
  const summary = getProductivityAnalytics([], [], [], [], range, NOW);
  assert.equal(summary.created, 0);
  assert.equal(summary.completed, 0);
  assert.equal(summary.completionPercentage, 0);
  assert.equal(summary.averageCompletionRate, 0);
  assert.equal(summary.buckets.length, 7);
  assert.ok(summary.buckets.every((bucket) => bucket.created === 0 && bucket.completed === 0));
});
