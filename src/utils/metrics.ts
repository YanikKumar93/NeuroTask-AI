import type {
  DashboardStats,
  DeadlineClassification,
  Priority,
  Project,
  ProjectWithMetrics,
  SortDirection,
  Task,
  TaskFilters,
  TaskSortField,
  TaskStatus,
} from '../types/domain';
import { getTodayDateString, isTaskDueToday, isTaskOverdue } from './date';

export const PRIORITY_WEIGHT: Record<Priority, number> = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1,
};

export const STATUS_WEIGHT: Record<TaskStatus, number> = {
  'In Progress': 1,
  'Not Started': 2,
  'On Hold': 3,
  Completed: 4,
};

export function computeDashboardStats(tasks: Task[], now: Date = new Date()): DashboardStats {
  const totalTasks = tasks.length;
  let completedTasks = 0;
  let inProgressTasks = 0;
  let pendingTasks = 0;
  let overdueTasks = 0;
  let todaysTasks = 0;
  let todaysFocusCount = 0;

  for (const task of tasks) {
    if (task.status === 'Completed') {
      completedTasks += 1;
    } else if (task.status === 'In Progress') {
      inProgressTasks += 1;
    } else {
      // Not Started or On Hold
      pendingTasks += 1;
    }

    if (isTaskOverdue(task, now)) {
      overdueTasks += 1;
    }

    if (isTaskDueToday(task, now)) {
      todaysTasks += 1;
    }

    if (task.isTodaysFocus && task.status !== 'Completed') {
      todaysFocusCount += 1;
    }
  }

  const completionPercentage =
    totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  return {
    totalTasks,
    completedTasks,
    pendingTasks,
    inProgressTasks,
    overdueTasks,
    todaysTasks,
    todaysFocusCount,
    completionPercentage,
  };
}

export function computeProjectMetrics(
  project: Project,
  allTasks: Task[],
  now: Date = new Date()
): ProjectWithMetrics {
  const associated = allTasks.filter((t) => t.projectId === project.id);
  const totalTasks = associated.length;
  let completedTasks = 0;
  let inProgressTasks = 0;
  let pendingTasks = 0;
  let overdueTasks = 0;

  for (const task of associated) {
    if (task.status === 'Completed') {
      completedTasks += 1;
    } else if (task.status === 'In Progress') {
      inProgressTasks += 1;
    } else {
      pendingTasks += 1;
    }
    if (isTaskOverdue(task, now)) {
      overdueTasks += 1;
    }
  }

  const progressPercentage =
    totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100);

  return {
    ...project,
    totalTasks,
    completedTasks,
    inProgressTasks,
    pendingTasks,
    overdueTasks,
    progressPercentage,
  };
}

export function isImportantTask(
  task: Pick<Task, 'status' | 'deadlineDate' | 'deadlineTime'>,
  classification?: DeadlineClassification,
  now: Date = new Date()
): boolean {
  if (task.status === 'Completed' || !task.deadlineDate) return false;
  if (classification !== undefined) {
    return classification === 'Overdue' ||
      classification === 'Critical' ||
      classification === 'At Risk';
  }
  if (isTaskOverdue(task, now)) return true;
  const deadline = new Date(`${task.deadlineDate}T${task.deadlineTime ?? '23:59'}:00`);
  const hoursUntilDeadline = (deadline.getTime() - now.getTime()) / (60 * 60 * 1000);
  return hoursUntilDeadline >= 0 && hoursUntilDeadline <= 72;
}

export function getUpcomingTasks(tasks: Task[], now: Date = new Date()): Task[] {
  const todayStr = getTodayDateString(now);
  return tasks
    .filter((t) => t.status !== 'Completed' && Boolean(t.deadlineDate))
    .sort((a, b) => {
      const aDate = `${a.deadlineDate ?? '9999-99-99'} ${a.deadlineTime ?? '23:59'}`;
      const bDate = `${b.deadlineDate ?? '9999-99-99'} ${b.deadlineTime ?? '23:59'}`;
      if (aDate !== bDate) return aDate.localeCompare(bDate);
      return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
    })
    .filter((t) => (t.deadlineDate ?? '') >= todayStr || isTaskOverdue(t, now));
}

export function filterAndSortTasks(
  tasks: Task[],
  filters: TaskFilters,
  sortField: TaskSortField,
  sortDirection: SortDirection,
  now: Date = new Date(),
  priorityOrder?: Priority[]
): Task[] {
  const query = filters.search.trim().toLowerCase();

  const filtered = tasks.filter((task) => {
    if (filters.hideCompleted && task.status === 'Completed') {
      return false;
    }
    if (filters.onlyTodaysFocus && !task.isTodaysFocus) {
      return false;
    }
    if (filters.onlyOverdue && !isTaskOverdue(task, now)) {
      return false;
    }
    if (filters.priority !== 'All' && task.priority !== filters.priority) {
      return false;
    }
    if (filters.status !== 'All' && task.status !== filters.status) {
      return false;
    }
    if (filters.categoryId === 'Uncategorized') {
      if (task.categoryId !== null) return false;
    } else if (filters.categoryId !== 'All' && task.categoryId !== filters.categoryId) {
      return false;
    }
    if (filters.projectId === 'Unassigned') {
      if (task.projectId !== null) return false;
    } else if (filters.projectId !== 'All' && task.projectId !== filters.projectId) {
      return false;
    }

    if (query) {
      const haystack = [
        task.title,
        task.description,
        task.notes,
        ...task.tags,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) return false;
    }

    return true;
  });

  const dir = sortDirection === 'asc' ? 1 : -1;

  return [...filtered].sort((a, b) => {
    let cmp = 0;
    switch (sortField) {
      case 'deadline': {
        const aMissing = !a.deadlineDate;
        const bMissing = !b.deadlineDate;
        if (aMissing && bMissing) {
          cmp = 0;
        } else if (aMissing) {
          return 1; // Always keep tasks without deadlines after dated ones
        } else if (bMissing) {
          return -1;
        } else {
          const aKey = `${a.deadlineDate} ${a.deadlineTime ?? '23:59'}`;
          const bKey = `${b.deadlineDate} ${b.deadlineTime ?? '23:59'}`;
          cmp = aKey.localeCompare(bKey);
        }
        break;
      }
      case 'priority':
        cmp = priorityOrder
          ? priorityOrder.indexOf(a.priority) - priorityOrder.indexOf(b.priority)
          : PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
        break;
      case 'createdAt':
        cmp = a.createdAt.localeCompare(b.createdAt);
        break;
      case 'title':
        cmp = a.title.localeCompare(b.title);
        break;
      case 'status':
        cmp = STATUS_WEIGHT[a.status] - STATUS_WEIGHT[b.status];
        break;
      case 'estimatedDuration': {
        const aVal = a.estimatedDurationMinutes ?? Number.MAX_SAFE_INTEGER;
        const bVal = b.estimatedDurationMinutes ?? Number.MAX_SAFE_INTEGER;
        cmp = aVal - bVal;
        break;
      }
    }

    if (cmp !== 0) return cmp * dir;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}
