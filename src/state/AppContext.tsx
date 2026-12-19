import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  evaluateAndDispatchNotifications,
  dispatchNotificationCandidate,
  getNotificationEnvironmentStatus,
  registerNotificationServiceWorker,
  requestDesktopPermission,
  sendTestNotification,
  type NotificationEnvironmentStatus,
  type CandidateNotification,
} from '../services/notificationEngine';
import { repository } from '../storage/repository';
import { DEFAULT_SETTINGS } from '../storage/seedData';
import type {
  AppPage,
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
  DailySummaryReport,
  DashboardStats,
  DeadlineOverviewBuckets,
  DeadlineRadarEntry,
  HistoryEvent,
  NotificationLogEntry,
  PersistedSnapshot,
  Project,
  ProjectCreateInput,
  ProjectUpdateInput,
  ProjectWithMetrics,
  RescheduleTaskPayload,
  Task,
  TaskCreateInput,
  TaskFilters,
  TaskUpdateInput,
} from '../types/domain';
import { getTodayDateString } from '../utils/date';
import {
  buildRadarEntries,
  computeDeadlineOverview,
  generateDailySummaryReport,
} from '../utils/deadlineRadar';
import { computeDashboardStats, computeProjectMetrics } from '../utils/metrics';

export const DEFAULT_TASK_FILTERS: TaskFilters = {
  search: '',
  priority: 'All',
  status: 'All',
  categoryId: 'All',
  projectId: 'All',
  onlyTodaysFocus: false,
  hideCompleted: false,
  onlyOverdue: false,
};

interface TaskModalState {
  open: boolean;
  editingTask: Task | null;
  defaults?: Partial<TaskCreateInput>;
}

interface ProjectModalState {
  open: boolean;
  editingProject: Project | null;
}

interface RescheduleModalState {
  open: boolean;
  task: Task | null;
  suggestedDate?: string | null;
}

interface AppContextValue {
  loading: boolean;
  error: string | null;
  storageKind: 'indexeddb' | 'localstorage' | 'supabase';
  tasks: Task[];
  projects: Project[];
  categories: Category[];
  historyEvents: HistoryEvent[];
  notificationLogs: NotificationLogEntry[];
  dailyPlans: DailyPlan[];
  dailyProductivityRecords: DailyProductivityRecord[];
  focusSessions: FocusSessionRecord[];
  goals: ProductivityGoal[];
  unreadNotificationCount: number;
  inAppToasts: NotificationLogEntry[];
  dismissToast: (id: string) => void;
  settings: AppSettings;
  stats: DashboardStats;
  projectsWithMetrics: ProjectWithMetrics[];

  radarEntries: DeadlineRadarEntry[];
  deadlineOverview: DeadlineOverviewBuckets;
  dailySummary: DailySummaryReport;

  notificationEnv: NotificationEnvironmentStatus;
  refreshNotificationEnv: () => void;
  requestNotificationPermission: () => Promise<NotificationPermission | 'unsupported'>;
  triggerTestNotification: () => Promise<NotificationLogEntry>;
  runNotificationCheck: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  clearNotificationLogs: () => Promise<void>;

  activePage: AppPage;
  setActivePage: (page: AppPage) => void;
  openFocusMode: (taskId?: string) => void;
  focusTaskId: string | null;
  selectedProjectId: string | null;
  setSelectedProjectId: (id: string | null) => void;

  selectedPlannerDate: string;
  setSelectedPlannerDate: (date: string) => void;

  taskFilters: TaskFilters;
  setTaskFilters: React.Dispatch<React.SetStateAction<TaskFilters>>;
  resetTaskFilters: () => void;

  selectedTaskId: string | null;
  openTaskDetail: (taskId: string) => void;
  closeTaskDetail: () => void;

  taskModal: TaskModalState;
  openCreateTaskModal: (defaults?: Partial<TaskCreateInput>) => void;
  openEditTaskModal: (task: Task) => void;
  closeTaskModal: () => void;

  rescheduleModal: RescheduleModalState;
  openRescheduleModal: (task: Task, suggestedDate?: string | null) => void;
  closeRescheduleModal: () => void;

