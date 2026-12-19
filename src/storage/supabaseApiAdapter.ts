import { getAccessToken } from '../auth/supabaseClient';
import { mergeAppSettings } from './indexedDbAdapter';
import type { StorageAdapter, StorageMeta, StorageState } from './types';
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

const viteEnv = import.meta.env ?? {};
const API_BASE_URL = (viteEnv.VITE_API_URL?.trim() || '/api').replace(/\/+$/, '');

interface CollectionResult<T> {
  items: T[];
}

async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new Error('Your session expired. Sign in again to sync your data.');

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => null) as { error?: string; message?: string } | null;
  if (!response.ok) {
    throw new Error(result?.message || result?.error || `The server returned HTTP ${response.status}.`);
  }
  return result as T;
}

export class SupabaseApiAdapter implements StorageAdapter {
  readonly kind = 'supabase' as const;

  async init(): Promise<void> {
    await request<{ userId: string }>('/session');
  }

  private async collection<T>(resource: string): Promise<T[]> {
    const result = await request<CollectionResult<T>>(`/${resource}`);
    return result.items;
  }

  private async replace<T>(resource: string, items: T[]): Promise<void> {
    await request(`/${resource}`, 'PUT', { items });
  }

  async loadAll(defaultSettings: AppSettings): Promise<StorageState> {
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
      preferences,
    ] = await Promise.all([
      this.collection<Task>('tasks'),
      this.collection<Project>('projects'),
      this.collection<Category>('categories'),
      this.collection<HistoryEvent>('history'),
      this.collection<NotificationLogEntry>('notifications'),
      this.collection<DailyPlan>('schedules'),
      this.collection<DailyProductivityRecord>('daily-records'),
      this.collection<FocusSessionRecord>('focus-sessions'),
      this.collection<ProductivityGoal>('goals'),
      request<CollectionResult<{ id: string; value: unknown }>>('/preferences'),
    ]);

    const settingsValue = preferences.items.find((item) => item.id === 'app_settings')?.value;
    const meta = preferences.items.find((item) => item.id === 'app_meta')?.value as StorageMeta | undefined;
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
      settings: mergeAppSettings(defaultSettings, settingsValue as Partial<AppSettings> | undefined),
      meta: meta ?? null,
    };
  }

  async saveTasks(tasks: Task[]): Promise<void> { await this.replace('tasks', tasks); }
  async saveProjects(projects: Project[]): Promise<void> { await this.replace('projects', projects); }
  async saveCategories(categories: Category[]): Promise<void> { await this.replace('categories', categories); }
  async saveHistoryEvents(events: HistoryEvent[]): Promise<void> { await this.replace('history', events); }

  async appendHistoryEvent(event: HistoryEvent): Promise<void> {
    await request('/history', 'POST', { item: event });
  }

  async saveNotificationLogs(logs: NotificationLogEntry[]): Promise<void> {
    await this.replace('notifications', logs);
  }
  async saveDailyPlans(plans: DailyPlan[]): Promise<void> { await this.replace('schedules', plans); }
  async saveDailyProductivityRecords(records: DailyProductivityRecord[]): Promise<void> {
    await this.replace('daily-records', records);
  }
  async saveFocusSessions(sessions: FocusSessionRecord[]): Promise<void> {
    await this.replace('focus-sessions', sessions);
  }
  async saveGoals(goals: ProductivityGoal[]): Promise<void> { await this.replace('goals', goals); }

  async saveSettings(settings: AppSettings): Promise<void> {
    await request('/preferences/app_settings', 'PUT', { value: settings });
  }

  async saveMeta(meta: StorageMeta): Promise<void> {
    await request('/preferences/app_meta', 'PUT', { value: meta });
  }

  async replaceSnapshot(snapshot: PersistedSnapshot, meta: StorageMeta): Promise<void> {
    await this.saveProjects(snapshot.projects);
    await this.saveCategories(snapshot.categories);
    await this.saveGoals(snapshot.goals ?? []);
    await this.saveTasks(snapshot.tasks);
    await this.saveHistoryEvents(snapshot.historyEvents);
    await this.saveNotificationLogs(snapshot.notificationLogs ?? []);
    await this.saveDailyPlans(snapshot.dailyPlans ?? []);
    await this.saveDailyProductivityRecords(snapshot.dailyProductivityRecords ?? []);
    await this.saveFocusSessions(snapshot.focusSessions ?? []);
    await this.saveSettings(snapshot.settings);
    await this.saveMeta(meta);
  }
}
