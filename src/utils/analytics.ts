import type {
  AppSettings,
  Category,
  HistoryEvent,
  Priority,
  Project,
  Task,
  TaskStatus,
} from '../types/domain';
import { addDaysToDateString, getTodayDateString, isTaskOverdue } from './date';
import { getHistoricalTasksAtDate } from './history';

export type AnalyticsRangePreset =
  | '7d'
  | '30d'
  | '90d'
  | '6m'
  | '12m'
  | 'all'
  | 'custom';

export interface AnalyticsRange {
  startDate: string;
  endDate: string;
}

export interface AnalyticsBucket {
  date: string;
  label: string;
  created: number;
  completed: number;
  completionRate: number;
  overdue: number;
  workloadMinutes: number;
}

export interface DistributionItem {
  id: string;
  label: string;
  total: number;
  completed: number;
  pending: number;
  completionRate: number;
}

export interface AnalyticsSummary {
  created: number;
  completed: number;
  pending: number;
  inProgress: number;
  overdue: number;
  completedBeforeDeadline: number;
  completedAfterDeadline: number;
  completionPercentage: number;
  averageCompletionRate: number;
  dailyProductivity: number;
  weeklyProductivity: number;
  monthlyProductivity: number;
  previousCreated: number;
  previousCompleted: number;
  previousCompletionPercentage: number;
  completionChange: number;
  priorityDistribution: DistributionItem[];
  statusDistribution: DistributionItem[];
  categoryDistribution: DistributionItem[];
  projectDistribution: DistributionItem[];
  workloadDistribution: { label: string; count: number }[];
  buckets: AnalyticsBucket[];
}

export interface PeriodReport {
  startDate: string;
  endDate: string;
  created: number;
  completed: number;
  pending: number;
  overdue: number;
  completionRate: number;
  categories: DistributionItem[];
  projects: DistributionItem[];
  workloadMinutes: number;
  previousCreated: number;
  previousCompleted: number;
  previousOverdue: number;
  previousCompletionRate: number;
}

const PRIORITIES: Priority[] = ['Critical', 'High', 'Medium', 'Low'];
const STATUSES: TaskStatus[] = ['Not Started', 'In Progress', 'On Hold', 'Completed'];
function dateFromTimestamp(value: string | null | undefined): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : getTodayDateString(parsed);
}

function dateInRange(date: string | null, range: AnalyticsRange): boolean {
  return Boolean(date && date >= range.startDate && date <= range.endDate);
}