  projectModal: ProjectModalState;
  openCreateProjectModal: () => void;
  openEditProjectModal: (project: Project) => void;
  closeProjectModal: () => void;

  categoryModalOpen: boolean;
  openCategoryModal: () => void;
  closeCategoryModal: () => void;

  createTask: (input: TaskCreateInput) => Promise<Task>;
  updateTask: (id: string, patch: TaskUpdateInput) => Promise<Task>;
  deleteTask: (id: string) => Promise<void>;
  toggleTaskCompletion: (id: string) => Promise<Task>;
  toggleTodaysFocus: (id: string) => Promise<Task>;
  rescheduleTask: (payload: RescheduleTaskPayload) => Promise<Task>;

  addTaskToDailyPlan: (dateStr: string, taskId: string) => Promise<void>;
  removeTaskFromDailyPlan: (dateStr: string, taskId: string) => Promise<void>;
  updateDailyPlanNotes: (dateStr: string, notes: string) => Promise<void>;
  addDailyGoal: (
    dateStr: string,
    goalInput: Omit<DailyGoalItem, 'id' | 'createdAt'>
  ) => Promise<void>;
  removeDailyGoal: (dateStr: string, goalId: string) => Promise<void>;
  saveDailyProductivityRecord: (dateStr: string) => Promise<DailyProductivityRecord>;
  addFocusSession: (session: FocusSessionRecord) => Promise<FocusSessionRecord>;
  notifyUser: (candidate: Omit<CandidateNotification, 'preferredChannel'>) => Promise<NotificationLogEntry>;
  createGoal: (input: GoalCreateInput) => Promise<ProductivityGoal>;
  updateGoal: (id: string, patch: GoalUpdateInput) => Promise<ProductivityGoal>;
  deleteGoal: (id: string) => Promise<void>;

  createCategory: (input: CategoryCreateInput) => Promise<Category>;
  updateCategory: (id: string, patch: CategoryUpdateInput) => Promise<Category>;
  deleteCategory: (id: string) => Promise<void>;

  createProject: (input: ProjectCreateInput) => Promise<Project>;
  updateProject: (id: string, patch: ProjectUpdateInput) => Promise<Project>;
  deleteProject: (id: string) => Promise<void>;

  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  exportSnapshot: () => Promise<PersistedSnapshot>;
  importSnapshot: (snapshot: PersistedSnapshot) => Promise<void>;
  resetToSampleData: () => Promise<void>;
  clearAllTasksAndProjects: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [storageKind, setStorageKind] = useState<'indexeddb' | 'localstorage' | 'supabase'>('indexeddb');

