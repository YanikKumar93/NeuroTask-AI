export type Priority = 'Low' | 'Medium' | 'High' | 'Critical';

export type TaskStatus = 'Not Started' | 'In Progress' | 'Completed' | 'On Hold';

export type ProjectStatus = 'Not Started' | 'In Progress' | 'Completed' | 'On Hold';

export type ReminderChannel = 'none' | 'in-app' | 'desktop' | 'both';

export type ReminderPresetMinutes = 5 | 15 | 30 | 60 | 180 | 1440;

export interface TaskReminderItem {
  id: string;
  kind: 'preset' | 'custom';
  offsetMinutes: number | null;
  customDateTime: string | null;
  channel: 'in-app' | 'desktop' | 'both';
  enabled: boolean;
}

export interface GoalMilestone {
  id: string;
  title: string;
  dueDate: string | null;
  completedAt: string | null;
}

export interface ProductivityGoal {
  id: string;
  title: string;
  description: string;
  targetDate: string | null;
  milestones: GoalMilestone[];
  createdAt: string;
  updatedAt: string;
}

export type GoalCreateInput = Omit<ProductivityGoal, 'id' | 'createdAt' | 'updatedAt'>;
export type GoalUpdateInput = Partial<GoalCreateInput>;

/** Legacy Phase 1 single-reminder shape kept optional for backward-compatible migration. */
export interface ReminderConfig {
  enabled: boolean;
  offsetMinutes: number | null;
  customDateTime: string | null;
  channel: ReminderChannel;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  categoryId: string | null;
  projectId: string | null;
  priority: Priority;
  status: TaskStatus;
  createdAt: string;
  updatedAt: string;
  startDate: string | null;
  plannedDate: string | null;
  deadlineDate: string | null;
  deadlineTime: string | null;
  estimatedDurationMinutes: number | null;
  actualDurationMinutes: number | null;
  reminder: ReminderConfig;
  reminders: TaskReminderItem[];
  notes: string;
  tags: string[];
  isTodaysFocus: boolean;
  completedAt: string | null;
  dependsOnTaskIds?: string[];
  goalId?: string | null;
}

export type TaskCreateInput = Omit<
  Task,
  'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'reminder' | 'plannedDate'
> & {
  plannedDate?: string | null;
  completedAt?: string | null;
  reminder?: ReminderConfig;
};

export type TaskUpdateInput = Partial<Omit<Task, 'id' | 'createdAt'>>;

export interface Category {
  id: string;
  name: string;
  color: string;
  createdAt: string;
  updatedAt: string;
}

export type CategoryCreateInput = Omit<Category, 'id' | 'createdAt' | 'updatedAt'>;
export type CategoryUpdateInput = Partial<Omit<Category, 'id' | 'createdAt'>>;

export interface Project {
  id: string;
  name: string;
  description: string;
  startDate: string | null;
  deadline: string | null;
  priority: Priority;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}

export type ProjectCreateInput = Omit<Project, 'id' | 'createdAt' | 'updatedAt'>;
export type ProjectUpdateInput = Partial<Omit<Project, 'id' | 'createdAt'>>;

export interface ProjectWithMetrics extends Project {
  totalTasks: number;
  completedTasks: number;
  inProgressTasks: number;
  pendingTasks: number;
  overdueTasks: number;
  progressPercentage: number;
}

export type HistoryEventType =
  | 'task_created'
  | 'task_started'
  | 'task_status_changed'
  | 'task_updated'
  | 'task_priority_changed'
  | 'task_deadline_changed'
  | 'task_description_updated'
  | 'task_project_changed'
  | 'task_category_changed'
  | 'task_completed'
  | 'task_reopened'
  | 'task_deleted'
  | 'task_rescheduled'
  | 'focus_added'
  | 'focus_removed'
  | 'daily_plan_updated'
  | 'daily_goal_updated'
  | 'daily_goal_achieved'
  | 'project_created'
  | 'project_updated'
  | 'project_deleted'
  | 'category_created'
  | 'category_updated'
  | 'category_deleted'
  | 'task_dependency_changed'
  | 'goal_created'
  | 'goal_updated'
  | 'goal_deleted'
  | 'goal_milestone_updated';

export interface HistoricalTaskSnapshot {
  id: string;
  title: string;
  description: string;
  priority: Priority;
  status: TaskStatus;
  categoryId: string | null;
  categoryName: string | null;
  projectId: string | null;
  projectName: string | null;
  plannedDate: string | null;
  deadlineDate: string | null;
  deadlineTime: string | null;
  estimatedDurationMinutes: number | null;
  actualDurationMinutes: number | null;
  isTodaysFocus: boolean;
  completedAt: string | null;
  createdAt: string;
  dependsOnTaskIds?: string[];
  goalId?: string | null;
}

