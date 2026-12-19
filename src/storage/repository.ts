import type {
  AppSettings,
  Category,
  CategoryCreateInput,
  CategoryUpdateInput,
  DailyGoalItem,
  DailyPlan,
  DailyProductivityRecord,
  FocusSessionRecord,
  GoalCreateInput,
  GoalUpdateInput,
  ProductivityGoal,
  HistoryEvent,
  HistoryEventType,
  HistoricalTaskSnapshot,
  NotificationLogEntry,
  PersistedSnapshot,
  Project,
  ProjectCreateInput,
  ProjectUpdateInput,
  RescheduleTaskPayload,
  Task,
  TaskCreateInput,
  TaskUpdateInput,
} from '../types/domain';
import { normalizeTaskReminders, summarizeLegacyReminder } from '../utils/reminders';
import { IndexedDBAdapter, mergeAppSettings } from './indexedDbAdapter';
import { LocalStorageAdapter } from './localStorageAdapter';
import { cloudAuthEnabled } from '../auth/supabaseClient';
import { SupabaseApiAdapter } from './supabaseApiAdapter';
import { createSeedData, DEFAULT_SETTINGS } from './seedData';
import type { StorageAdapter, StorageMeta } from './types';
import { buildDailyProductivityRecord } from '../utils/history';
import { validateBackup } from '../utils/backup';

function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function isValidDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function normalizeTask(raw: Task): Task {
  const reminders = normalizeTaskReminders(raw);
  return {
    ...raw,
    plannedDate: raw.plannedDate ?? null,
    dependsOnTaskIds: Array.from(new Set(raw.dependsOnTaskIds ?? [])),
    goalId: raw.goalId ?? null,
    reminders,
    reminder: summarizeLegacyReminder(reminders),
  };
}

export class ProductivityRepository {
  private adapter: StorageAdapter;
  private tasks: Task[] = [];
  private projects: Project[] = [];
  private categories: Category[] = [];
  private historyEvents: HistoryEvent[] = [];
  private notificationLogs: NotificationLogEntry[] = [];
  private dailyPlans: DailyPlan[] = [];
  private dailyProductivityRecords: DailyProductivityRecord[] = [];
  private focusSessions: FocusSessionRecord[] = [];
  private goals: ProductivityGoal[] = [];
  private settings: AppSettings = { ...DEFAULT_SETTINGS };
  private initialized = false;

  constructor(adapter?: StorageAdapter) {
    this.adapter = adapter ?? (cloudAuthEnabled ? new SupabaseApiAdapter() : new IndexedDBAdapter());
  }

  getStorageKind(): 'indexeddb' | 'localstorage' | 'supabase' {
    return this.adapter.kind;
  }

  async initialize(): Promise<PersistedSnapshot> {
    if (this.initialized) {
      return this.getSnapshot();
    }

    let state;
    if (this.adapter instanceof IndexedDBAdapter && typeof indexedDB === 'undefined') {
      this.adapter = new LocalStorageAdapter();
      await this.adapter.init();
      state = await this.adapter.loadAll(DEFAULT_SETTINGS);
    } else {
      await this.adapter.init();
      state = await this.adapter.loadAll(DEFAULT_SETTINGS);
    }

    if (!state.meta?.seeded) {
      const seeded = createSeedData();
      this.categories = seeded.categories;
      this.projects = seeded.projects;
      this.tasks = seeded.tasks;
      this.historyEvents = seeded.historyEvents;
      this.notificationLogs = seeded.notificationLogs;
      this.dailyPlans = seeded.dailyPlans;
      this.dailyProductivityRecords = [];
      this.focusSessions = [];
      this.goals = [];
      this.settings = mergeAppSettings(DEFAULT_SETTINGS);

      const meta: StorageMeta = {
        id: 'app_meta',
        seeded: true,
        schemaVersion: 6,
        lastUpdatedAt: new Date().toISOString(),
      };
      await this.adapter.replaceSnapshot(this.getSnapshot(), meta);
    } else {
      this.tasks = state.tasks.map(normalizeTask);
      this.projects = state.projects;
      this.categories = state.categories;
      this.historyEvents = state.historyEvents;
      this.notificationLogs = state.notificationLogs ?? [];
      this.dailyPlans = state.dailyPlans ?? [];
      this.dailyProductivityRecords = state.dailyProductivityRecords ?? [];
      this.focusSessions = state.focusSessions ?? [];
      this.goals = state.goals ?? [];
      this.settings = mergeAppSettings(DEFAULT_SETTINGS, state.settings);
      if (state.meta && state.meta.schemaVersion < 6) {
        await this.adapter.saveMeta({
          ...state.meta,
          schemaVersion: 6,
          lastUpdatedAt: new Date().toISOString(),
        });
      }
    }

    this.initialized = true;
    return this.getSnapshot();
  }

  getSnapshot(): PersistedSnapshot {
    return {
      version: 6,
      tasks: [...this.tasks],
      projects: [...this.projects],
      categories: [...this.categories],
      historyEvents: [...this.historyEvents],
      notificationLogs: [...this.notificationLogs],
      dailyPlans: [...this.dailyPlans],
      dailyProductivityRecords: [...this.dailyProductivityRecords],
      focusSessions: [...this.focusSessions],
      goals: [...this.goals],
      settings: mergeAppSettings(DEFAULT_SETTINGS, this.settings),
    };
  }

