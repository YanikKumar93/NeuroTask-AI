import type {
  DailyGoalItem,
  DailyGoalProgress,
  DailyPlan,
  DayWorkloadSummary,
  Task,
  WorkloadClassification,
  WorkloadSettings,
} from '../types/domain';
import { addDaysToDateString, formatDuration } from './date';

export const DEFAULT_WORKLOAD_SETTINGS: WorkloadSettings = {
  dailyCapacityMinutes: 240, // 4 hours default sustainable daily deep-work capacity
  lightMaxRatio: 0.5,
  moderateMaxRatio: 0.85,
  heavyMaxRatio: 1.05,
  unestimatedFallbackMinutes: 30,
  defaultEstimatedDurationMinutes: 30,
  workingDays: [1, 2, 3, 4, 5],
  workingHoursStart: '09:00',
  workingHoursEnd: '17:00',
};

/**
 * Returns all tasks associated with a calendar date (planned via task.plannedDate or dailyPlan.taskIds, or due on dateStr).
 */
export function getTasksForDate(
  dateStr: string,
  tasks: Task[],
  dailyPlans: DailyPlan[]
): {
  allDayTasks: Task[];
  plannedTasks: Task[];
  dueTasks: Task[];
} {
  const plan = dailyPlans.find((p) => p.date === dateStr);
  const planSet = new Set(plan?.taskIds ?? []);

  const plannedTasks: Task[] = [];
  const dueTasks: Task[] = [];
  const merged = new Map<string, Task>();

  for (const task of tasks) {
    const isPlanned = task.plannedDate === dateStr || planSet.has(task.id);
    const isDue = task.deadlineDate === dateStr;
    if (isPlanned) {
      plannedTasks.push(task);
      merged.set(task.id, task);
    }
    if (isDue) {
      dueTasks.push(task);
      merged.set(task.id, task);
    }
  }

  return {
    allDayTasks: Array.from(merged.values()),
    plannedTasks,
    dueTasks,
  };
}

export function classifyWorkloadRatio(
  ratio: number,
  settings: WorkloadSettings = DEFAULT_WORKLOAD_SETTINGS
): WorkloadClassification {
  if (ratio <= settings.lightMaxRatio) return 'Light';
  if (ratio <= settings.moderateMaxRatio) return 'Moderate';
  if (ratio <= settings.heavyMaxRatio) return 'Heavy';
  return 'Overloaded';
}

export function getTaskPlanningWarnings(
  relevantTasks: Task[],
  allTasks: Task[],
  settings: WorkloadSettings,
  dateStr: string
): string[] {
  const taskMap = new Map(allTasks.map((task) => [task.id, task]));
  const warnings = new Set<string>();
  const deadlines = new Map<string, Task[]>();
  const workingDays = settings.workingDays ?? DEFAULT_WORKLOAD_SETTINGS.workingDays;
  const capacityMinutes = settings.dailyCapacityMinutes ?? DEFAULT_WORKLOAD_SETTINGS.dailyCapacityMinutes;
  const fallbackMinutes = settings.unestimatedFallbackMinutes ?? DEFAULT_WORKLOAD_SETTINGS.unestimatedFallbackMinutes;

  for (const task of relevantTasks.filter((item) => item.status !== 'Completed')) {
    if (task.deadlineDate) {
      const sameDeadline = deadlines.get(task.deadlineDate) ?? [];
      sameDeadline.push(task);
      deadlines.set(task.deadlineDate, sameDeadline);
      if (task.plannedDate && task.plannedDate > task.deadlineDate) {
        warnings.add(`"${task.title}" is planned after its deadline.`);
      }
      if (task.deadlineDate >= dateStr) {
        const preparationStart = task.startDate && task.startDate > dateStr ? task.startDate : dateStr;
        const availableWorkDays = Array.from({ length: Math.min(366, daysBetween(preparationStart, task.deadlineDate) + 1) }, (_, index) =>
          addDaysToDateString(preparationStart, index)
        ).filter((date) => {
          const [year, month, day] = date.split('-').map(Number);
          return workingDays.includes(new Date(year, month - 1, day).getDay());
        }).length;
        const estimatedMinutes = task.estimatedDurationMinutes ?? fallbackMinutes;
        if (availableWorkDays === 0 || estimatedMinutes > availableWorkDays * capacityMinutes) {
          warnings.add(`"${task.title}" may not have enough preparation time before ${task.deadlineDate}.`);
        }
      }
    }

    for (const dependencyId of task.dependsOnTaskIds ?? []) {
      const dependency = taskMap.get(dependencyId);
      if (!dependency) {
        warnings.add(`"${task.title}" has a missing prerequisite.`);
      } else if (
        task.deadlineDate &&
        dependency.deadlineDate &&
        dependency.deadlineDate > task.deadlineDate &&
        dependency.status !== 'Completed'
      ) {
        warnings.add(`"${task.title}" is due before its prerequisite "${dependency.title}".`);
      }
    }
  }

  for (const [deadline, dueTasks] of deadlines) {
    if (dueTasks.length > 1) {
      warnings.add(`${dueTasks.length} active tasks share the ${deadline} deadline.`);
    }
  }
  return Array.from(warnings);
}

function daysBetween(start: string, end: string): number {
  const [startYear, startMonth, startDay] = start.split('-').map(Number);
  const [endYear, endMonth, endDay] = end.split('-').map(Number);
  return Math.round((Date.UTC(endYear, endMonth - 1, endDay) - Date.UTC(startYear, startMonth - 1, startDay)) / 86_400_000);
}