export interface HistoryEvent {
  id: string;
  timestamp: string;
  type: HistoryEventType;
  entityType: 'task' | 'project' | 'category' | 'daily_plan' | 'goal';
  entityId: string;
  entityTitle: string;
  previousValue?: string | number | boolean | null;
  newValue?: string | number | boolean | null;
  taskSnapshot?: HistoricalTaskSnapshot;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface DashboardStats {
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  inProgressTasks: number;
  overdueTasks: number;
  todaysTasks: number;
  todaysFocusCount: number;
  completionPercentage: number;
}

export type AppPage =
  | 'dashboard'
  | 'radar'
  | 'tasks'
  | 'projects'
  | 'calendar'
  | 'planner'
  | 'assistant'
  | 'analytics'
  | 'history'
  | 'focus'
  | 'goals'
  | 'settings';

export type TaskSortField =
  | 'deadline'
  | 'priority'
  | 'createdAt'
  | 'title'
  | 'status'
  | 'estimatedDuration';

export type SortDirection = 'asc' | 'desc';

export interface TaskFilters {
  search: string;
  priority: Priority | 'All';
  status: TaskStatus | 'All';
  categoryId: string | 'All' | 'Uncategorized';
  projectId: string | 'All' | 'Unassigned';
  onlyTodaysFocus: boolean;
  hideCompleted: boolean;
  onlyOverdue: boolean;
}

// ---- Phase 2: Deadline Radar & Notification Types ----

export type DeadlineClassification =
  | 'Overdue'
  | 'Critical'
  | 'At Risk'
  | 'On Track'
  | 'Completed';

export interface DeadlineRadarRules {
  criticalHoursThreshold: number;
  atRiskHoursThreshold: number;
  criticalPriorityWindowHours: number;
  highPriorityAtRiskHours: number;
  factorEstimatedDuration: boolean;
  elevateTodaysFocusRisk: boolean;
}

export interface DeadlineRadarEntry {
  task: Task;
  classification: DeadlineClassification;
  reasons: string[];
  deadlineDateObj: Date | null;
  remainingMinutes: number | null;
}

export interface DeadlineOverviewBuckets {
  dueToday: DeadlineRadarEntry[];
  dueTomorrow: DeadlineRadarEntry[];
  dueWithin3Days: DeadlineRadarEntry[];
  dueWithin7Days: DeadlineRadarEntry[];
  overdue: DeadlineRadarEntry[];
  critical: DeadlineRadarEntry[];
  approaching: DeadlineRadarEntry[];
}

export type NotificationCategoryType =
  | 'task_reminder'
  | 'scheduled_task_reminder'
  | 'focus_session_completed'
  | 'workload_warning'
  | 'daily_morning_summary'
  | 'upcoming_deadlines_summary'
  | 'overdue_reminder'
  | 'eod_summary'
  | 'test';

export interface NotificationSettings {
  enabled: boolean;
  defaultReminderOffsetMinutes: ReminderPresetMinutes;
  defaultReminderChannel: 'in-app' | 'desktop' | 'both';
  duplicatePrevention: boolean;
  quietHours: {
    enabled: boolean;
    startTime: string;
    endTime: string;
    allowCriticalDuringQuietHours: boolean;
  };
  types: {
    taskReminders: boolean;
    scheduledTaskReminders: boolean;
    dailyMorningSummary: boolean;
    morningSummaryTime: string;
    upcomingDeadlinesSummary: boolean;
    upcomingSummaryTime: string;
    overdueReminders: boolean;
    workloadWarnings: boolean;
    endOfDaySummary: boolean;
    endOfDaySummaryTime: string;
  };
}

export type NotificationDeliveryStatus =
  | 'delivered'
  | 'in-app-only'
  | 'suppressed-quiet-hours'
  | 'failed';

export interface NotificationLogEntry {
  id: string;
  dedupeKey: string;
  timestamp: string;
  type: NotificationCategoryType;
  taskId: string | null;
  title: string;
  body: string;
  priority: Priority | null;
  status: NotificationDeliveryStatus;
  channelUsed: 'service-worker' | 'notification-api' | 'in-app' | 'none';
  read: boolean;
  errorMessage?: string;
}

export interface DailySummaryReport {
  generatedAt: string;
  dateLabel: string;
  todaysTasks: Task[];
  criticalTasks: DeadlineRadarEntry[];
  approachingTasks: DeadlineRadarEntry[];
  overdueTasks: DeadlineRadarEntry[];
  todaysEstimatedMinutes: number;
}

// ---- Phase 3: Daily Planner, Calendar, Workload & Daily Goals ----

export type DailyGoalType = 'complete_count' | 'complete_tasks' | 'complete_priority';

export interface DailyGoalItem {
  id: string;
  type: DailyGoalType;
  title: string;
  targetCount?: number;
  targetTaskIds?: string[];
  targetPriority?: Priority;
  createdAt: string;
}

export interface DailyGoalProgress {
  goal: DailyGoalItem;
  current: number;
  target: number;
  percentage: number;
  achieved: boolean;
}

export interface DailyPlan {
  date: string; // YYYY-MM-DD
  taskIds: string[];
  goals: DailyGoalItem[];
  notes: string;
  updatedAt: string;
}

export interface DailyProductivityRecord {
  date: string;
  createdAt: string;
  plannedTasks: HistoricalTaskSnapshot[];
  completedTasks: HistoricalTaskSnapshot[];
  pendingTasks: HistoricalTaskSnapshot[];
  carriedForwardTasks: HistoricalTaskSnapshot[];
  completedBeforeDeadline: number;
  completedAfterDeadline: number;
  goals: DailyGoalItem[];
  goalProgress: Array<{ goalId: string; current: number; target: number; achieved: boolean }>;
  focusSessionsCompleted: number | null;
  focusSessionsMinutes: number | null;
  estimatedWorkloadMinutes: number;
  actualTrackedMinutes: number | null;
  completionPercentage: number;
  notes: string;
}

export type WorkloadClassification = 'Light' | 'Moderate' | 'Heavy' | 'Overloaded';

export interface WorkloadSettings {
  dailyCapacityMinutes: number;
  lightMaxRatio: number;
  moderateMaxRatio: number;
  heavyMaxRatio: number;
  unestimatedFallbackMinutes: number;
  defaultEstimatedDurationMinutes: number;
  workingDays: number[];
  workingHoursStart: string;
  workingHoursEnd: string;
}

export type DashboardWidgetId =
  | 'welcome'
  | 'metrics'
  | 'analytics'
  | 'planner'
  | 'radar'
  | 'focus-upcoming'
  | 'projects';

export type AccentColor = 'indigo' | 'blue' | 'teal' | 'rose' | 'amber';

export interface DashboardSettings {
  order: DashboardWidgetId[];
  hiddenWidgets: DashboardWidgetId[];
}

export interface TaskPreferences {
  defaultTaskView: 'comfortable' | 'compact';
  defaultCategoryId: string | null;
  defaultReminderEnabled: boolean;
  displayPriority: boolean;
  displayDeadlineTime: boolean;
  priorityOrder: Priority[];
}

export interface PlannerPreferences {
  preferredPlannerView: 'day' | 'week';
  defaultCalendarView: 'month' | 'week' | 'day' | 'deadlines' | 'workload';
  weekStartDay: number;
  dailyGoalTarget: number;
}

export interface FocusPreferences {
  sessionLengthMinutes: number;
  dailyTargetMinutes: number;
  breakLengthMinutes: number;
}

export interface FocusSessionRecord {
  id: string;
  startedAt: string;
  completedAt: string;
  durationMinutes: number;
  taskId: string | null;
  taskTitle: string | null;
  projectId: string | null;
}

export interface DayWorkloadSummary {
  date: string;
  tasks: Task[];
  plannedTasks: Task[];
  dueTasks: Task[];
  activeTasks: Task[];
  completedTasks: Task[];
  activeEstimatedMinutes: number;
  completedMinutes: number;
  totalEstimatedMinutes: number;
  capacityMinutes: number;
  utilizationRatio: number;
  utilizationPercentage: number;
  classification: WorkloadClassification;
  criticalCount: number;
  highPriorityCount: number;
  deadlineCount: number;
  advisories: string[];
}

export interface RescheduleTaskPayload {
  taskId: string;
  newPlannedDate: string | null;
  updateDeadline: boolean;
  newDeadlineDate?: string | null;
  newDeadlineTime?: string | null;
  reason?: string;
}

export interface AppSettings {
  theme: 'light' | 'dark' | 'system';
  accentColor: AccentColor;
  sidebarCollapsed: boolean;
  showCompletedInFocus: boolean;
  defaultSortField: TaskSortField;
  defaultSortDirection: SortDirection;
  radarRules: DeadlineRadarRules;
  notifications: NotificationSettings;
  workload: WorkloadSettings;
  dashboard: DashboardSettings;
  tasks: TaskPreferences;
  planner: PlannerPreferences;
  focus: FocusPreferences;
}

export interface PersistedSnapshot {
  version: number;
  exportedAt?: string;
  tasks: Task[];
  projects: Project[];
  categories: Category[];
  historyEvents: HistoryEvent[];
  notificationLogs: NotificationLogEntry[];
  dailyPlans: DailyPlan[];
  dailyProductivityRecords?: DailyProductivityRecord[];
  focusSessions?: FocusSessionRecord[];
  goals?: ProductivityGoal[];
  settings: AppSettings;
}