  private async logEvent(
    type: HistoryEventType,
    entityType: 'task' | 'project' | 'category' | 'daily_plan' | 'goal',
    entityId: string,
    entityTitle: string,
    metadata?: Record<string, string | number | boolean | null>,
    details: Pick<HistoryEvent, 'previousValue' | 'newValue' | 'taskSnapshot'> = {}
  ): Promise<void> {
    const event: HistoryEvent = {
      id: createId('hist'),
      timestamp: new Date().toISOString(),
      type,
      entityType,
      entityId,
      entityTitle,
      metadata,
      ...details,
    };
    await this.adapter.appendHistoryEvent(event);
    this.historyEvents = [event, ...this.historyEvents];
  }

  private snapshotTask(task: Task): HistoricalTaskSnapshot {
    return {
      id: task.id,
      title: task.title,
      description: task.description,
      priority: task.priority,
      status: task.status,
      categoryId: task.categoryId,
      categoryName: this.categories.find((category) => category.id === task.categoryId)?.name ?? null,
      projectId: task.projectId,
      projectName: this.projects.find((project) => project.id === task.projectId)?.name ?? null,
      plannedDate: task.plannedDate,
      deadlineDate: task.deadlineDate,
      deadlineTime: task.deadlineTime,
      estimatedDurationMinutes: task.estimatedDurationMinutes,
      actualDurationMinutes: task.actualDurationMinutes,
      isTodaysFocus: task.isTodaysFocus,
      completedAt: task.completedAt,
      createdAt: task.createdAt,
      dependsOnTaskIds: [...(task.dependsOnTaskIds ?? [])],
      goalId: task.goalId ?? null,
    };
  }

  private validateTaskDependencies(taskId: string, dependencyIds: string[]): string[] {
    const normalized = Array.from(new Set(dependencyIds));
    if (normalized.includes(taskId)) throw new Error('A task cannot depend on itself.');
    const taskMap = new Map(this.tasks.map((task) => [task.id, task]));
    for (const dependencyId of normalized) {
      if (!taskMap.has(dependencyId)) throw new Error('A dependency must reference an existing task.');
    }

    const visited = new Set<string>();
    const reachesTask = (currentId: string): boolean => {
      if (currentId === taskId) return true;
      if (visited.has(currentId)) return false;
      visited.add(currentId);
      return (taskMap.get(currentId)?.dependsOnTaskIds ?? []).some(reachesTask);
    };
    if (normalized.some(reachesTask)) throw new Error('This dependency would create a task cycle.');
    return normalized;
  }

  private validateGoalId(goalId: string | null | undefined): void {
    if (goalId && !this.goals.some((goal) => goal.id === goalId)) {
      throw new Error('Choose an existing goal for this task.');
    }
  }

  // ---- TASKS ----

  async createTask(input: TaskCreateInput): Promise<Task> {
    const now = new Date().toISOString();
    const isDone = input.status === 'Completed';
    const reminders = normalizeTaskReminders(input);
    const id = createId('task');
    const dependencies = this.validateTaskDependencies(id, input.dependsOnTaskIds ?? []);
    this.validateGoalId(input.goalId);
    const task: Task = {
      ...input,
      id,
      plannedDate: input.plannedDate ?? null,
      dependsOnTaskIds: dependencies,
      goalId: input.goalId ?? null,
      createdAt: now,
      updatedAt: now,
      completedAt: isDone ? (input.completedAt ?? now) : null,
      reminders,
      reminder: summarizeLegacyReminder(reminders),
    };
    this.tasks = [task, ...this.tasks];
    await this.adapter.saveTasks(this.tasks);

    if (task.plannedDate) {
      await this.syncTaskIntoPlanRecord(task.plannedDate, task.id, true);
    }

    await this.logEvent('task_created', 'task', task.id, task.title, {
      priority: task.priority,
      status: task.status,
      plannedDate: task.plannedDate,
    }, { taskSnapshot: this.snapshotTask(task) });
    if (task.status === 'Completed') {
      await this.logEvent('task_completed', 'task', task.id, task.title, undefined, {
        newValue: 'Completed',
        taskSnapshot: this.snapshotTask(task),
      });
    }
    return task;
  }

