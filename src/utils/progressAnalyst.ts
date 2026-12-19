import type {
  DailyPlan,
  FocusSessionRecord,
  HistoryEvent,
  Task,
  WorkloadSettings,
} from '../types/domain';
import { addDaysToDateString, getTodayDateString, isTaskOverdue } from './date';
import { getWeekDates } from './calendar';
import { evaluateDayWorkload } from './workload';

export interface ProgressAnalystReport {
  period: 'day' | 'week';
  startDate: string;
  endDate: string;
  completed: number;
  remaining: number;
  completionPercentage: number;
  completedTaskTitles: string[];
  remainingTaskTitles: string[];
  upcomingDeadlines: Task[];
  workloadDistribution: Array<{
    date: string;
    estimatedMinutes: number;
    capacityMinutes: number;
    classification: string;
  }>;
  focusSessions: number;
  focusMinutes: number;
  previousCompleted: number;
  completionChange: number;
  recommendations: string[];
}

function isWithinRange(date: string | null | undefined, start: string, end: string): boolean {
  return Boolean(date && date >= start && date <= end);
}

function countCompletions(events: HistoryEvent[], tasks: Task[], start: string, end: string): string[] {
  const taskMap = new Map(tasks.map((task) => [task.id, task]));
  const completionEvents = events.filter(
    (event) => event.entityType === 'task' &&
      event.type === 'task_completed' &&
      isWithinRange(event.timestamp.slice(0, 10), start, end)
  );
  const eventTaskIds = new Set(completionEvents.map((event) => event.entityId));
  const titles = completionEvents.map(
    (event) => event.taskSnapshot?.title ?? taskMap.get(event.entityId)?.title ?? event.entityTitle
  );
  for (const task of tasks) {
    if (!eventTaskIds.has(task.id) && isWithinRange(task.completedAt?.slice(0, 10), start, end)) {
      titles.push(task.title);
    }
  }
  return titles;
}

export function buildProgressAnalystReport(
  period: 'day' | 'week',
  tasks: Task[],
  historyEvents: HistoryEvent[],
  focusSessions: FocusSessionRecord[],
  dailyPlans: DailyPlan[],
  workloadSettings: WorkloadSettings,
  anchorDate = getTodayDateString(),
  weekStartDay = 1,
  now = new Date()
): ProgressAnalystReport {
  const dates = period === 'day'
    ? [anchorDate]
    : getWeekDates(anchorDate, weekStartDay).map((day) => day.dateStr);
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];
  const completedTaskTitles = countCompletions(historyEvents, tasks, startDate, endDate);
  const relevantRemainingTasks = tasks.filter((task) =>
    task.status !== 'Completed' &&
    (
      isWithinRange(task.plannedDate, startDate, endDate) ||
      isWithinRange(task.deadlineDate, startDate, endDate) ||
      isWithinRange(task.startDate, startDate, endDate)
    )
  );
  const total = completedTaskTitles.length + relevantRemainingTasks.length;
  const completionPercentage = total > 0
    ? Math.round((completedTaskTitles.length / total) * 100)
    : 0;
  const today = getTodayDateString(now);
  const upcomingDeadlines = tasks
    .filter((task) =>
      task.status !== 'Completed' &&
      task.deadlineDate !== null &&
      task.deadlineDate >= today &&
      task.deadlineDate <= addDaysToDateString(endDate, 7)
    )
    .sort((a, b) => (a.deadlineDate ?? '').localeCompare(b.deadlineDate ?? ''));
  const workloadDistribution = dates.map((date) => {
    const workload = evaluateDayWorkload(date, tasks, dailyPlans, workloadSettings);
    return {
      date,
      estimatedMinutes: workload.activeEstimatedMinutes,
      capacityMinutes: workload.capacityMinutes,
      classification: workload.classification,
    };
  });
  const sessionRecords = focusSessions.filter(
    (session) => isWithinRange(session.completedAt.slice(0, 10), startDate, endDate)
  );
  const previousEnd = addDaysToDateString(startDate, -1);
  const previousStart = period === 'day'
    ? previousEnd
    : addDaysToDateString(previousEnd, -(dates.length - 1));
  const previousCompleted = countCompletions(historyEvents, tasks, previousStart, previousEnd).length;
  const completionChange = completedTaskTitles.length - previousCompleted;
  const recommendations: string[] = [];

  const overloadedDays = workloadDistribution.filter((day) => day.classification === 'Overloaded');
  if (overloadedDays.length > 0) {
    const first = overloadedDays[0];
    recommendations.push(
      `${first.date} has ${first.estimatedMinutes} estimated minutes against ${first.capacityMinutes} minutes of configured capacity. Consider moving lower-priority work.`
    );
  }
  const overdueTask = tasks
    .filter((task) => task.status !== 'Completed' && isTaskOverdue(task, now))
    .sort((a, b) => (a.deadlineDate ?? '').localeCompare(b.deadlineDate ?? ''))[0];
  if (overdueTask) {
    recommendations.push(`Review the overdue task "${overdueTask.title}" before adding more work.`);
  }
  const dependencyBlocked = tasks.find((task) =>
    task.status !== 'Completed' &&
    (task.dependsOnTaskIds ?? []).some((id) =>
      tasks.some((dependency) => dependency.id === id && dependency.status !== 'Completed')
    )
  );
  if (dependencyBlocked) {
    recommendations.push(`Complete a prerequisite before scheduling "${dependencyBlocked.title}".`);
  }
  const unplannedDeadline = upcomingDeadlines.find(
    (task) => !task.plannedDate || task.plannedDate > (task.deadlineDate ?? '')
  );
  if (unplannedDeadline) {
    recommendations.push(`Plan "${unplannedDeadline.title}" before its ${unplannedDeadline.deadlineDate} deadline.`);
  }
  if (completedTaskTitles.length === 0 && relevantRemainingTasks.length > 0) {
    recommendations.push('No task completions are recorded in this period; choose one small, deadline-relevant task to finish first.');
  } else if (completedTaskTitles.length > 0) {
    recommendations.push(`${completedTaskTitles.length} completion${completedTaskTitles.length === 1 ? '' : 's'} recorded in this period; keep the next task aligned with its due date.`);
  }
  if (recommendations.length === 0) {
    recommendations.push('No current deadline or capacity risks were found in the selected period.');
  }

  return {
    period,
    startDate,
    endDate,
    completed: completedTaskTitles.length,
    remaining: relevantRemainingTasks.length,
    completionPercentage,
    completedTaskTitles,
    remainingTaskTitles: relevantRemainingTasks.map((task) => task.title),
    upcomingDeadlines,
    workloadDistribution,
    focusSessions: sessionRecords.length,
    focusMinutes: sessionRecords.reduce((sum, session) => sum + session.durationMinutes, 0),
    previousCompleted,
    completionChange,
    recommendations,
  };
}