  const [tasks, setTasks] = useState<Task[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [historyEvents, setHistoryEvents] = useState<HistoryEvent[]>([]);
  const [notificationLogs, setNotificationLogs] = useState<NotificationLogEntry[]>([]);
  const [dailyPlans, setDailyPlans] = useState<DailyPlan[]>([]);
  const [dailyProductivityRecords, setDailyProductivityRecords] = useState<DailyProductivityRecord[]>([]);
  const [focusSessions, setFocusSessions] = useState<FocusSessionRecord[]>([]);
  const [goals, setGoals] = useState<ProductivityGoal[]>([]);
  const [inAppToasts, setInAppToasts] = useState<NotificationLogEntry[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [notificationEnv, setNotificationEnv] = useState<NotificationEnvironmentStatus>(() =>
    getNotificationEnvironmentStatus()
  );

  const [clockTick, setClockTick] = useState(() => Date.now());

  const [activePage, setActivePage] = useState<AppPage>('dashboard');
  const [focusTaskId, setFocusTaskId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedPlannerDate, setSelectedPlannerDate] = useState<string>(() =>
    getTodayDateString()
  );
  const [taskFilters, setTaskFilters] = useState<TaskFilters>(DEFAULT_TASK_FILTERS);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const openFocusMode = useCallback((taskId?: string) => {
    setFocusTaskId(taskId ?? null);
    setSelectedTaskId(null);
    setActivePage('focus');
  }, []);

  const [taskModal, setTaskModal] = useState<TaskModalState>({
    open: false,
    editingTask: null,
  });
  const [rescheduleModal, setRescheduleModal] = useState<RescheduleModalState>({
    open: false,
    task: null,
  });
  const [projectModal, setProjectModal] = useState<ProjectModalState>({
    open: false,
    editingProject: null,
  });
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const syncFromRepo = useCallback(() => {
    const snap = repository.getSnapshot();
    setTasks(snap.tasks);
    setProjects(snap.projects);
    setCategories(snap.categories);
    setHistoryEvents(snap.historyEvents);
    setNotificationLogs(snap.notificationLogs);
    setDailyPlans(snap.dailyPlans);
    setDailyProductivityRecords(snap.dailyProductivityRecords ?? []);
    setFocusSessions(snap.focusSessions ?? []);
    setGoals(snap.goals ?? []);
    setSettings(snap.settings);
    setStorageKind(repository.getStorageKind());
  }, []);

  const refreshNotificationEnv = useCallback(() => {
    setNotificationEnv(getNotificationEnvironmentStatus());
  }, []);

  const pushToast = useCallback((entry: NotificationLogEntry) => {
    setInAppToasts((prev) => {
      if (prev.some((t) => t.id === entry.id)) return prev;
      return [entry, ...prev].slice(0, 4);
    });
  }, []);

  const dismissToast = useCallback((id: string) => {
    setInAppToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const persistNotificationLog = useCallback(
    async (entry: Omit<NotificationLogEntry, 'id'>) => {
      const saved = await repository.appendNotificationLog(entry);
      syncFromRepo();
      return saved;
    },
    [syncFromRepo]
  );

  const notifyUser = useCallback(
    async (candidate: Omit<CandidateNotification, 'preferredChannel'>) => {
      const currentSettings = repository.getSnapshot().settings;
      return dispatchNotificationCandidate({
        ...candidate,
        preferredChannel: currentSettings.notifications.enabled
          ? currentSettings.notifications.defaultReminderChannel
          : 'in-app',
      }, currentSettings, pushToast, persistNotificationLog, (taskId) => setSelectedTaskId(taskId));
    },
    [persistNotificationLog, pushToast]
  );

  const runNotificationCheckRef = useRef<() => Promise<void>>(async () => {});

  const runNotificationCheck = useCallback(async () => {
    if (loading) return;
    const snap = repository.getSnapshot();
    await evaluateAndDispatchNotifications({
      tasks: snap.tasks,
      dailyPlans: snap.dailyPlans,
      settings: snap.settings,
      existingLogs: snap.notificationLogs,
      onInAppToast: pushToast,
      onPersistLog: persistNotificationLog,
      onOpenTask: (taskId) => setSelectedTaskId(taskId),
      now: new Date(),
    });
  }, [loading, persistNotificationLog, pushToast]);

  runNotificationCheckRef.current = runNotificationCheck;

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await repository.initialize();
        await registerNotificationServiceWorker();
        if (!active) return;
        syncFromRepo();
        refreshNotificationEnv();

        const params = new URLSearchParams(window.location.search);
        const taskIdParam = params.get('taskId');
        if (taskIdParam) {
          setSelectedTaskId(taskIdParam);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to initialize storage.');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshNotificationEnv, syncFromRepo]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'OPEN_TASK' && data.taskId) {
        setSelectedTaskId(String(data.taskId));
      } else if (data.type === 'SW_TRIGGER_REMINDER_CHECK') {
        void runNotificationCheckRef.current();
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, []);

  useEffect(() => {
    if (loading) return;
    void runNotificationCheckRef.current();

    const intervalId = window.setInterval(() => {
      setClockTick(Date.now());
      void runNotificationCheckRef.current();
    }, 20000);

    const handleWake = () => {
      if (document.visibilityState === 'visible') {
        setClockTick(Date.now());
        void runNotificationCheckRef.current();
      }
    };

    document.addEventListener('visibilitychange', handleWake);
    window.addEventListener('focus', handleWake);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleWake);
      window.removeEventListener('focus', handleWake);
    };
  }, [loading]);

  useEffect(() => {
    if (loading) return;
    void runNotificationCheckRef.current();
  }, [loading, tasks, settings.notifications]);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      const isDark = settings.theme === 'dark' || (settings.theme === 'system' && media.matches);
      root.classList.toggle('dark', isDark);
    };
    applyTheme();
    root.dataset.accent = settings.accentColor;
    root.style.setProperty('--pcc-accent', {
      indigo: '#6D28D9',
      blue: '#2563EB',
      teal: '#38BDF8',
      rose: '#8B5CF6',
      amber: '#3B82F6',
    }[settings.accentColor]);
    if (settings.theme === 'system') {
      media.addEventListener('change', applyTheme);
      return () => media.removeEventListener('change', applyTheme);
    }
    return () => {};
  }, [settings.theme, settings.accentColor]);

  const nowDate = useMemo(() => new Date(clockTick), [clockTick]);

  const stats = useMemo(() => computeDashboardStats(tasks, nowDate), [tasks, nowDate]);

  const projectsWithMetrics = useMemo(
    () => projects.map((p) => computeProjectMetrics(p, tasks, nowDate)),
    [projects, tasks, nowDate]
  );

  const radarEntries = useMemo(
    () => buildRadarEntries(tasks, settings.radarRules, nowDate),
    [tasks, settings.radarRules, nowDate]
  );

  const deadlineOverview = useMemo(
    () => computeDeadlineOverview(radarEntries, nowDate),
    [radarEntries, nowDate]
  );

  const dailySummary = useMemo(
    () => generateDailySummaryReport(tasks, settings.radarRules, nowDate),
    [tasks, settings.radarRules, nowDate]
  );

  const unreadNotificationCount = useMemo(
    () => notificationLogs.filter((n) => !n.read).length,
    [notificationLogs]
  );

  const resetTaskFilters = useCallback(() => {
    setTaskFilters(DEFAULT_TASK_FILTERS);
  }, []);

  const openTaskDetail = useCallback((taskId: string) => setSelectedTaskId(taskId), []);
  const closeTaskDetail = useCallback(() => setSelectedTaskId(null), []);

  const openCreateTaskModal = useCallback((defaults?: Partial<TaskCreateInput>) => {
    const savedDefaults: Partial<TaskCreateInput> = {
      categoryId: settings.tasks.defaultCategoryId ?? undefined,
      estimatedDurationMinutes: settings.workload.defaultEstimatedDurationMinutes,
      ...(settings.tasks.defaultReminderEnabled
        ? {
          reminders: [{
            id: `default-${Date.now().toString(36)}`,
            kind: 'preset' as const,
            offsetMinutes: settings.notifications.defaultReminderOffsetMinutes,
            customDateTime: null,
            channel: settings.notifications.defaultReminderChannel,
            enabled: true,
          }],
        }
        : {}),
      ...defaults,
    };
    setTaskModal({ open: true, editingTask: null, defaults: savedDefaults });
  }, [settings.tasks, settings.workload.defaultEstimatedDurationMinutes, settings.notifications]);

  const openEditTaskModal = useCallback((task: Task) => {
    setTaskModal({ open: true, editingTask: task });
  }, []);

  const closeTaskModal = useCallback(() => {
    setTaskModal({ open: false, editingTask: null });
  }, []);

  const openRescheduleModal = useCallback((task: Task, suggestedDate?: string | null) => {
    setRescheduleModal({ open: true, task, suggestedDate });
  }, []);

  const closeRescheduleModal = useCallback(() => {
    setRescheduleModal({ open: false, task: null });
  }, []);

  const openCreateProjectModal = useCallback(() => {
    setProjectModal({ open: true, editingProject: null });
  }, []);

  const openEditProjectModal = useCallback((project: Project) => {
    setProjectModal({ open: true, editingProject: project });
  }, []);

  const closeProjectModal = useCallback(() => {
    setProjectModal({ open: false, editingProject: null });
  }, []);

  const openCategoryModal = useCallback(() => setCategoryModalOpen(true), []);
  const closeCategoryModal = useCallback(() => setCategoryModalOpen(false), []);

  const requestNotificationPermission = useCallback(async () => {
    const res = await requestDesktopPermission();
    refreshNotificationEnv();
    return res;
  }, [refreshNotificationEnv]);

  const triggerTestNotification = useCallback(async () => {
    const res = await sendTestNotification({
      settings: repository.getSnapshot().settings,
      onInAppToast: pushToast,
      onPersistLog: persistNotificationLog,
      onOpenTask: (taskId) => setSelectedTaskId(taskId),
    });
    refreshNotificationEnv();
    return res;
  }, [persistNotificationLog, pushToast, refreshNotificationEnv]);

  const markNotificationRead = useCallback(
    async (id: string) => {
      await repository.markNotificationRead(id);
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const markAllNotificationsRead = useCallback(async () => {
    await repository.markAllNotificationsRead();
    syncFromRepo();
  }, [syncFromRepo]);

  const clearNotificationLogs = useCallback(async () => {
    await repository.clearNotificationLogs();
    syncFromRepo();
  }, [syncFromRepo]);

  const createTask = useCallback(
    async (input: TaskCreateInput) => {
      const created = await repository.createTask(input);
      syncFromRepo();
      return created;
    },
    [syncFromRepo]
  );

  const updateTask = useCallback(
    async (id: string, patch: TaskUpdateInput) => {
      const updated = await repository.updateTask(id, patch);
      syncFromRepo();
      return updated;
    },
    [syncFromRepo]
  );

  const deleteTask = useCallback(
    async (id: string) => {
      await repository.deleteTask(id);
      setSelectedTaskId((prev) => (prev === id ? null : prev));
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const toggleTaskCompletion = useCallback(
    async (id: string) => {
      const updated = await repository.toggleTaskCompletion(id);
      syncFromRepo();
      return updated;
    },
    [syncFromRepo]
  );

  const toggleTodaysFocus = useCallback(
    async (id: string) => {
      const updated = await repository.toggleTodaysFocus(id);
      syncFromRepo();
      return updated;
    },
    [syncFromRepo]
  );

  const rescheduleTask = useCallback(
    async (payload: RescheduleTaskPayload) => {
      const updated = await repository.rescheduleTask(payload);
      syncFromRepo();
      return updated;
    },
    [syncFromRepo]
  );

  const addTaskToDailyPlan = useCallback(
    async (dateStr: string, taskId: string) => {
      await repository.addTaskToDailyPlan(dateStr, taskId);
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const removeTaskFromDailyPlan = useCallback(
    async (dateStr: string, taskId: string) => {
      await repository.removeTaskFromDailyPlan(dateStr, taskId);
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const updateDailyPlanNotes = useCallback(
    async (dateStr: string, notes: string) => {
      await repository.updateDailyPlanNotes(dateStr, notes);
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const addDailyGoal = useCallback(
    async (dateStr: string, goalInput: Omit<DailyGoalItem, 'id' | 'createdAt'>) => {
      await repository.addDailyGoal(dateStr, goalInput);
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const removeDailyGoal = useCallback(
    async (dateStr: string, goalId: string) => {
      await repository.removeDailyGoal(dateStr, goalId);
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const saveDailyProductivityRecord = useCallback(
    async (dateStr: string) => {
      const record = await repository.saveDailyProductivityRecord(dateStr);
      syncFromRepo();
      return record;
    },
    [syncFromRepo]
  );

  const addFocusSession = useCallback(async (session: FocusSessionRecord) => {
    const saved = await repository.addFocusSession(session);
    syncFromRepo();
    return saved;
  }, [syncFromRepo]);

  const createGoal = useCallback(async (input: GoalCreateInput) => {
    const goal = await repository.createGoal(input);
    syncFromRepo();
    return goal;
  }, [syncFromRepo]);

  const updateGoal = useCallback(async (id: string, patch: GoalUpdateInput) => {
    const goal = await repository.updateGoal(id, patch);
    syncFromRepo();
    return goal;
  }, [syncFromRepo]);

  const deleteGoal = useCallback(async (id: string) => {
    await repository.deleteGoal(id);
    syncFromRepo();
  }, [syncFromRepo]);

  const createCategory = useCallback(
    async (input: CategoryCreateInput) => {
      const created = await repository.createCategory(input);
      syncFromRepo();
      return created;
    },
    [syncFromRepo]
  );

  const updateCategory = useCallback(
    async (id: string, patch: CategoryUpdateInput) => {
      const updated = await repository.updateCategory(id, patch);
      syncFromRepo();
      return updated;
    },
    [syncFromRepo]
  );

  const deleteCategory = useCallback(
    async (id: string) => {
      await repository.deleteCategory(id);
      const savedSettings = repository.getSnapshot().settings;
      if (savedSettings.tasks.defaultCategoryId === id) {
        await repository.updateSettings({
          tasks: { ...savedSettings.tasks, defaultCategoryId: null },
        });
      }
      setTaskFilters((prev) =>
        prev.categoryId === id ? { ...prev, categoryId: 'All' } : prev
      );
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const createProject = useCallback(
    async (input: ProjectCreateInput) => {
      const created = await repository.createProject(input);
      syncFromRepo();
      return created;
    },
    [syncFromRepo]
  );

  const updateProject = useCallback(
    async (id: string, patch: ProjectUpdateInput) => {
      const updated = await repository.updateProject(id, patch);
      syncFromRepo();
      return updated;
    },
    [syncFromRepo]
  );

  const deleteProject = useCallback(
    async (id: string) => {
      await repository.deleteProject(id);
      setSelectedProjectId((prev) => (prev === id ? null : prev));
      setTaskFilters((prev) =>
        prev.projectId === id ? { ...prev, projectId: 'All' } : prev
      );
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      await repository.updateSettings(patch);
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const exportSnapshot = useCallback(() => repository.exportSnapshot(), []);

  const importSnapshot = useCallback(
    async (snapshot: PersistedSnapshot) => {
      await repository.importSnapshot(snapshot);
      setSelectedTaskId(null);
      setSelectedProjectId(null);
      syncFromRepo();
    },
    [syncFromRepo]
  );

  const resetToSampleData = useCallback(async () => {
    await repository.resetToSampleData();
    setSelectedTaskId(null);
    setSelectedProjectId(null);
    syncFromRepo();
  }, [syncFromRepo]);

  const clearAllTasksAndProjects = useCallback(async () => {
    await repository.clearAllTasksAndProjects();
    setSelectedTaskId(null);
    setSelectedProjectId(null);
    syncFromRepo();
  }, [syncFromRepo]);

  const value: AppContextValue = {
    loading,
    error,
    storageKind,
    tasks,
    projects,
    categories,
    historyEvents,
    notificationLogs,
    dailyPlans,
    dailyProductivityRecords,
    focusSessions,
    goals,
    unreadNotificationCount,
    inAppToasts,
    dismissToast,
    settings,
    stats,
    projectsWithMetrics,
    radarEntries,
    deadlineOverview,
    dailySummary,
    notificationEnv,
    refreshNotificationEnv,
    requestNotificationPermission,
    triggerTestNotification,
    runNotificationCheck,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotificationLogs,
    activePage,
    setActivePage,
    openFocusMode,
    focusTaskId,
    selectedProjectId,
    setSelectedProjectId,
    selectedPlannerDate,
    setSelectedPlannerDate,
    taskFilters,
    setTaskFilters,
    resetTaskFilters,
    selectedTaskId,
    openTaskDetail,
    closeTaskDetail,
    taskModal,
    openCreateTaskModal,
    openEditTaskModal,
    closeTaskModal,
    rescheduleModal,
    openRescheduleModal,
    closeRescheduleModal,
    projectModal,
    openCreateProjectModal,
    openEditProjectModal,
    closeProjectModal,
    categoryModalOpen,
    openCategoryModal,
    closeCategoryModal,
    createTask,
    updateTask,
    deleteTask,
    toggleTaskCompletion,
    toggleTodaysFocus,
    rescheduleTask,
    addTaskToDailyPlan,
    removeTaskFromDailyPlan,
    updateDailyPlanNotes,
    addDailyGoal,
    removeDailyGoal,
    saveDailyProductivityRecord,
    addFocusSession,
    notifyUser,
    createGoal,
    updateGoal,
    deleteGoal,
    createCategory,
    updateCategory,
    deleteCategory,
    createProject,
    updateProject,
    deleteProject,
    updateSettings,
    exportSnapshot,
    importSnapshot,
    resetToSampleData,
    clearAllTasksAndProjects,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within AppProvider');
  }
  return ctx;
}