  async updateTask(id: string, patch: TaskUpdateInput): Promise<Task> {
    const existing = this.tasks.find((t) => t.id === id);
    if (!existing) {
      throw new Error(`Task not found: ${id}`);
    }
    if (patch.dependsOnTaskIds !== undefined) {
      patch = {
        ...patch,
        dependsOnTaskIds: this.validateTaskDependencies(id, patch.dependsOnTaskIds),
      };
    }
    if (patch.goalId !== undefined) this.validateGoalId(patch.goalId);

    const now = new Date().toISOString();
    const nextStatus = patch.status ?? existing.status;
    let completedAt = existing.completedAt;

    if (patch.status !== undefined) {
      if (nextStatus === 'Completed' && existing.status !== 'Completed') {
        completedAt = patch.completedAt ?? now;
      } else if (nextStatus !== 'Completed' && existing.status === 'Completed') {
        completedAt = null;
      }
    }

    const nextReminders =
      patch.reminders !== undefined
        ? patch.reminders
        : patch.reminder !== undefined
          ? normalizeTaskReminders({ reminder: patch.reminder })
          : existing.reminders;

    const updated: Task = {
      ...existing,
      ...patch,
      plannedDate: patch.plannedDate !== undefined ? patch.plannedDate : existing.plannedDate,
      reminders: nextReminders,
      reminder: summarizeLegacyReminder(nextReminders),
      updatedAt: now,
      completedAt,
    };

    this.tasks = this.tasks.map((t) => (t.id === id ? updated : t));
    await this.adapter.saveTasks(this.tasks);

    if (existing.plannedDate !== updated.plannedDate) {
      if (existing.plannedDate) {
        await this.syncTaskIntoPlanRecord(existing.plannedDate, id, false);
      }
      if (updated.plannedDate) {
        await this.syncTaskIntoPlanRecord(updated.plannedDate, id, true);
      }
    }

    const snapshot = this.snapshotTask(updated);
    const fieldChanges: Array<{
      key: keyof Task;
      type: HistoryEventType;
      previous: string | number | boolean | null;
      next: string | number | boolean | null;
    }> = [
      { key: 'title', type: 'task_updated', previous: existing.title, next: updated.title },
      { key: 'status', type: 'task_status_changed', previous: existing.status, next: updated.status },
      { key: 'priority', type: 'task_priority_changed', previous: existing.priority, next: updated.priority },
      { key: 'deadlineDate', type: 'task_deadline_changed', previous: existing.deadlineDate, next: updated.deadlineDate },
      { key: 'plannedDate', type: 'task_rescheduled', previous: existing.plannedDate, next: updated.plannedDate },
      { key: 'description', type: 'task_description_updated', previous: existing.description, next: updated.description },
      { key: 'projectId', type: 'task_project_changed', previous: existing.projectId, next: updated.projectId },
      { key: 'categoryId', type: 'task_category_changed', previous: existing.categoryId, next: updated.categoryId },
      {
        key: 'dependsOnTaskIds',
        type: 'task_dependency_changed',
        previous: JSON.stringify(existing.dependsOnTaskIds ?? []),
        next: JSON.stringify(updated.dependsOnTaskIds ?? []),
      },
      { key: 'goalId', type: 'task_updated', previous: existing.goalId ?? null, next: updated.goalId ?? null },
    ];
    let loggedChanges = 0;
    for (const change of fieldChanges) {
      if (change.previous === change.next) continue;
      loggedChanges++;
      const metadata: Record<string, string | number | boolean | null> | undefined =
        change.key === 'plannedDate'
        ? {
          fromPlannedDate: existing.plannedDate,
          toPlannedDate: updated.plannedDate,
          fromDeadlineDate: existing.deadlineDate,
          toDeadlineDate: updated.deadlineDate,
          deadlineUpdated: existing.deadlineDate !== updated.deadlineDate ||
            existing.deadlineTime !== updated.deadlineTime,
        }
        : change.key === 'deadlineDate'
          ? {
            fromDeadlineDate: existing.deadlineDate,
            toDeadlineDate: updated.deadlineDate,
            fromDeadlineTime: existing.deadlineTime,
            toDeadlineTime: updated.deadlineTime,
          }
          : undefined;
      await this.logEvent(change.type, 'task', updated.id, updated.title, metadata, {
        previousValue: change.previous,
        newValue: change.next,
        taskSnapshot: snapshot,
      });
      if (change.key === 'status' && change.next === 'In Progress') {
        await this.logEvent('task_started', 'task', updated.id, updated.title, undefined, {
          previousValue: change.previous,
          newValue: change.next,
          taskSnapshot: snapshot,
        });
      }
      if (
        existing.deadlineDate === updated.deadlineDate &&
        existing.deadlineTime !== updated.deadlineTime
      ) {
        await this.logEvent('task_deadline_changed', 'task', updated.id, updated.title, {
          previousTime: existing.deadlineTime,
          newTime: updated.deadlineTime,
        }, {
          previousValue: existing.deadlineTime,
          newValue: updated.deadlineTime,
          taskSnapshot: snapshot,
        });
        loggedChanges++;
      }
      if (change.key === 'status' && change.next === 'Completed') {
        await this.logEvent('task_completed', 'task', updated.id, updated.title, undefined, {
          previousValue: change.previous,
          newValue: change.next,
          taskSnapshot: snapshot,
        });
      } else if (change.key === 'status' && change.previous === 'Completed') {
        await this.logEvent('task_reopened', 'task', updated.id, updated.title, undefined, {
          previousValue: change.previous,
          newValue: change.next,
          taskSnapshot: snapshot,
        });
      }
    }
    if (existing.isTodaysFocus !== updated.isTodaysFocus) {
      await this.logEvent(updated.isTodaysFocus ? 'focus_added' : 'focus_removed',
        'task', updated.id, updated.title, undefined, {
          previousValue: existing.isTodaysFocus,
          newValue: updated.isTodaysFocus,
          taskSnapshot: snapshot,
        });
      loggedChanges++;
    }
    if (loggedChanges === 0 || Object.keys(patch).some((key) =>
      !['title', 'status', 'priority', 'deadlineDate', 'plannedDate', 'description', 'projectId', 'categoryId', 'isTodaysFocus', 'completedAt', 'dependsOnTaskIds', 'goalId'].includes(key)
    )) {
      await this.logEvent('task_updated', 'task', updated.id, updated.title, undefined, {
        taskSnapshot: snapshot,
      });
    }

    return updated;
  }