function dateAtStart(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function dateString(date: Date): string {
  return getTodayDateString(date);
}

function daysBetweenInclusive(range: AnalyticsRange): number {
  return Math.max(
    1,
    Math.round((dateAtStart(range.endDate).getTime() - dateAtStart(range.startDate).getTime()) / 86400000) + 1
  );
}

function periodStart(endDate: string, days: number): string {
  return addDaysToDateString(endDate, -(days - 1));
}

function subtractCalendarMonths(dateStr: string, months: number): string {
  const date = dateAtStart(dateStr);
  const targetMonth = date.getMonth() - months;
  const targetLastDay = new Date(date.getFullYear(), targetMonth + 1, 0).getDate();
  return dateString(new Date(date.getFullYear(), targetMonth, Math.min(date.getDate(), targetLastDay)));
}

export function getAnalyticsRange(
  preset: AnalyticsRangePreset,
  tasks: Task[],
  historyEvents: HistoryEvent[],
  customStart: string,
  customEnd: string,
  now: Date = new Date()
): AnalyticsRange {
  const endDate = getTodayDateString(now);
  if (preset === 'custom') {
    const requestedStart = customStart || customEnd || endDate;
    const requestedEnd = customEnd || endDate;
    return requestedStart <= requestedEnd
      ? { startDate: requestedStart, endDate: requestedEnd }
      : { startDate: requestedEnd, endDate: requestedEnd };
  }
  if (preset === 'all') {
    const dates = [
      ...tasks.map((task) => dateFromTimestamp(task.createdAt)),
      ...historyEvents
        .filter(
          (event) =>
            event.entityType === 'task' &&
            (event.type === 'task_created' || event.type === 'task_completed')
        )
        .map((event) => dateFromTimestamp(event.timestamp)),
    ].filter((date): date is string => date !== null);
    return { startDate: dates.sort()[0] ?? endDate, endDate };
  }
  if (preset === '6m') return { startDate: subtractCalendarMonths(endDate, 6), endDate };
  if (preset === '12m') return { startDate: subtractCalendarMonths(endDate, 12), endDate };
  const days = preset === '7d' ? 7 : preset === '30d' ? 30 : 90;
  return { startDate: periodStart(endDate, days), endDate };
}

function taskEventDates(
  tasks: Task[],
  historyEvents: HistoryEvent[],
  type: 'task_created' | 'task_completed'
): Map<string, string[]> {
  const field = type === 'task_created' ? 'createdAt' : 'completedAt';
  const eventDates = new Map<string, string[]>();
  const eventsByTask = new Set<string>();

  for (const event of historyEvents) {
    if (event.entityType !== 'task' || event.type !== type) continue;
    const date = dateFromTimestamp(event.timestamp);
    if (!date) continue;
    const entries = eventDates.get(event.entityId) ?? [];
    entries.push(date);
    eventDates.set(event.entityId, entries);
    eventsByTask.add(event.entityId);
  }

  for (const task of tasks) {
    if (eventsByTask.has(task.id)) continue;
    const date = dateFromTimestamp(task[field]);
    if (date) eventDates.set(task.id, [date]);
  }
  return eventDates;
}

function deadlineMet(
  task: Pick<Task, 'deadlineDate' | 'deadlineTime' | 'completedAt'>,
  completedDate: string,
  completionTimestamp?: string
): boolean {
  if (!task.deadlineDate) return false;
  if (completedDate < task.deadlineDate) return true;
  if (completedDate > task.deadlineDate) return false;
  const completedAt = completionTimestamp
    ? new Date(completionTimestamp)
    : task.completedAt
      ? new Date(task.completedAt)
      : null;
  if (!task.deadlineTime || !completedAt || Number.isNaN(completedAt.getTime())) return true;
  const [hours, minutes] = task.deadlineTime.split(':').map(Number);
  return completedAt.getHours() < hours || (completedAt.getHours() === hours && completedAt.getMinutes() <= minutes);
}

function makeDistribution(
  entries: Array<{ id: string; label: string; task: Task }>,
  labels: string[]
): DistributionItem[] {
  return labels.map((label) => {
    const matching = entries.filter((entry) => entry.label === label);
    const completed = matching.filter((entry) => entry.task.status === 'Completed').length;
    return {
      id: label,
      label,
      total: matching.length,
      completed,
      pending: matching.length - completed,
      completionRate: matching.length === 0 ? 0 : Math.round((completed / matching.length) * 100),
    };
  });
}

function endOfDate(date: string): Date {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day, 23, 59, 59, 999);
}

function projectHistoricalTasks(date: string, tasks: Task[], events: HistoryEvent[]): Task[] {
  const currentById = new Map(tasks.map((task) => [task.id, task]));
  return getHistoricalTasksAtDate(date, tasks, events).map((snapshot) => {
    const current = currentById.get(snapshot.id);
    return {
      ...(current ?? {
        id: snapshot.id,
        title: snapshot.title,
        description: snapshot.description,
        categoryId: snapshot.categoryId,
        projectId: snapshot.projectId,
        priority: snapshot.priority,
        status: snapshot.status,
        createdAt: snapshot.createdAt,
        updatedAt: snapshot.createdAt,
        startDate: null,
        plannedDate: snapshot.plannedDate,
        deadlineDate: snapshot.deadlineDate,
        deadlineTime: snapshot.deadlineTime,
        estimatedDurationMinutes: snapshot.estimatedDurationMinutes,
        actualDurationMinutes: snapshot.actualDurationMinutes,
        reminder: { enabled: false, offsetMinutes: null, customDateTime: null, channel: 'none' as const },
        reminders: [],
        notes: '',
        tags: [],
        isTodaysFocus: snapshot.isTodaysFocus,
        completedAt: snapshot.completedAt,
      }),
      ...snapshot,
    };
  });
}

