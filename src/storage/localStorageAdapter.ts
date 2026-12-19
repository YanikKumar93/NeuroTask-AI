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
import { mergeAppSettings } from './indexedDbAdapter';
import type { StorageAdapter, StorageMeta, StorageState } from './types';

const KEYS = {
  tasks: 'pcc_v1_tasks',
  projects: 'pcc_v1_projects',
  categories: 'pcc_v1_categories',
  historyEvents: 'pcc_v1_history_events',
  notificationLogs: 'pcc_v2_notification_logs',
  dailyPlans: 'pcc_v3_daily_plans',
  dailyProductivityRecords: 'pcc_v4_daily_productivity_records',
  focusSessions: 'pcc_v5_focus_sessions',
  goals: 'pcc_v6_goals',
  settings: 'pcc_v1_settings',
  meta: 'pcc_v1_meta',
} as const;

function readJson<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    throw new Error(`Stored local data "${key}" is invalid JSON and was not overwritten.`, { cause: error });
  }
  const validShape = Array.isArray(fallback)
    ? Array.isArray(parsed)
    : fallback === null
      ? parsed === null || (typeof parsed === 'object' && !Array.isArray(parsed))
      : typeof parsed === typeof fallback;
  if (!validShape) throw new Error(`Stored local data "${key}" has an invalid shape and was not overwritten.`);
  return parsed as T;
}

function writeJson<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

export class LocalStorageAdapter implements StorageAdapter {
  readonly kind = 'localstorage' as const;

  async init(): Promise<void> {
    // Synchronous web storage; nothing async required.
  }

  async loadAll(defaultSettings: AppSettings): Promise<StorageState> {
    const storedSettings = readJson<Partial<AppSettings> | null>(KEYS.settings, null);
    return {
      tasks: readJson<Task[]>(KEYS.tasks, []),
      projects: readJson<Project[]>(KEYS.projects, []),
      categories: readJson<Category[]>(KEYS.categories, []),
      historyEvents: readJson<HistoryEvent[]>(KEYS.historyEvents, []),
      notificationLogs: readJson<NotificationLogEntry[]>(KEYS.notificationLogs, []),
      dailyPlans: readJson<DailyPlan[]>(KEYS.dailyPlans, []),
      dailyProductivityRecords: readJson<DailyProductivityRecord[]>(
        KEYS.dailyProductivityRecords,
        []
      ),
      focusSessions: readJson<FocusSessionRecord[]>(KEYS.focusSessions, []),
      goals: readJson<ProductivityGoal[]>(KEYS.goals, []),
      settings: mergeAppSettings(defaultSettings, storedSettings),
      meta: readJson<StorageMeta | null>(KEYS.meta, null),
    };
  }

  async saveTasks(tasks: Task[]): Promise<void> {
    writeJson(KEYS.tasks, tasks);
  }

  async saveProjects(projects: Project[]): Promise<void> {
    writeJson(KEYS.projects, projects);
  }

  async saveCategories(categories: Category[]): Promise<void> {
    writeJson(KEYS.categories, categories);
  }

  async saveHistoryEvents(events: HistoryEvent[]): Promise<void> {
    writeJson(KEYS.historyEvents, events);
  }

  async appendHistoryEvent(event: HistoryEvent): Promise<void> {
    const events = readJson<HistoryEvent[]>(KEYS.historyEvents, []);
    writeJson(KEYS.historyEvents, [event, ...events]);
  }

  async saveNotificationLogs(logs: NotificationLogEntry[]): Promise<void> {
    writeJson(KEYS.notificationLogs, logs);
  }

  async saveDailyPlans(plans: DailyPlan[]): Promise<void> {
    writeJson(KEYS.dailyPlans, plans);
  }

  async saveDailyProductivityRecords(records: DailyProductivityRecord[]): Promise<void> {
    writeJson(KEYS.dailyProductivityRecords, records);
  }

  async saveFocusSessions(sessions: FocusSessionRecord[]): Promise<void> {
    writeJson(KEYS.focusSessions, sessions);
  }

  async saveGoals(goals: ProductivityGoal[]): Promise<void> {
    writeJson(KEYS.goals, goals);
  }

  async saveSettings(settings: AppSettings): Promise<void> {
    writeJson(KEYS.settings, settings);
  }

  async saveMeta(meta: StorageMeta): Promise<void> {
    writeJson(KEYS.meta, meta);
  }

  async replaceSnapshot(snapshot: PersistedSnapshot, meta: StorageMeta): Promise<void> {
    await this.saveTasks(snapshot.tasks);
    await this.saveProjects(snapshot.projects);
    await this.saveCategories(snapshot.categories);
    await this.saveHistoryEvents(snapshot.historyEvents);
    await this.saveNotificationLogs(snapshot.notificationLogs ?? []);
    await this.saveDailyPlans(snapshot.dailyPlans ?? []);
    await this.saveDailyProductivityRecords(snapshot.dailyProductivityRecords ?? []);
    await this.saveFocusSessions(snapshot.focusSessions ?? []);
    await this.saveGoals(snapshot.goals ?? []);
    await this.saveSettings(snapshot.settings);
    await this.saveMeta(meta);
  }
}