  async deleteTask(id: string): Promise<void> {
    const existing = this.tasks.find((t) => t.id === id);
    if (!existing) return;
    const snapshot = this.snapshotTask(existing);
    const dependencyChanges: Task[] = [];
    this.tasks = this.tasks
      .filter((task) => task.id !== id)
      .map((task) => {
        const dependencies = (task.dependsOnTaskIds ?? []).filter((taskId) => taskId !== id);
        if (dependencies.length === (task.dependsOnTaskIds ?? []).length) return task;
        const updated = { ...task, dependsOnTaskIds: dependencies, updatedAt: new Date().toISOString() };
        dependencyChanges.push(updated);
        return updated;
      });
    await this.adapter.saveTasks(this.tasks);
    await this.logEvent('task_deleted', 'task', existing.id, existing.title, undefined, {
      taskSnapshot: snapshot,
    });
    for (const task of dependencyChanges) {
      await this.logEvent('task_dependency_changed', 'task', task.id, task.title, {
        removedDependencyId: id,
      }, {
        taskSnapshot: this.snapshotTask(task),
      });
    }

    // Clean task from any DailyPlans
    let plansChanged = false;
    this.dailyPlans = this.dailyPlans.map((plan) => {
      if (plan.taskIds.includes(id)) {
        plansChanged = true;
        return {
          ...plan,
          taskIds: plan.taskIds.filter((tid) => tid !== id),
          updatedAt: new Date().toISOString(),
        };
      }
      return plan;
    });
    if (plansChanged) {
      await this.adapter.saveDailyPlans(this.dailyPlans);
    }

  }

  async toggleTaskCompletion(id: string): Promise<Task> {
    const existing = this.tasks.find((t) => t.id === id);
    if (!existing) {
      throw new Error(`Task not found: ${id}`);
    }
    const nextStatus = existing.status === 'Completed' ? 'Not Started' : 'Completed';
    return this.updateTask(id, { status: nextStatus });
  }

  async toggleTodaysFocus(id: string): Promise<Task> {
    const existing = this.tasks.find((t) => t.id === id);
    if (!existing) {
      throw new Error(`Task not found: ${id}`);
    }
    return this.updateTask(id, { isTodaysFocus: !existing.isTodaysFocus });
  }

  /**
   * Explicitly reschedules a task's plannedDate and (only when user approves via updateDeadline) its deadline.
   * Preserves detailed rescheduling metadata for future productivity history & analytics.
   */
  async rescheduleTask(payload: RescheduleTaskPayload): Promise<Task> {
    const existing = this.tasks.find((t) => t.id === payload.taskId);
    if (!existing) {
      throw new Error(`Task not found: ${payload.taskId}`);
    }

    const fromPlannedDate = existing.plannedDate;
    const fromDeadlineDate = existing.deadlineDate;
    const nextDeadlineDate = payload.updateDeadline
      ? (payload.newDeadlineDate ?? null)
      : existing.deadlineDate;
    const nextDeadlineTime = payload.updateDeadline
      ? (nextDeadlineDate ? (payload.newDeadlineTime ?? existing.deadlineTime) : null)
      : existing.deadlineTime;

    const now = new Date().toISOString();
    const updated: Task = {
      ...existing,
      plannedDate: payload.newPlannedDate,
      deadlineDate: nextDeadlineDate,
      deadlineTime: nextDeadlineTime,
      updatedAt: now,
    };

    this.tasks = this.tasks.map((t) => (t.id === existing.id ? updated : t));
    await this.adapter.saveTasks(this.tasks);

    if (fromPlannedDate && fromPlannedDate !== payload.newPlannedDate) {
      await this.syncTaskIntoPlanRecord(fromPlannedDate, existing.id, false);
    }
    if (payload.newPlannedDate) {
      await this.syncTaskIntoPlanRecord(payload.newPlannedDate, existing.id, true);
    }

    await this.logEvent('task_rescheduled', 'task', updated.id, updated.title, {
      fromPlannedDate,
      toPlannedDate: payload.newPlannedDate,
      fromDeadlineDate,
      toDeadlineDate: nextDeadlineDate,
      deadlineUpdated: payload.updateDeadline,
      reason: payload.reason?.trim() || null,
    }, {
      previousValue: fromPlannedDate,
      newValue: payload.newPlannedDate,
      taskSnapshot: this.snapshotTask(updated),
    });
    if (
      payload.updateDeadline &&
      (fromDeadlineDate !== nextDeadlineDate || existing.deadlineTime !== nextDeadlineTime)
    ) {
      await this.logEvent('task_deadline_changed', 'task', updated.id, updated.title, undefined, {
        previousValue: JSON.stringify({ date: fromDeadlineDate, time: existing.deadlineTime }),
        newValue: JSON.stringify({ date: nextDeadlineDate, time: nextDeadlineTime }),
        taskSnapshot: this.snapshotTask(updated),
      });
    }

    return updated;
  }

  // ---- DAILY PLANS & GOALS ----

  private ensurePlanRecord(dateStr: string): DailyPlan {
    const existing = this.dailyPlans.find((p) => p.date === dateStr);
    if (existing) return existing;
    const created: DailyPlan = {
      date: dateStr,
      taskIds: [],
      goals: [],
      notes: '',
      updatedAt: new Date().toISOString(),
    };
    this.dailyPlans = [...this.dailyPlans, created];
    return created;
  }

