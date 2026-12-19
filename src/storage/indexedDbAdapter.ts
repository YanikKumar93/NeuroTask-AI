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
  ProductivityGoal,
  Task,
} from '../types/domain';
import type { StorageAdapter, StorageMeta, StorageState } from './types';

const DB_NAME = 'ProductivityCommandCenterDB';
const DB_VERSION = 6;

const STORES = {
  tasks: 'tasks',
  projects: 'projects',
  categories: 'categories',
  historyEvents: 'historyEvents',
  notificationLogs: 'notificationLogs',
  dailyPlans: 'dailyPlans',
  dailyProductivityRecords: 'dailyProductivityRecords',
  focusSessions: 'focusSessions',
  goals: 'goals',
  settings: 'settings',
  meta: 'meta',
} as const;

function objectValue(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback;
}

function validTime(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
    ? value
    : fallback;
}

export function mergeAppSettings(
  defaults: AppSettings,
  partial?: Partial<AppSettings> | null
): AppSettings {
  if (!partial || typeof partial !== 'object') return { ...defaults };
  const validPriorities = ['Critical', 'High', 'Medium', 'Low'] as const;
  const taskPreferences = objectValue(partial.tasks);
  const dashboardPreferences = objectValue(partial.dashboard);
  const plannerPreferences = objectValue(partial.planner);
  const focusPreferences = objectValue(partial.focus);
  const workloadPreferences = objectValue(partial.workload);
  const notificationPreferences = objectValue(partial.notifications);
  const notificationQuietHours = objectValue(notificationPreferences.quietHours);
  const notificationTypes = objectValue(notificationPreferences.types);
  const radarPreferences = objectValue(partial.radarRules);
  const preferredOrder = Array.from(new Set((Array.isArray(taskPreferences.priorityOrder)
    ? taskPreferences.priorityOrder
    : []).filter(
    (priority) => validPriorities.includes(priority)
  )));
  const priorityOrder = [...preferredOrder, ...validPriorities.filter(
    (priority) => !preferredOrder.includes(priority)
  )];
  const validWidgets = defaults.dashboard.order;
  const preferredWidgets = Array.from(new Set((Array.isArray(dashboardPreferences.order)
    ? dashboardPreferences.order
    : []).filter(
    (widget) => validWidgets.includes(widget)
  )));
  const dashboardOrder = [...preferredWidgets, ...validWidgets.filter(
    (widget) => !preferredWidgets.includes(widget)
  )];
  const hiddenWidgets = Array.isArray(dashboardPreferences.hiddenWidgets)
    ? dashboardPreferences.hiddenWidgets.filter(
      (widget): widget is AppSettings['dashboard']['hiddenWidgets'][number] =>
        validWidgets.includes(widget as AppSettings['dashboard']['order'][number])
    )
    : defaults.dashboard.hiddenWidgets;
  const validWorkingDays = Array.isArray(workloadPreferences.workingDays)
    ? Array.from(new Set(workloadPreferences.workingDays.filter(
      (day): day is number => typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6
    )))
    : [];
  const workingDays = Array.isArray(workloadPreferences.workingDays)
    && (workloadPreferences.workingDays.length === 0 || validWorkingDays.length > 0)
    ? validWorkingDays
    : defaults.workload.workingDays;
  const lightMaxRatio = boundedNumber(workloadPreferences.lightMaxRatio, defaults.workload.lightMaxRatio, 0.01, 5);
  const moderateMaxRatio = Math.max(
    lightMaxRatio,
    boundedNumber(workloadPreferences.moderateMaxRatio, defaults.workload.moderateMaxRatio, 0.01, 5)
  );
  const heavyMaxRatio = Math.max(
    moderateMaxRatio,
    boundedNumber(workloadPreferences.heavyMaxRatio, defaults.workload.heavyMaxRatio, 0.01, 5)
  );
  const weekStartDay = plannerPreferences.weekStartDay;
  const validSortFields = ['deadline', 'priority', 'createdAt', 'title', 'status', 'estimatedDuration'];
  const validReminderOffsets = [5, 15, 30, 60, 180, 1440];
  const workingHoursStart = validTime(workloadPreferences.workingHoursStart, defaults.workload.workingHoursStart);
  const workingHoursEnd = validTime(workloadPreferences.workingHoursEnd, defaults.workload.workingHoursEnd);
  const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const validWorkHours = toMinutes(workingHoursEnd) > toMinutes(workingHoursStart);
  return {
    accentColor:
      partial.accentColor === 'indigo' ||
      partial.accentColor === 'blue' ||
      partial.accentColor === 'teal' ||
      partial.accentColor === 'rose' ||
      partial.accentColor === 'amber'
        ? partial.accentColor
        : defaults.accentColor,
    sidebarCollapsed: typeof partial.sidebarCollapsed === 'boolean' ? partial.sidebarCollapsed : defaults.sidebarCollapsed,
    showCompletedInFocus: typeof partial.showCompletedInFocus === 'boolean' ? partial.showCompletedInFocus : defaults.showCompletedInFocus,
    defaultSortField: validSortFields.includes(String(partial.defaultSortField))
      ? partial.defaultSortField!
      : defaults.defaultSortField,
    defaultSortDirection: partial.defaultSortDirection === 'asc' || partial.defaultSortDirection === 'desc'
      ? partial.defaultSortDirection
      : defaults.defaultSortDirection,
    radarRules: {
      ...defaults.radarRules,
      criticalHoursThreshold: boundedNumber(radarPreferences.criticalHoursThreshold, defaults.radarRules.criticalHoursThreshold, 1, 24 * 365),
      atRiskHoursThreshold: boundedNumber(radarPreferences.atRiskHoursThreshold, defaults.radarRules.atRiskHoursThreshold, 1, 24 * 365),
      criticalPriorityWindowHours: boundedNumber(radarPreferences.criticalPriorityWindowHours, defaults.radarRules.criticalPriorityWindowHours, 1, 24 * 365),
      highPriorityAtRiskHours: boundedNumber(radarPreferences.highPriorityAtRiskHours, defaults.radarRules.highPriorityAtRiskHours, 1, 24 * 365),
      factorEstimatedDuration: typeof radarPreferences.factorEstimatedDuration === 'boolean' ? radarPreferences.factorEstimatedDuration : defaults.radarRules.factorEstimatedDuration,
      elevateTodaysFocusRisk: typeof radarPreferences.elevateTodaysFocusRisk === 'boolean' ? radarPreferences.elevateTodaysFocusRisk : defaults.radarRules.elevateTodaysFocusRisk,
    },
    notifications: {
      ...defaults.notifications,
      enabled: typeof notificationPreferences.enabled === 'boolean' ? notificationPreferences.enabled : defaults.notifications.enabled,
      defaultReminderOffsetMinutes: validReminderOffsets.includes(Number(notificationPreferences.defaultReminderOffsetMinutes))
        ? Number(notificationPreferences.defaultReminderOffsetMinutes) as AppSettings['notifications']['defaultReminderOffsetMinutes']
        : defaults.notifications.defaultReminderOffsetMinutes,
      defaultReminderChannel:
        notificationPreferences.defaultReminderChannel === 'in-app' ||
        notificationPreferences.defaultReminderChannel === 'desktop' ||
        notificationPreferences.defaultReminderChannel === 'both'
          ? notificationPreferences.defaultReminderChannel
          : defaults.notifications.defaultReminderChannel,
      duplicatePrevention: typeof notificationPreferences.duplicatePrevention === 'boolean' ? notificationPreferences.duplicatePrevention : defaults.notifications.duplicatePrevention,
      quietHours: {
        ...defaults.notifications.quietHours,
        enabled: typeof notificationQuietHours.enabled === 'boolean' ? notificationQuietHours.enabled : defaults.notifications.quietHours.enabled,
        startTime: validTime(notificationQuietHours.startTime, defaults.notifications.quietHours.startTime),
        endTime: validTime(notificationQuietHours.endTime, defaults.notifications.quietHours.endTime),
        allowCriticalDuringQuietHours: typeof notificationQuietHours.allowCriticalDuringQuietHours === 'boolean' ? notificationQuietHours.allowCriticalDuringQuietHours : defaults.notifications.quietHours.allowCriticalDuringQuietHours,
      },
      types: {
        ...defaults.notifications.types,
        taskReminders: typeof notificationTypes.taskReminders === 'boolean' ? notificationTypes.taskReminders : defaults.notifications.types.taskReminders,
        scheduledTaskReminders: typeof notificationTypes.scheduledTaskReminders === 'boolean' ? notificationTypes.scheduledTaskReminders : defaults.notifications.types.scheduledTaskReminders,
        dailyMorningSummary: typeof notificationTypes.dailyMorningSummary === 'boolean' ? notificationTypes.dailyMorningSummary : defaults.notifications.types.dailyMorningSummary,
        morningSummaryTime: validTime(notificationTypes.morningSummaryTime, defaults.notifications.types.morningSummaryTime),
        upcomingDeadlinesSummary: typeof notificationTypes.upcomingDeadlinesSummary === 'boolean' ? notificationTypes.upcomingDeadlinesSummary : defaults.notifications.types.upcomingDeadlinesSummary,
        upcomingSummaryTime: validTime(notificationTypes.upcomingSummaryTime, defaults.notifications.types.upcomingSummaryTime),
        overdueReminders: typeof notificationTypes.overdueReminders === 'boolean' ? notificationTypes.overdueReminders : defaults.notifications.types.overdueReminders,
        workloadWarnings: typeof notificationTypes.workloadWarnings === 'boolean' ? notificationTypes.workloadWarnings : defaults.notifications.types.workloadWarnings,
        endOfDaySummary: typeof notificationTypes.endOfDaySummary === 'boolean' ? notificationTypes.endOfDaySummary : defaults.notifications.types.endOfDaySummary,
        endOfDaySummaryTime: validTime(notificationTypes.endOfDaySummaryTime, defaults.notifications.types.endOfDaySummaryTime),
      },
    },
    workload: {
      ...defaults.workload,
      dailyCapacityMinutes: boundedNumber(workloadPreferences.dailyCapacityMinutes, defaults.workload.dailyCapacityMinutes, 30, 1440),
      lightMaxRatio,
      moderateMaxRatio,
      heavyMaxRatio,
      unestimatedFallbackMinutes: boundedNumber(workloadPreferences.unestimatedFallbackMinutes, defaults.workload.unestimatedFallbackMinutes, 1, 1440),
      defaultEstimatedDurationMinutes: boundedNumber(workloadPreferences.defaultEstimatedDurationMinutes, defaults.workload.defaultEstimatedDurationMinutes, 1, 1440),
      workingDays,
      workingHoursStart: validWorkHours ? workingHoursStart : defaults.workload.workingHoursStart,
      workingHoursEnd: validWorkHours ? workingHoursEnd : defaults.workload.workingHoursEnd,
    },
    dashboard: {
      order: dashboardOrder,
      hiddenWidgets: Array.from(new Set(hiddenWidgets)),
    },
    tasks: {
      defaultTaskView: taskPreferences.defaultTaskView === 'compact' || taskPreferences.defaultTaskView === 'comfortable'
        ? taskPreferences.defaultTaskView
        : defaults.tasks.defaultTaskView,
      defaultCategoryId: typeof taskPreferences.defaultCategoryId === 'string' ? taskPreferences.defaultCategoryId : null,
      defaultReminderEnabled: typeof taskPreferences.defaultReminderEnabled === 'boolean' ? taskPreferences.defaultReminderEnabled : defaults.tasks.defaultReminderEnabled,
      displayPriority: typeof taskPreferences.displayPriority === 'boolean' ? taskPreferences.displayPriority : defaults.tasks.displayPriority,
      displayDeadlineTime: typeof taskPreferences.displayDeadlineTime === 'boolean' ? taskPreferences.displayDeadlineTime : defaults.tasks.displayDeadlineTime,
      priorityOrder,
    },
    focus: {
      sessionLengthMinutes: Math.round(boundedNumber(focusPreferences.sessionLengthMinutes, defaults.focus.sessionLengthMinutes, 1, 180)),
      dailyTargetMinutes: Math.round(boundedNumber(focusPreferences.dailyTargetMinutes, defaults.focus.dailyTargetMinutes, 0, 1440)),
      breakLengthMinutes: Math.round(boundedNumber(focusPreferences.breakLengthMinutes, defaults.focus.breakLengthMinutes, 1, 60)),
    },
    theme:
      partial.theme === 'dark' || partial.theme === 'system' || partial.theme === 'light'
        ? partial.theme
        : defaults.theme,
    planner: {
      preferredPlannerView: plannerPreferences.preferredPlannerView === 'week' ? 'week' : 'day',
      defaultCalendarView: ['month', 'week', 'day', 'deadlines', 'workload'].includes(String(plannerPreferences.defaultCalendarView))
        ? plannerPreferences.defaultCalendarView as AppSettings['planner']['defaultCalendarView']
        : defaults.planner.defaultCalendarView,
      dailyGoalTarget: Math.round(boundedNumber(plannerPreferences.dailyGoalTarget, defaults.planner.dailyGoalTarget, 1, 100)),
      weekStartDay:
        typeof weekStartDay === 'number' &&
        Number.isInteger(weekStartDay) &&
        weekStartDay >= 0 &&
        weekStartDay <= 6
          ? weekStartDay
          : defaults.planner.weekStartDay,
    },
  };
}