/**
 * Evaluates workload for a specific date based primarily on estimated task duration vs. configured daily capacity,
 * while surfacing priority and deadline pressure advisories.
 */
export function evaluateDayWorkload(
  dateStr: string,
  tasks: Task[],
  dailyPlans: DailyPlan[],
  settings: WorkloadSettings = DEFAULT_WORKLOAD_SETTINGS,
  additionalTasks: Task[] = []
): DayWorkloadSummary {
  const { allDayTasks, plannedTasks, dueTasks } = getTasksForDate(dateStr, tasks, dailyPlans);

  const mergedMap = new Map(allDayTasks.map((t) => [t.id, t]));
  const plannedMap = new Map(plannedTasks.map((t) => [t.id, t]));
  for (const extra of additionalTasks) {
    mergedMap.set(extra.id, extra);
    plannedMap.set(extra.id, extra);
  }

  const combinedTasks = Array.from(mergedMap.values());
  const activeTasks = combinedTasks.filter((t) => t.status !== 'Completed');
  const completedTasks = combinedTasks.filter((t) => t.status === 'Completed');

  const durationFor = (t: Task): number =>
    t.estimatedDurationMinutes !== null && t.estimatedDurationMinutes > 0
      ? t.estimatedDurationMinutes
      : settings.unestimatedFallbackMinutes;

  const activeEstimatedMinutes = activeTasks.reduce((sum, t) => sum + durationFor(t), 0);
  const completedMinutes = completedTasks.reduce((sum, t) => sum + durationFor(t), 0);
  const totalEstimatedMinutes = activeEstimatedMinutes + completedMinutes;

  const capacityMinutes = Math.max(30, settings.dailyCapacityMinutes);
  const utilizationRatio = activeEstimatedMinutes / capacityMinutes;
  const utilizationPercentage = Math.round(utilizationRatio * 100);
  const classification = classifyWorkloadRatio(utilizationRatio, settings);

  const criticalCount = activeTasks.filter((t) => t.priority === 'Critical').length;
  const highPriorityCount = activeTasks.filter((t) => t.priority === 'High').length;
  const deadlineCount = dueTasks.filter((t) => t.status !== 'Completed').length;
  const approachingDeadlineCount = activeTasks.filter(
    (t) =>
      t.deadlineDate !== null &&
      t.deadlineDate > dateStr &&
      t.deadlineDate <= addDaysToDateString(dateStr, 2)
  ).length;

  const advisories: string[] = [];
  if (classification === 'Overloaded') {
    advisories.push(
      `Exceeds daily capacity (${formatDuration(activeEstimatedMinutes)} vs ${formatDuration(capacityMinutes)})`
    );
  } else if (classification === 'Heavy') {
    advisories.push('Near full daily capacity — limited buffer for surprises');
  }
  if (criticalCount > 0) {
    advisories.push(`${criticalCount} Critical priority task${criticalCount === 1 ? '' : 's'}`);
  }
  if (deadlineCount >= 2) {
    advisories.push(`${deadlineCount} active deadlines fall on this date`);
  }
  if (approachingDeadlineCount > 0) {
    advisories.push(
      `${approachingDeadlineCount} planned task${approachingDeadlineCount === 1 ? '' : 's'} due within two days after this date`
    );
  }
  const unestimatedCount = activeTasks.filter(
    (t) => t.estimatedDurationMinutes === null || t.estimatedDurationMinutes <= 0
  ).length;
  if (unestimatedCount > 0) {
    advisories.push(
      `${unestimatedCount} task${unestimatedCount === 1 ? '' : 's'} using ${settings.unestimatedFallbackMinutes}m default estimate`
    );
  }
  for (const warning of getTaskPlanningWarnings(activeTasks, tasks, settings, dateStr)) {
    advisories.push(warning);
  }

  return {
    date: dateStr,
    tasks: combinedTasks,
    plannedTasks: Array.from(plannedMap.values()),
    dueTasks,
    activeTasks,
    completedTasks,
    activeEstimatedMinutes,
    completedMinutes,
    totalEstimatedMinutes,
    capacityMinutes,
    utilizationRatio,
    utilizationPercentage,
    classification,
    criticalCount,
    highPriorityCount,
    deadlineCount,
    advisories,
  };
}

export function computeDailyGoalsProgress(
  plan: DailyPlan | undefined,
  dayTasks: Task[]
): DailyGoalProgress[] {
  if (!plan || plan.goals.length === 0) return [];

  const taskMap = new Map(dayTasks.map((t) => [t.id, t]));

  return plan.goals.map((goal: DailyGoalItem) => {
    let current = 0;
    let target = 1;

    if (goal.type === 'complete_count') {
      target = Math.max(1, goal.targetCount ?? 3);
      current = dayTasks.filter((t) => t.status === 'Completed').length;
    } else if (goal.type === 'complete_tasks') {
      const ids = goal.targetTaskIds ?? [];
      target = Math.max(1, ids.length);
      current = ids.filter((id) => taskMap.get(id)?.status === 'Completed').length;
    } else if (goal.type === 'complete_priority') {
      const prio = goal.targetPriority ?? 'High';
      const matching = dayTasks.filter((t) => t.priority === prio);
      target = Math.max(1, matching.length);
      current =
        matching.length === 0
          ? 0
          : matching.filter((t) => t.status === 'Completed').length;
    }

    const clamped = Math.min(current, target);
    const percentage = target === 0 ? 0 : Math.round((clamped / target) * 100);
    return {
      goal,
      current,
      target,
      percentage,
      achieved: current >= target && (goal.type !== 'complete_priority' || dayTasks.some((t) => t.priority === (goal.targetPriority ?? 'High'))),
    };
  });
}