  private async syncTaskIntoPlanRecord(
    dateStr: string,
    taskId: string,
    present: boolean
  ): Promise<void> {
    const plan = this.ensurePlanRecord(dateStr);
    const has = plan.taskIds.includes(taskId);
    if (present && !has) {
      const updatedPlan: DailyPlan = {
        ...plan,
        taskIds: [...plan.taskIds, taskId],
        updatedAt: new Date().toISOString(),
      };
      this.dailyPlans = this.dailyPlans.map((p) => (p.date === dateStr ? updatedPlan : p));
      await this.adapter.saveDailyPlans(this.dailyPlans);
    } else if (!present && has) {
      const updatedPlan: DailyPlan = {
        ...plan,
        taskIds: plan.taskIds.filter((id) => id !== taskId),
        updatedAt: new Date().toISOString(),
      };
      this.dailyPlans = this.dailyPlans.map((p) => (p.date === dateStr ? updatedPlan : p));
      await this.adapter.saveDailyPlans(this.dailyPlans);
    }
  }

  async addTaskToDailyPlan(dateStr: string, taskId: string): Promise<void> {
    const task = this.tasks.find((t) => t.id === taskId);
    if (!task) return;
    await this.syncTaskIntoPlanRecord(dateStr, taskId, true);
    if (task.plannedDate !== dateStr) {
      const fromPlannedDate = task.plannedDate;
      if (fromPlannedDate) {
        await this.syncTaskIntoPlanRecord(fromPlannedDate, taskId, false);
      }
      const now = new Date().toISOString();
      this.tasks = this.tasks.map((t) =>
        t.id === taskId ? { ...t, plannedDate: dateStr, updatedAt: now } : t
      );
      await this.adapter.saveTasks(this.tasks);
      await this.logEvent('task_rescheduled', 'task', task.id, task.title, {
        fromPlannedDate,
        toPlannedDate: dateStr,
        fromDeadlineDate: task.deadlineDate,
        toDeadlineDate: task.deadlineDate,
        deadlineUpdated: false,
        reason: 'Moved while adding to a daily plan',
      }, {
        previousValue: fromPlannedDate,
        newValue: dateStr,
        taskSnapshot: this.snapshotTask(this.tasks.find((candidate) => candidate.id === taskId)!),
      });
    }
    await this.logEvent('daily_plan_updated', 'daily_plan', dateStr, `Added "${task.title}" to plan`, {
      date: dateStr,
      taskId,
      action: 'added',
    }, {
      taskSnapshot: this.snapshotTask(this.tasks.find((candidate) => candidate.id === taskId) ?? task),
    });
  }

  async removeTaskFromDailyPlan(dateStr: string, taskId: string): Promise<void> {
    const task = this.tasks.find((t) => t.id === taskId);
    await this.syncTaskIntoPlanRecord(dateStr, taskId, false);
    if (task && task.plannedDate === dateStr) {
      const now = new Date().toISOString();
      this.tasks = this.tasks.map((t) =>
        t.id === taskId ? { ...t, plannedDate: null, updatedAt: now } : t
      );
      await this.adapter.saveTasks(this.tasks);
      await this.logEvent('task_rescheduled', 'task', task.id, task.title, {
        fromPlannedDate: dateStr,
        toPlannedDate: null,
        fromDeadlineDate: task.deadlineDate,
        toDeadlineDate: task.deadlineDate,
        deadlineUpdated: false,
        reason: 'Removed from a daily plan',
      }, {
        previousValue: dateStr,
        newValue: null,
        taskSnapshot: this.snapshotTask(this.tasks.find((candidate) => candidate.id === taskId)!),
      });
    }
    await this.logEvent(
      'daily_plan_updated',
      'daily_plan',
      dateStr,
      `Removed "${task?.title ?? taskId}" from plan`,
      { date: dateStr, taskId, action: 'removed' },
      task ? { taskSnapshot: this.snapshotTask(task) } : {}
    );
  }

  async updateDailyPlanNotes(dateStr: string, notes: string): Promise<DailyPlan> {
    const plan = this.ensurePlanRecord(dateStr);
    const updated: DailyPlan = {
      ...plan,
      notes,
      updatedAt: new Date().toISOString(),
    };
    this.dailyPlans = this.dailyPlans.map((p) => (p.date === dateStr ? updated : p));
    await this.adapter.saveDailyPlans(this.dailyPlans);
    await this.logEvent('daily_plan_updated', 'daily_plan', dateStr, 'Daily notes updated', {
      date: dateStr,
      action: 'notes',
      notes,
    });
    return updated;
  }

  async addDailyGoal(
    dateStr: string,
    goalInput: Omit<DailyGoalItem, 'id' | 'createdAt'>
  ): Promise<DailyPlan> {
    const plan = this.ensurePlanRecord(dateStr);
    const goal: DailyGoalItem = {
      ...goalInput,
      id: createId('goal'),
      createdAt: new Date().toISOString(),
    };
    const updated: DailyPlan = {
      ...plan,
      goals: [...plan.goals, goal],
      updatedAt: new Date().toISOString(),
    };
    this.dailyPlans = this.dailyPlans.map((p) => (p.date === dateStr ? updated : p));
    await this.adapter.saveDailyPlans(this.dailyPlans);
    await this.logEvent('daily_goal_updated', 'daily_plan', dateStr, goal.title, {
      date: dateStr,
      goalType: goal.type,
      action: 'added',
      goalId: goal.id,
      title: goal.title,
      targetCount: goal.targetCount ?? null,
      targetPriority: goal.targetPriority ?? null,
      targetTaskIds: goal.targetTaskIds?.join(',') ?? null,
    });
    return updated;
  }