export class IndexedDBAdapter implements StorageAdapter {
  readonly kind = 'indexeddb' as const;
  private db: IDBDatabase | null = null;

  async init(): Promise<void> {
    if (typeof indexedDB === 'undefined') {
      throw new Error('IndexedDB is unavailable in this environment.');
    }
    if (this.db) return;

    this.db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORES.tasks)) {
          const store = db.createObjectStore(STORES.tasks, { keyPath: 'id' });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('projectId', 'projectId', { unique: false });
          store.createIndex('categoryId', 'categoryId', { unique: false });
          store.createIndex('deadlineDate', 'deadlineDate', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.projects)) {
          db.createObjectStore(STORES.projects, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.categories)) {
          db.createObjectStore(STORES.categories, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.historyEvents)) {
          const store = db.createObjectStore(STORES.historyEvents, { keyPath: 'id' });
          store.createIndex('timestamp', 'timestamp', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.notificationLogs)) {
          const store = db.createObjectStore(STORES.notificationLogs, { keyPath: 'id' });
          store.createIndex('dedupeKey', 'dedupeKey', { unique: false });
          store.createIndex('timestamp', 'timestamp', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.dailyPlans)) {
          db.createObjectStore(STORES.dailyPlans, { keyPath: 'date' });
        }
        if (!db.objectStoreNames.contains(STORES.dailyProductivityRecords)) {
          db.createObjectStore(STORES.dailyProductivityRecords, { keyPath: 'date' });
        }
        if (!db.objectStoreNames.contains(STORES.focusSessions)) {
          const store = db.createObjectStore(STORES.focusSessions, { keyPath: 'id' });
          store.createIndex('completedAt', 'completedAt', { unique: false });
          store.createIndex('taskId', 'taskId', { unique: false });
          store.createIndex('projectId', 'projectId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.goals)) {
          db.createObjectStore(STORES.goals, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.settings)) {
          db.createObjectStore(STORES.settings, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.meta)) {
          db.createObjectStore(STORES.meta, { keyPath: 'id' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
    });
  }

  private getDb(): IDBDatabase {
    if (!this.db) {
      throw new Error('IndexedDBAdapter not initialized.');
    }
    return this.db;
  }

  private readAllFromStore<T>(storeName: string): Promise<T[]> {
    return new Promise((resolve, reject) => {
      const tx = this.getDb().transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result ?? []) as T[]);
      req.onerror = () => reject(req.error ?? new Error(`Failed reading ${storeName}`));
    });
  }

  private replaceStoreRecords<T>(storeName: string, records: T[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const tx = this.getDb().transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      store.clear();
      for (const item of records) {
        store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error(`Failed writing ${storeName}`));
    });
  }

  async loadAll(defaultSettings: AppSettings): Promise<StorageState> {
    await this.init();
    const [
      tasks,
      projects,
      categories,
      historyEvents,
      notificationLogs,
      dailyPlans,
      dailyProductivityRecords,
      focusSessions,
      goals,
      settingsRows,
      metaRows,
    ] = await Promise.all([
      this.readAllFromStore<Task>(STORES.tasks),
      this.readAllFromStore<Project>(STORES.projects),
      this.readAllFromStore<Category>(STORES.categories),
      this.readAllFromStore<HistoryEvent>(STORES.historyEvents),
      this.readAllFromStore<NotificationLogEntry>(STORES.notificationLogs),
      this.readAllFromStore<DailyPlan>(STORES.dailyPlans),
      this.readAllFromStore<DailyProductivityRecord>(STORES.dailyProductivityRecords),
      this.readAllFromStore<FocusSessionRecord>(STORES.focusSessions),
      this.readAllFromStore<ProductivityGoal>(STORES.goals),
      this.readAllFromStore<AppSettings & { id: string }>(STORES.settings),
      this.readAllFromStore<StorageMeta>(STORES.meta),
    ]);

    const storedSettings = settingsRows.find((s) => s.id === 'app_settings');
    const settings = mergeAppSettings(defaultSettings, storedSettings);
    const meta = metaRows.find((m) => m.id === 'app_meta') ?? null;

    return {
      tasks,
      projects,
      categories,
      historyEvents,
      notificationLogs,
      dailyPlans,
      dailyProductivityRecords,
      focusSessions,
      goals,
      settings,
      meta,
    };
  }

  async saveTasks(tasks: Task[]): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.tasks, tasks);
  }

  async saveProjects(projects: Project[]): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.projects, projects);
  }

  async saveCategories(categories: Category[]): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.categories, categories);
  }

  async saveHistoryEvents(events: HistoryEvent[]): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.historyEvents, events);
  }

  async appendHistoryEvent(event: HistoryEvent): Promise<void> {
    await this.init();
    await new Promise<void>((resolve, reject) => {
      const tx = this.getDb().transaction(STORES.historyEvents, 'readwrite');
      tx.objectStore(STORES.historyEvents).add(event);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed appending history event.'));
    });
  }

  async saveNotificationLogs(logs: NotificationLogEntry[]): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.notificationLogs, logs);
  }

  async saveDailyPlans(plans: DailyPlan[]): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.dailyPlans, plans);
  }

  async saveDailyProductivityRecords(records: DailyProductivityRecord[]): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.dailyProductivityRecords, records);
  }

  async saveFocusSessions(sessions: FocusSessionRecord[]): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.focusSessions, sessions);
  }

  async saveGoals(goals: ProductivityGoal[]): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.goals, goals);
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.settings, [{ id: 'app_settings', ...settings }]);
  }

  async saveMeta(meta: StorageMeta): Promise<void> {
    await this.init();
    await this.replaceStoreRecords(STORES.meta, [meta]);
  }

  async replaceSnapshot(snapshot: PersistedSnapshot, meta: StorageMeta): Promise<void> {
    await this.init();
    await new Promise<void>((resolve, reject) => {
      const storeNames = [
        STORES.tasks,
        STORES.projects,
        STORES.categories,
        STORES.historyEvents,
        STORES.notificationLogs,
        STORES.dailyPlans,
        STORES.dailyProductivityRecords,
        STORES.focusSessions,
        STORES.goals,
        STORES.settings,
        STORES.meta,
      ];
      const tx = this.getDb().transaction(storeNames, 'readwrite');
      const records: Record<string, unknown[]> = {
        [STORES.tasks]: snapshot.tasks,
        [STORES.projects]: snapshot.projects,
        [STORES.categories]: snapshot.categories,
        [STORES.historyEvents]: snapshot.historyEvents,
        [STORES.notificationLogs]: snapshot.notificationLogs ?? [],
        [STORES.dailyPlans]: snapshot.dailyPlans ?? [],
        [STORES.dailyProductivityRecords]: snapshot.dailyProductivityRecords ?? [],
        [STORES.focusSessions]: snapshot.focusSessions ?? [],
        [STORES.goals]: snapshot.goals ?? [],
        [STORES.settings]: [{ id: 'app_settings', ...snapshot.settings }],
        [STORES.meta]: [meta],
      };
      for (const name of storeNames) {
        const store = tx.objectStore(name);
        store.clear();
        for (const item of records[name]) store.put(item);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to restore backup.'));
      tx.onabort = () => reject(tx.error ?? new Error('Backup restore was rolled back.'));
    });
  }
}