function createBuckets(
  tasks: Task[],
  range: AnalyticsRange,
  creationDates: Map<string, string[]>,
  completionDates: Map<string, string[]>,
  historyEvents: HistoryEvent[],
  unestimatedFallbackMinutes: number,
  now: Date
): AnalyticsBucket[] {
  const totalDays = daysBetweenInclusive(range);
  const bucketDays = totalDays > 90 ? 7 : 1;
  const monthly = totalDays > 365;
  const buckets: AnalyticsBucket[] = [];

  for (let start = range.startDate; start <= range.endDate;) {
    const startDate = dateAtStart(start);
    const nextStartDate = monthly
      ? new Date(startDate.getFullYear(), startDate.getMonth() + 1, 1)
      : new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + bucketDays);
    const bucketEndDate = new Date(nextStartDate.getFullYear(), nextStartDate.getMonth(), nextStartDate.getDate() - 1);
    const end = dateString(bucketEndDate);
    const bucketEnd = end > range.endDate ? range.endDate : end;
    const contains = (date: string) => date >= start && date <= bucketEnd;
    const created = [...creationDates.values()].flat().filter(contains).length;
    const completed = [...completionDates.values()].flat().filter(contains).length;
    const asOfTasks = projectHistoricalTasks(bucketEnd, tasks, historyEvents);
    const overdue = asOfTasks.filter(
      (task) =>
        task.status !== 'Completed' &&
        task.deadlineDate !== null &&
        task.deadlineDate <= bucketEnd &&
        isTaskOverdue(task, bucketEnd >= getTodayDateString(now) ? now : endOfDate(bucketEnd))
    ).length;
    const plannedTasks = asOfTasks
      .filter(
        (task) =>
          task.status !== 'Completed' &&
          task.plannedDate !== null &&
          task.plannedDate >= start &&
          task.plannedDate <= bucketEnd
      );
    const workloadMinutes = plannedTasks.reduce(
      (sum, task) => sum + (task.estimatedDurationMinutes ?? unestimatedFallbackMinutes),
      0
    );
    const createdTaskIds = [...creationDates.entries()]
      .filter(([, dates]) => dates.some(contains))
      .map(([taskId]) => taskId);
    const completedCohort = asOfTasks.filter(
      (task) => createdTaskIds.includes(task.id) && task.status === 'Completed'
    ).length;

    buckets.push({
      date: start,
      label: monthly
        ? dateAtStart(start).toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
        : bucketDays === 1
        ? dateAtStart(start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        : `Week of ${dateAtStart(start).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
      created,
      completed,
      completionRate: createdTaskIds.length === 0 ? 0 : Math.round((completedCohort / createdTaskIds.length) * 100),
      overdue,
      workloadMinutes,
    });
    start = dateString(nextStartDate);
  }
  return buckets;
}

export function getProductivityAnalytics(
  tasks: Task[],
  projects: Project[],
  categories: Category[],
  historyEvents: HistoryEvent[],
  range: AnalyticsRange,
  now: Date = new Date(),
  settings?: AppSettings['workload']
): AnalyticsSummary {
  const creationDates = taskEventDates(tasks, historyEvents, 'task_created');
  const completionDates = taskEventDates(tasks, historyEvents, 'task_completed');
  const created = [...creationDates.values()].flat().filter((date) => dateInRange(date, range)).length;
  const taskMap = new Map(tasks.map((task) => [task.id, task]));
  const completionHistoryIds = new Set<string>();
  const completionEntries: {
    task: Pick<Task, 'deadlineDate' | 'deadlineTime' | 'completedAt'> | undefined;
    date: string;
    timestamp: string;
  }[] = [];
  for (const event of historyEvents) {
    if (event.entityType !== 'task' || event.type !== 'task_completed') continue;
    completionHistoryIds.add(event.entityId);
    const date = dateFromTimestamp(event.timestamp);
    if (!date || !dateInRange(date, range)) continue;
    const existing = taskMap.get(event.entityId);
    const historicalDeadline = event.taskSnapshot
      ? {
        deadlineDate: event.taskSnapshot.deadlineDate,
        deadlineTime: event.taskSnapshot.deadlineTime,
        completedAt: event.taskSnapshot.completedAt,
      }
      : existing;
    completionEntries.push({ task: historicalDeadline, date, timestamp: event.timestamp });
  }
  for (const task of tasks) {
    if (completionHistoryIds.has(task.id) || !task.completedAt) continue;
    const date = dateFromTimestamp(task.completedAt);
    if (date && dateInRange(date, range)) {
      completionEntries.push({ task, date, timestamp: task.completedAt });
    }
  }
  const completed = completionEntries.length;
  const asOfTasks = projectHistoricalTasks(range.endDate, tasks, historyEvents);
  const cohortTasks = asOfTasks.filter((task) => dateInRange(dateFromTimestamp(task.createdAt), range));
  const completedCohort = cohortTasks.filter((task) => task.status === 'Completed').length;
  const completionPercentage = cohortTasks.length === 0
    ? 0
    : Math.round((completedCohort / cohortTasks.length) * 100);
  const elapsedDays = daysBetweenInclusive(range);

  const previousRange: AnalyticsRange = {
    startDate: addDaysToDateString(range.startDate, -elapsedDays),
    endDate: addDaysToDateString(range.startDate, -1),
  };
  const previousCreated = [...creationDates.values()].flat().filter((date) => dateInRange(date, previousRange)).length;
  const previousCompleted = [...completionDates.values()].flat().filter((date) => dateInRange(date, previousRange)).length;
  const previousTasks = projectHistoricalTasks(previousRange.endDate, tasks, historyEvents);
  const previousCohort = previousTasks.filter((task) => dateInRange(dateFromTimestamp(task.createdAt), previousRange));
  const previousCompletionPercentage = previousCohort.length === 0
    ? 0
    : Math.round((previousCohort.filter((task) => task.status === 'Completed').length / previousCohort.length) * 100);

  const matchingTaskIds = new Set(
    [...creationDates.entries()]
      .filter(([, dates]) => dates.some((date) => dateInRange(date, range)))
      .map(([taskId]) => taskId)
  );
  const matchingTasks = asOfTasks.filter((task) => matchingTaskIds.has(task.id));
  const historicalSnapshotById = new Map(
    getHistoricalTasksAtDate(range.endDate, tasks, historyEvents).map((snapshot) => [snapshot.id, snapshot])
  );
  const activeTasks = matchingTasks.filter((task) => task.status !== 'Completed');
  const overdue = activeTasks.filter((task) =>
    isTaskOverdue(task, range.endDate >= getTodayDateString(now) ? now : endOfDate(range.endDate))
  ).length;
  const completedBeforeDeadline = completionEntries.filter(
    ({ task, date, timestamp }) => task && deadlineMet(task, date, timestamp)
  ).length;
  const completedAfterDeadline = completionEntries.filter(
    ({ task, date, timestamp }) => task?.deadlineDate && !deadlineMet(task, date, timestamp)
  ).length;
  const categoryMap = new Map(categories.map((category) => [category.id, category.name]));
  const projectMap = new Map(projects.map((project) => [project.id, project.name]));
  const distributionEntries = matchingTasks.map((task) => ({
    task,
    id: task.id,
    label: historicalSnapshotById.get(task.id)?.categoryName ??
      (task.categoryId ? categoryMap.get(task.categoryId) ?? 'Deleted category' : 'Uncategorized'),
  }));
  const projectEntries = matchingTasks.map((task) => ({
    task,
    id: task.id,
    label: historicalSnapshotById.get(task.id)?.projectName ??
      (task.projectId ? projectMap.get(task.projectId) ?? 'Deleted project' : 'Unassigned'),
  }));
  const buckets = createBuckets(
    tasks,
    range,
    creationDates,
    completionDates,
    historyEvents,
    settings?.unestimatedFallbackMinutes ?? 30,
    now
  );
  const capacityMinutes = settings?.dailyCapacityMinutes ?? 240;
  const lightMaxRatio = settings?.lightMaxRatio ?? 0.5;
  const moderateMaxRatio = settings?.moderateMaxRatio ?? 0.85;
  const heavyMaxRatio = settings?.heavyMaxRatio ?? 1.05;
  const workloadBins = [
    { label: `Light (≤${Math.round(lightMaxRatio * 100)}%)`, count: 0 },
    { label: `Moderate (${Math.round(lightMaxRatio * 100)}–${Math.round(moderateMaxRatio * 100)}%)`, count: 0 },
    { label: `Heavy (${Math.round(moderateMaxRatio * 100)}–${Math.round(heavyMaxRatio * 100)}%)`, count: 0 },
    { label: `Overloaded (>${Math.round(heavyMaxRatio * 100)}%)`, count: 0 },
  ];
  for (let date = range.startDate; date <= range.endDate; date = addDaysToDateString(date, 1)) {
    const minutes = tasks
      .filter(
        (task) => task.status !== 'Completed' && task.plannedDate === date
      )
      .reduce(
        (sum, task) => sum + (task.estimatedDurationMinutes ?? settings?.unestimatedFallbackMinutes ?? 30),
        0
      );
    const ratio = minutes / capacityMinutes;
    if (ratio <= lightMaxRatio) workloadBins[0].count += 1;
    else if (ratio <= moderateMaxRatio) workloadBins[1].count += 1;
    else if (ratio <= heavyMaxRatio) workloadBins[2].count += 1;
    else workloadBins[3].count += 1;
  }

  return {
    created,
    completed,
    pending: matchingTasks.filter((task) => task.status === 'Not Started' || task.status === 'On Hold').length,
    inProgress: matchingTasks.filter((task) => task.status === 'In Progress').length,
    overdue,
    completedBeforeDeadline,
    completedAfterDeadline,
    completionPercentage,
    averageCompletionRate: buckets.length === 0
      ? 0
      : Math.round(buckets.reduce((sum, bucket) => sum + bucket.completionRate, 0) / buckets.length),
    dailyProductivity: Math.round(completed / elapsedDays * 10) / 10,
    weeklyProductivity: Math.round(completed / Math.max(1, elapsedDays / 7) * 10) / 10,
    monthlyProductivity: Math.round(completed / Math.max(1, elapsedDays / 30.4375) * 10) / 10,
    previousCreated,
    previousCompleted,
    previousCompletionPercentage,
    completionChange: completionPercentage - previousCompletionPercentage,
    priorityDistribution: makeDistribution(
      matchingTasks.map((task) => ({ id: task.id, task, label: task.priority })),
      PRIORITIES
    ),
    statusDistribution: makeDistribution(
      matchingTasks.map((task) => ({ id: task.id, task, label: task.status })),
      STATUSES
    ),
    categoryDistribution: makeDistribution(
      distributionEntries,
      [...new Set(distributionEntries.map((entry) => entry.label))]
    ),
    projectDistribution: makeDistribution(
      projectEntries,
      [...new Set(projectEntries.map((entry) => entry.label))]
    ),
    workloadDistribution: workloadBins.map(({ label, count }) => ({ label, count })),
    buckets,
  };
}

function periodBounds(endDate: string, kind: 'week' | 'month'): AnalyticsRange {
  if (kind === 'week') {
    const day = dateAtStart(endDate).getDay();
    const mondayOffset = (day + 6) % 7;
    const startDate = addDaysToDateString(endDate, -mondayOffset);
    return { startDate, endDate: addDaysToDateString(startDate, 6) };
  }
  const date = dateAtStart(endDate);
  return {
    startDate: dateString(new Date(date.getFullYear(), date.getMonth(), 1)),
    endDate: dateString(new Date(date.getFullYear(), date.getMonth() + 1, 0)),
  };
}

function distributionForTasks(
  tasks: Task[],
  categories: Category[],
  projects: Project[],
  kind: 'category' | 'project'
): DistributionItem[] {
  const lookup = new Map(
    (kind === 'category' ? categories : projects).map((item) => [item.id, item.name])
  );
  const groups = new Map<string, Task[]>();
  for (const task of tasks) {
    const relationId = kind === 'category' ? task.categoryId : task.projectId;
    const label = relationId ? lookup.get(relationId) ?? `Deleted ${kind}` : kind === 'category' ? 'Uncategorized' : 'Unassigned';
    const group = groups.get(label) ?? [];
    group.push(task);
    groups.set(label, group);
  }
  return Array.from(groups.entries()).map(([label, group]) => {
    const completed = group.filter((task) => task.status === 'Completed').length;
    return {
      id: label,
      label,
      total: group.length,
      completed,
      pending: group.length - completed,
      completionRate: group.length === 0 ? 0 : Math.round((completed / group.length) * 100),
    };
  }).sort((a, b) => b.total - a.total);
}

export function getPeriodReport(
  kind: 'week' | 'month',
  tasks: Task[],
  categories: Category[],
  projects: Project[],
  historyEvents: HistoryEvent[],
  anchorDate: string,
  workloadSettings?: AppSettings['workload']
): PeriodReport {
  const current = periodBounds(anchorDate, kind);
  const length = daysBetweenInclusive(current);
  const previous: AnalyticsRange = {
    startDate: addDaysToDateString(current.startDate, -length),
    endDate: addDaysToDateString(current.startDate, -1),
  };
  const currentTasks = tasks.filter((task) => dateInRange(dateFromTimestamp(task.createdAt), current));
  const previousTasks = tasks.filter((task) => dateInRange(dateFromTimestamp(task.createdAt), previous));
  const summary = getProductivityAnalytics(
    tasks,
    projects,
    categories,
    historyEvents,
    current,
    new Date(),
    workloadSettings
  );
  const prior = getProductivityAnalytics(
    tasks,
    projects,
    categories,
    historyEvents,
    previous,
    new Date(),
    workloadSettings
  );

  return {
    startDate: current.startDate,
    endDate: current.endDate,
    created: summary.created,
    completed: summary.completed,
    pending: currentTasks.filter((task) => task.status !== 'Completed').length,
    overdue: currentTasks.filter((task) => isTaskOverdue(task)).length,
    completionRate: summary.completionPercentage,
    categories: distributionForTasks(currentTasks, categories, projects, 'category'),
    projects: distributionForTasks(currentTasks, categories, projects, 'project'),
    workloadMinutes: currentTasks
      .filter((task) => task.plannedDate && dateInRange(task.plannedDate, current) && task.status !== 'Completed')
      .reduce(
        (sum, task) => sum + (task.estimatedDurationMinutes ?? workloadSettings?.unestimatedFallbackMinutes ?? 30),
        0
      ),
    previousCreated: prior.created,
    previousCompleted: prior.completed,
    previousOverdue: previousTasks.filter((task) => isTaskOverdue(task)).length,
    previousCompletionRate: prior.completionPercentage,
  };
}

export function getProjectProgressSeries(
  projectId: string,
  tasks: Task[],
  historyEvents: HistoryEvent[],
  range: AnalyticsRange
): Array<{ date: string; completed: number }> {
  const taskIds = new Set(tasks.filter((task) => task.projectId === projectId).map((task) => task.id));
  const completionEvents = historyEvents.filter(
    (event) =>
      event.type === 'task_completed' &&
      (event.taskSnapshot
        ? event.taskSnapshot.projectId === projectId
        : taskIds.has(event.entityId)) &&
      dateInRange(dateFromTimestamp(event.timestamp), range)
  );
  const byDate = new Map<string, number>();
  for (const event of completionEvents) {
    const date = dateFromTimestamp(event.timestamp);
    if (date) byDate.set(date, (byDate.get(date) ?? 0) + 1);
  }
  return Array.from(byDate.entries())
    .map(([date, completed]) => ({ date, completed }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function getTopProductivityInsight(summary: AnalyticsSummary): string | null {
  const activeCategory = [...summary.categoryDistribution]
    .filter((item) => item.total > 0)
    .sort((a, b) => b.total - a.total)[0];
  if (summary.completed > 0) {
    return `${summary.completed} task${summary.completed === 1 ? '' : 's'} completed in this range.`;
  }
  if (summary.created > 0) return `${summary.created} task${summary.created === 1 ? '' : 's'} created in this range.`;
  if (activeCategory) return `${activeCategory.label} has the most tasks in this range.`;
  return null;
}