  async removeDailyGoal(dateStr: string, goalId: string): Promise<DailyPlan> {
    const plan = this.ensurePlanRecord(dateStr);
    const goal = plan.goals.find((item) => item.id === goalId);
    const updated: DailyPlan = {
      ...plan,
      goals: plan.goals.filter((g) => g.id !== goalId),
      updatedAt: new Date().toISOString(),
    };
    this.dailyPlans = this.dailyPlans.map((p) => (p.date === dateStr ? updated : p));
    await this.adapter.saveDailyPlans(this.dailyPlans);
    if (goal) {
      await this.logEvent('daily_goal_updated', 'daily_plan', dateStr, goal.title, {
        date: dateStr,
        action: 'removed',
        goalId,
      });
    }
    return updated;
  }

  async saveDailyProductivityRecord(dateStr: string): Promise<DailyProductivityRecord> {
    const existing = this.dailyProductivityRecords.find((record) => record.date === dateStr);
    if (existing) return existing;
    const record = buildDailyProductivityRecord(
      dateStr,
      this.tasks,
      this.historyEvents,
      this.dailyPlans,
      this.settings.workload.unestimatedFallbackMinutes
    );
    const frozenRecord: DailyProductivityRecord = {
      ...record,
      focusSessionsCompleted: this.focusSessions.filter(
        (session) => session.completedAt.slice(0, 10) === dateStr
      ).length,
      focusSessionsMinutes: this.focusSessions
        .filter((session) => session.completedAt.slice(0, 10) === dateStr)
        .reduce((total, session) => total + session.durationMinutes, 0),
      createdAt: new Date().toISOString(),
    };
    this.dailyProductivityRecords = [...this.dailyProductivityRecords, frozenRecord];
    await this.adapter.saveDailyProductivityRecords(this.dailyProductivityRecords);
    for (const progress of frozenRecord.goalProgress.filter((item) => item.achieved)) {
      const goal = frozenRecord.goals.find((item) => item.id === progress.goalId);
      if (goal) {
        await this.logEvent('daily_goal_achieved', 'daily_plan', dateStr, goal.title, {
          date: dateStr,
          goalId: goal.id,
          current: progress.current,
          target: progress.target,
        });
      }
    }
    return frozenRecord;
  }

  async addFocusSession(session: FocusSessionRecord): Promise<FocusSessionRecord> {
    if (!session.id || !Number.isInteger(session.durationMinutes) ||
      session.durationMinutes < 1 || session.durationMinutes > 1440 ||
      !Number.isFinite(Date.parse(session.startedAt)) ||
      !Number.isFinite(Date.parse(session.completedAt)) ||
      Date.parse(session.completedAt) < Date.parse(session.startedAt)) {
      throw new Error('Focus session data is invalid.');
    }
    const existing = this.focusSessions.find((item) => item.id === session.id);
    if (existing) return existing;
    this.focusSessions = [session, ...this.focusSessions];
    await this.adapter.saveFocusSessions(this.focusSessions);
    return session;
  }

  // ---- LONG-TERM GOALS ----

  private validateMilestones(milestones: ProductivityGoal['milestones']): ProductivityGoal['milestones'] {
    const ids = new Set<string>();
    return milestones.map((milestone) => {
      const title = milestone.title.trim();
      if (!title) throw new Error('Milestone titles cannot be empty.');
      if (!milestone.id || ids.has(milestone.id)) throw new Error('Milestone identifiers must be unique.');
      ids.add(milestone.id);
      if (milestone.dueDate && !isValidDateOnly(milestone.dueDate)) {
        throw new Error('Milestone dates must use YYYY-MM-DD.');
      }
      if (milestone.completedAt && !Number.isFinite(Date.parse(milestone.completedAt))) {
        throw new Error('Milestone completion time is invalid.');
      }
      return { ...milestone, title };
    });
  }

  async createGoal(input: GoalCreateInput): Promise<ProductivityGoal> {
    const title = input.title.trim();
    if (!title || title.length > 120) throw new Error('Goal titles must contain 1 to 120 characters.');
    if (input.targetDate && !isValidDateOnly(input.targetDate)) {
      throw new Error('Goal target dates must use YYYY-MM-DD.');
    }
    const now = new Date().toISOString();
    const goal: ProductivityGoal = {
      ...input,
      title,
      milestones: this.validateMilestones(input.milestones),
      id: createId('goal'),
      createdAt: now,
      updatedAt: now,
    };
    this.goals = [goal, ...this.goals];
    await this.adapter.saveGoals(this.goals);
    await this.logEvent('goal_created', 'goal', goal.id, goal.title, {
      targetDate: goal.targetDate,
      milestoneCount: goal.milestones.length,
    });
    return goal;
  }

