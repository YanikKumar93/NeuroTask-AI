import type {
  AppSettings,
  Category,
  DailyPlan,
  DailyProductivityRecord,
  FocusSessionRecord,
  HistoryEvent,
  NotificationLogEntry,
  PersistedSnapshot,
  ProductivityGoal,
  Project,
  Task,
} from '../types/domain';

export interface StorageMeta {
  id: 'app_meta';
  seeded: boolean;
  schemaVersion: number;
  lastUpdatedAt: string;
}

export interface StorageState {
  tasks: Task[];
  projects: Project[];
  categories: Category[];
  historyEvents: HistoryEvent[];
  notificationLogs: NotificationLogEntry[];
  dailyPlans: DailyPlan[];
  dailyProductivityRecords: DailyProductivityRecord[];
  focusSessions: FocusSessionRecord[];
  goals: ProductivityGoal[];
  settings: AppSettings;
  meta: StorageMeta | null;
}

export interface StorageAdapter {
  readonly kind: 'indexeddb' | 'localstorage' | 'supabase';
  init(): Promise<void>;
  loadAll(defaultSettings: AppSettings): Promise<StorageState>;
  saveTasks(tasks: Task[]): Promise<void>;
  saveProjects(projects: Project[]): Promise<void>;
  saveCategories(categories: Category[]): Promise<void>;
  saveHistoryEvents(events: HistoryEvent[]): Promise<void>;
  appendHistoryEvent(event: HistoryEvent): Promise<void>;
  saveNotificationLogs(logs: NotificationLogEntry[]): Promise<void>;
  saveDailyPlans(plans: DailyPlan[]): Promise<void>;
  saveDailyProductivityRecords(records: DailyProductivityRecord[]): Promise<void>;
  saveFocusSessions(sessions: FocusSessionRecord[]): Promise<void>;
  saveGoals(goals: ProductivityGoal[]): Promise<void>;
  saveSettings(settings: AppSettings): Promise<void>;
  saveMeta(meta: StorageMeta): Promise<void>;
  replaceSnapshot(snapshot: PersistedSnapshot, meta: StorageMeta): Promise<void>;
}
