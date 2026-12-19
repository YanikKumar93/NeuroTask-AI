import type { FocusSessionRecord, PersistedSnapshot, ProductivityGoal } from '../types/domain';

const REQUIRED_ARRAYS = ['tasks', 'categories'] as const;
const OPTIONAL_ARRAYS = ['projects', 'historyEvents', 'notificationLogs', 'dailyPlans', 'goals'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidDateOnly(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function validateIds(value: unknown, label: string): void {
  if (!Array.isArray(value)) throw new Error(`Backup ${label} must be an array.`);
  const ids = new Set<string>();
  for (const [index, item] of value.entries()) {
    if (!isRecord(item) || typeof item.id !== 'string' || item.id.length === 0) {
      throw new Error(`Backup ${label}[${index}] has no valid id.`);
    }
    if (ids.has(item.id)) throw new Error(`Backup ${label} contains duplicate id "${item.id}".`);
    ids.add(item.id);
  }
}

function validateSettings(settings: Record<string, unknown>): void {
  if (settings.theme !== undefined && !['light', 'dark', 'system'].includes(String(settings.theme))) {
    throw new Error('Backup theme preference is invalid.');
  }
  for (const key of ['notifications', 'radarRules', 'workload', 'dashboard', 'tasks', 'planner', 'focus']) {
    if (settings[key] !== undefined && !isRecord(settings[key])) {
      throw new Error(`Backup ${key} settings are invalid.`);
    }
  }
}

function validateTaskRecords(tasks: unknown[]): void {
  const priorities = ['Low', 'Medium', 'High', 'Critical'];
  const statuses = ['Not Started', 'In Progress', 'Completed', 'On Hold'];
  for (const [index, raw] of tasks.entries()) {
    if (!isRecord(raw) ||
      typeof raw.title !== 'string' ||
      !priorities.includes(String(raw.priority)) ||
      !statuses.includes(String(raw.status)) ||
      typeof raw.createdAt !== 'string' ||
      !Number.isFinite(Date.parse(raw.createdAt)) ||
      (raw.categoryId !== null && typeof raw.categoryId !== 'string') ||
      (raw.projectId !== null && typeof raw.projectId !== 'string') ||
      typeof raw.description !== 'string' ||
      typeof raw.notes !== 'string' ||
      !Array.isArray(raw.tags) ||
      raw.tags.some((tag) => typeof tag !== 'string') ||
      (raw.dependsOnTaskIds !== undefined &&
        (!Array.isArray(raw.dependsOnTaskIds) || raw.dependsOnTaskIds.some((id) => typeof id !== 'string'))) ||
      (raw.goalId !== undefined && raw.goalId !== null && typeof raw.goalId !== 'string')) {
      throw new Error(`Backup tasks[${index}] is invalid.`);
    }
  }
}

function validateGoals(goals: unknown[]): asserts goals is ProductivityGoal[] {
  validateIds(goals, 'goals');
  for (const [index, raw] of goals.entries()) {
    if (!isRecord(raw) ||
      typeof raw.title !== 'string' ||
      raw.title.trim().length === 0 ||
      typeof raw.description !== 'string' ||
      !Array.isArray(raw.milestones) ||
      (raw.targetDate !== null && !isValidDateOnly(raw.targetDate)) ||
      raw.milestones.some((milestone) =>
        !isRecord(milestone) ||
        typeof milestone.id !== 'string' ||
        typeof milestone.title !== 'string' ||
        milestone.title.trim().length === 0 ||
        (milestone.dueDate !== null && !isValidDateOnly(milestone.dueDate)) ||
        (milestone.completedAt !== null &&
          (typeof milestone.completedAt !== 'string' || !Number.isFinite(Date.parse(milestone.completedAt))))
      )) {
      throw new Error(`Backup goals[${index}] is invalid.`);
    }
    validateIds(raw.milestones, `goals[${index}].milestones`);
  }
}

function validateNamedRecords(records: unknown[], label: string): void {
  for (const [index, raw] of records.entries()) {
    if (!isRecord(raw) || typeof raw.name !== 'string' || raw.name.trim().length === 0) {
      throw new Error(`Backup ${label}[${index}] is invalid.`);
    }
  }
}

function isFocusSession(value: unknown): value is FocusSessionRecord {
  if (!isRecord(value)) return false;
  const startedAt = typeof value.startedAt === 'string' ? Date.parse(value.startedAt) : NaN;
  const completedAt = typeof value.completedAt === 'string' ? Date.parse(value.completedAt) : NaN;
  return typeof value.id === 'string' &&
    value.id.length > 0 &&
    Number.isFinite(startedAt) &&
    Number.isFinite(completedAt) &&
    completedAt >= startedAt &&
    typeof value.durationMinutes === 'number' &&
    Number.isInteger(value.durationMinutes) &&
    value.durationMinutes >= 1 &&
    value.durationMinutes <= 1440 &&
    (value.taskId === null || typeof value.taskId === 'string') &&
    (value.taskTitle === null || typeof value.taskTitle === 'string') &&
    (value.projectId === null || typeof value.projectId === 'string');
}

export function validateBackup(input: unknown): asserts input is PersistedSnapshot {
  if (!isRecord(input)) throw new Error('Backup must be a JSON object.');
  if (typeof input.version !== 'number' || !Number.isInteger(input.version) || input.version < 1 || input.version > 6) {
    throw new Error('Backup version is missing or unsupported.');
  }
  const arrays = new Map<string, unknown[]>();
  for (const key of REQUIRED_ARRAYS) {
    const value = input[key];
    if (!Array.isArray(value)) throw new Error(`Backup is missing the ${key} array.`);
    arrays.set(key, value);
  }
  for (const key of OPTIONAL_ARRAYS) {
    const value = input[key];
    if (value !== undefined && !Array.isArray(value)) {
      throw new Error(`Backup ${key} must be an array.`);
    }
    if (Array.isArray(value)) arrays.set(key, value);
  }
  if (!isRecord(input.settings)) throw new Error('Backup is missing application settings.');
  validateSettings(input.settings);
  const tasks = arrays.get('tasks')!;
  validateIds(tasks, 'tasks');
  if (arrays.has('projects'))   if (arrays.has('projects')) {
    validateIds(arrays.get('projects')!, 'projects');
    validateNamedRecords(arrays.get('projects')!, 'projects');
  }
  validateIds(arrays.get('categories')!, 'categories');
  if (arrays.has('goals')) validateGoals(arrays.get('goals')!);
  validateNamedRecords(arrays.get('categories')!, 'categories');
  if (arrays.has('historyEvents')) validateIds(arrays.get('historyEvents')!, 'historyEvents');
  if (arrays.has('notificationLogs')) validateIds(arrays.get('notificationLogs')!, 'notificationLogs');
  validateTaskRecords(tasks);
  const knownCategories = new Set(arrays.get('categories')!.map((item) => (item as Record<string, unknown>).id));
  const knownProjects = new Set((arrays.get('projects') ?? []).map((item) => (item as Record<string, unknown>).id));
  const knownGoals = new Set((arrays.get('goals') ?? []).map((item) => (item as Record<string, unknown>).id));
  const taskIds = new Set(tasks.map((item) => (item as Record<string, unknown>).id));
  const dependenciesByTaskId = new Map<string, string[]>();
  for (const [index, raw] of tasks.entries()) {
    const task = raw as Record<string, unknown>;
    const dependencies = Array.isArray(task.dependsOnTaskIds) ? task.dependsOnTaskIds as string[] : [];
    if (new Set(dependencies).size !== dependencies.length ||
      dependencies.some((id) => id === task.id || !taskIds.has(id))) {
      throw new Error(`Backup tasks[${index}] has invalid dependencies.`);
    }
    if (typeof task.goalId === 'string' && !knownGoals.has(task.goalId)) {
      throw new Error(`Backup tasks[${index}] refers to a missing goal.`);
    }
    dependenciesByTaskId.set(task.id as string, dependencies);
  }
  const checked = new Set<string>();
  const visiting = new Set<string>();
  const visitDependencies = (taskId: string): void => {
    if (visiting.has(taskId)) throw new Error('Backup task dependencies contain a cycle.');
    if (checked.has(taskId)) return;
    visiting.add(taskId);
    for (const dependencyId of dependenciesByTaskId.get(taskId) ?? []) {
      visitDependencies(dependencyId);
    }
    visiting.delete(taskId);
    checked.add(taskId);
  };
  for (const taskId of dependenciesByTaskId.keys()) {
    visitDependencies(taskId);
  }
  for (const [index, raw] of tasks.entries()) {
    const task = raw as Record<string, unknown>;
    if (typeof task.categoryId === 'string' && !knownCategories.has(task.categoryId)) {
      throw new Error(`Backup tasks[${index}] refers to a missing category.`);
    }
    if (arrays.has('projects') && typeof task.projectId === 'string' && !knownProjects.has(task.projectId)) {
      throw new Error(`Backup tasks[${index}] refers to a missing project.`);
    }
  }
  const plans = arrays.get('dailyPlans');
  if (plans) {
    const dates = new Set<string>();
    for (const [index, plan] of plans.entries()) {
      if (!isRecord(plan) || typeof plan.date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(plan.date) ||
        !Array.isArray(plan.taskIds) || !Array.isArray(plan.goals)) {
        throw new Error(`Backup dailyPlans[${index}] is invalid.`);
      }
      if (dates.has(plan.date)) throw new Error(`Backup daily plans contain duplicate date "${plan.date}".`);
      dates.add(plan.date);
    }
  }
  if (input.dailyProductivityRecords !== undefined) {
    if (!Array.isArray(input.dailyProductivityRecords) ||
      input.dailyProductivityRecords.some((record) =>
        !isRecord(record) || typeof record.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(record.date)
      ) ||
      new Set(input.dailyProductivityRecords.map((record) => (record as Record<string, unknown>).date)).size !== input.dailyProductivityRecords.length) {
      throw new Error('Backup daily productivity records are invalid.');
    }
  }
  if (input.focusSessions !== undefined) {
    if (!Array.isArray(input.focusSessions) || !input.focusSessions.every(isFocusSession)) {
      throw new Error('Backup focus sessions are invalid.');
    }
    validateIds(input.focusSessions, 'focusSessions');
  }
}