  async updateGoal(id: string, patch: GoalUpdateInput): Promise<ProductivityGoal> {
    const existing = this.goals.find((goal) => goal.id === id);
    if (!existing) throw new Error(`Goal not found: ${id}`);
    const title = patch.title === undefined ? existing.title : patch.title.trim();
    if (!title || title.length > 120) throw new Error('Goal titles must contain 1 to 120 characters.');
    const targetDate = patch.targetDate === undefined ? existing.targetDate : patch.targetDate;
    if (targetDate && !isValidDateOnly(targetDate)) {
      throw new Error('Goal target dates must use YYYY-MM-DD.');
    }
    const updated: ProductivityGoal = {
      ...existing,
      ...patch,
      title,
      targetDate,
      milestones: this.validateMilestones(patch.milestones ?? existing.milestones),
      updatedAt: new Date().toISOString(),
    };
    this.goals = this.goals.map((goal) => goal.id === id ? updated : goal);
    await this.adapter.saveGoals(this.goals);
    const milestoneChanges = JSON.stringify(existing.milestones) !== JSON.stringify(updated.milestones);
    await this.logEvent(
      milestoneChanges ? 'goal_milestone_updated' : 'goal_updated',
      'goal',
      updated.id,
      updated.title,
      { milestoneChanges }
    );
    return updated;
  }

  async deleteGoal(id: string): Promise<void> {
    const existing = this.goals.find((goal) => goal.id === id);
    if (!existing) return;
    const linkedTasks = this.tasks.filter((task) => task.goalId === id);
    if (linkedTasks.length > 0) {
      this.tasks = this.tasks.map((task) =>
        task.goalId === id ? { ...task, goalId: null, updatedAt: new Date().toISOString() } : task
      );
      await this.adapter.saveTasks(this.tasks);
    }
    this.goals = this.goals.filter((goal) => goal.id !== id);
    await this.adapter.saveGoals(this.goals);
    await this.logEvent('goal_deleted', 'goal', existing.id, existing.title, {
      unlinkedTaskCount: linkedTasks.length,
    });
  }

  // ---- CATEGORIES ----

  async createCategory(input: CategoryCreateInput): Promise<Category> {
    const now = new Date().toISOString();
    const category: Category = {
      ...input,
      id: createId('cat'),
      createdAt: now,
      updatedAt: now,
    };
    this.categories = [...this.categories, category];
    await this.adapter.saveCategories(this.categories);
    await this.logEvent('category_created', 'category', category.id, category.name);
    return category;
  }

  async updateCategory(id: string, patch: CategoryUpdateInput): Promise<Category> {
    const existing = this.categories.find((c) => c.id === id);
    if (!existing) {
      throw new Error(`Category not found: ${id}`);
    }
    const updated: Category = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.categories = this.categories.map((c) => (c.id === id ? updated : c));
    await this.adapter.saveCategories(this.categories);
    await this.logEvent('category_updated', 'category', updated.id, updated.name);
    return updated;
  }

  async deleteCategory(id: string): Promise<void> {
    const existing = this.categories.find((c) => c.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    this.categories = this.categories.filter((c) => c.id !== id);
    let tasksChanged = false;
    const changedTasks: Array<{ before: Task; after: Task }> = [];
    this.tasks = this.tasks.map((t) => {
      if (t.categoryId === id) {
        tasksChanged = true;
        const after = { ...t, categoryId: null, updatedAt: now };
        changedTasks.push({ before: t, after });
        return after;
      }
      return t;
    });
    await this.adapter.saveCategories(this.categories);
    if (tasksChanged) {
      await this.adapter.saveTasks(this.tasks);
    }
    for (const { before, after } of changedTasks) {
      await this.logEvent('task_category_changed', 'task', after.id, after.title, {
        reason: 'Category deleted',
      }, {
        previousValue: before.categoryId,
        newValue: null,
        taskSnapshot: this.snapshotTask(after),
      });
    }
    await this.logEvent('category_deleted', 'category', existing.id, existing.name);
  }

  // ---- PROJECTS ----

  async createProject(input: ProjectCreateInput): Promise<Project> {
    const now = new Date().toISOString();
    const project: Project = {
      ...input,
      id: createId('proj'),
      createdAt: now,
      updatedAt: now,
    };
    this.projects = [project, ...this.projects];
    await this.adapter.saveProjects(this.projects);
    await this.logEvent('project_created', 'project', project.id, project.name);
    return project;
  }

  async updateProject(id: string, patch: ProjectUpdateInput): Promise<Project> {
    const existing = this.projects.find((p) => p.id === id);
    if (!existing) {
      throw new Error(`Project not found: ${id}`);
    }
    const updated: Project = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.projects = this.projects.map((p) => (p.id === id ? updated : p));
    await this.adapter.saveProjects(this.projects);
    const changedField = patch.status !== undefined && patch.status !== existing.status
      ? 'status'
      : patch.deadline !== undefined && patch.deadline !== existing.deadline
        ? 'deadline'
        : patch.name !== undefined && patch.name !== existing.name
          ? 'name'
          : null;
    await this.logEvent(
      'project_updated',
      'project',
      updated.id,
      updated.name,
      changedField ? { field: changedField } : undefined,
      changedField
        ? {
          previousValue: existing[changedField],
          newValue: updated[changedField],
        }
        : {}
    );
    return updated;
  }

  async deleteProject(id: string): Promise<void> {
    const existing = this.projects.find((p) => p.id === id);
    if (!existing) return;
    const now = new Date().toISOString();
    this.projects = this.projects.filter((p) => p.id !== id);
    let tasksChanged = false;
    const changedTasks: Array<{ before: Task; after: Task }> = [];
    this.tasks = this.tasks.map((t) => {
      if (t.projectId === id) {
        tasksChanged = true;
        const after = { ...t, projectId: null, updatedAt: now };
        changedTasks.push({ before: t, after });
        return after;
      }
      return t;
    });
    await this.adapter.saveProjects(this.projects);
    if (tasksChanged) {
      await this.adapter.saveTasks(this.tasks);
    }
    for (const { before, after } of changedTasks) {
      await this.logEvent('task_project_changed', 'task', after.id, after.title, {
        reason: 'Project deleted',
      }, {
        previousValue: before.projectId,
        newValue: null,
        taskSnapshot: this.snapshotTask(after),
      });
    }
    await this.logEvent('project_deleted', 'project', existing.id, existing.name);
  }

  // ---- NOTIFICATION LOGS ----

  async appendNotificationLog(
    entry: Omit<NotificationLogEntry, 'id'>
  ): Promise<NotificationLogEntry> {
    const record: NotificationLogEntry = {
      ...entry,
      id: createId('nlog'),
    };
    this.notificationLogs = [record, ...this.notificationLogs].slice(0, 250);
    await this.adapter.saveNotificationLogs(this.notificationLogs);
    return record;
  }

  async markNotificationRead(id: string): Promise<void> {
    this.notificationLogs = this.notificationLogs.map((n) =>
      n.id === id ? { ...n, read: true } : n
    );
    await this.adapter.saveNotificationLogs(this.notificationLogs);
  }

  async markAllNotificationsRead(): Promise<void> {
    this.notificationLogs = this.notificationLogs.map((n) => ({ ...n, read: true }));
    await this.adapter.saveNotificationLogs(this.notificationLogs);
  }

  async clearNotificationLogs(): Promise<void> {
    this.notificationLogs = [];
    await this.adapter.saveNotificationLogs([]);
  }

  // ---- SETTINGS & DATA MANAGEMENT ----

  async updateSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
    this.settings = mergeAppSettings(this.settings, patch);
    await this.adapter.saveSettings(this.settings);
    return { ...this.settings };
  }

  async exportSnapshot(): Promise<PersistedSnapshot> {
    return {
      ...this.getSnapshot(),
      exportedAt: new Date().toISOString(),
    };
  }

  async importSnapshot(snapshot: PersistedSnapshot): Promise<PersistedSnapshot> {
    validateBackup(snapshot);
    const restored: PersistedSnapshot = {
      ...snapshot,
      version: 6,
      tasks: snapshot.tasks.map(normalizeTask),
      projects: snapshot.projects ?? [],
      categories: snapshot.categories,
      historyEvents: snapshot.historyEvents ?? [],
      notificationLogs: snapshot.notificationLogs ?? [],
      dailyPlans: snapshot.dailyPlans ?? [],
      dailyProductivityRecords: snapshot.dailyProductivityRecords ?? [],
      focusSessions: snapshot.focusSessions ?? [],
      goals: snapshot.goals ?? [],
      settings: mergeAppSettings(DEFAULT_SETTINGS, snapshot.settings),
    };

    const meta: StorageMeta = {
      id: 'app_meta',
      seeded: true,
      schemaVersion: 6,
      lastUpdatedAt: new Date().toISOString(),
    };
    await this.adapter.replaceSnapshot(restored, meta);
    this.tasks = restored.tasks;
    this.projects = restored.projects;
    this.categories = restored.categories;
    this.historyEvents = restored.historyEvents;
    this.notificationLogs = restored.notificationLogs;
    this.dailyPlans = restored.dailyPlans;
    this.dailyProductivityRecords = restored.dailyProductivityRecords ?? [];
    this.focusSessions = restored.focusSessions ?? [];
    this.goals = restored.goals ?? [];
    this.settings = restored.settings;
    return this.getSnapshot();
  }

  async resetToSampleData(): Promise<PersistedSnapshot> {
    const seeded = createSeedData();
    this.categories = seeded.categories;
    this.projects = seeded.projects;
    this.tasks = seeded.tasks;
    this.historyEvents = seeded.historyEvents;
    this.notificationLogs = seeded.notificationLogs;
    this.dailyPlans = seeded.dailyPlans;
    this.dailyProductivityRecords = [];
    this.focusSessions = [];
    this.goals = [];
    const meta: StorageMeta = {
      id: 'app_meta',
      seeded: true,
      schemaVersion: 6,
      lastUpdatedAt: new Date().toISOString(),
    };
    await this.adapter.replaceSnapshot(this.getSnapshot(), meta);
    return this.getSnapshot();
  }

  async clearAllTasksAndProjects(): Promise<PersistedSnapshot> {
    this.tasks = [];
    this.projects = [];
    this.historyEvents = [];
    this.notificationLogs = [];
    this.dailyPlans = [];
    this.dailyProductivityRecords = [];
    this.focusSessions = [];
    this.goals = [];
    const meta: StorageMeta = {
      id: 'app_meta',
      seeded: true,
      schemaVersion: 6,
      lastUpdatedAt: new Date().toISOString(),
    };
    await this.adapter.replaceSnapshot(this.getSnapshot(), meta);
    return this.getSnapshot();
  }
}

export const repository = new ProductivityRepository();
