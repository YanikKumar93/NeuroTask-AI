import type {
  DailyGoalItem,
  DailyProductivityRecord,
  HistoryEvent,
  HistoricalTaskSnapshot,
  Task,
} from '../types/domain';

function isBeforeOrOnDay(timestamp: string, date: string): boolean {
  return timestamp.slice(0, 10) <= date;
}

export function getHistoricalTasksAtDate(
  date: string,
  tasks: Task[],
  historyEvents: HistoryEvent[]
): HistoricalTaskSnapshot[] {
  const endOfDay = `${date}T23:59:59.999`;
  const ordered = [...historyEvents].sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const snapshots = new Map<string, HistoricalTaskSnapshot>();
  const deleted = new Set<string>();
  const taskIdsWithSnapshots = new Set<string>();

  for (const event of ordered) {
    if (event.entityType !== 'task' || event.timestamp > endOfDay) continue;
    if (event.taskSnapshot) {
      taskIdsWithSnapshots.add(event.entityId);
      if (event.type === 'task_deleted') {
        deleted.add(event.entityId);
        snapshots.delete(event.entityId);
      } else {
        deleted.delete(event.entityId);
        snapshots.set(event.entityId, event.taskSnapshot);
      }
    } else if (event.type === 'task_deleted') {
      deleted.add(event.entityId);
      snapshots.delete(event.entityId);
    }
  }

  for (const task of tasks) {
    if (
      !taskIdsWithSnapshots.has(task.id) &&
      !deleted.has(task.id) &&
      task.createdAt.slice(0, 10) <= date
    ) {
      snapshots.set(task.id, {
        id: task.id,
        title: task.title,
        description: task.description,
        priority: task.priority,
        status: task.status,
        categoryId: task.categoryId,
        categoryName: null,
        projectId: task.projectId,
        projectName: null,
        plannedDate: task.plannedDate,
        deadlineDate: task.deadlineDate,
        deadlineTime: task.deadlineTime,
        estimatedDurationMinutes: task.estimatedDurationMinutes,
        actualDurationMinutes: task.actualDurationMinutes,
        isTodaysFocus: task.isTodaysFocus,
        completedAt: task.completedAt,
        createdAt: task.createdAt,
      });
    }
  }
  return [...snapshots.values()];
}

function goalsAtDate(date: string, events: HistoryEvent[], fallback: DailyGoalItem[]): DailyGoalItem[] {
  const goalMap = new Map<string, DailyGoalItem>();
  const goalEvents = [...events]
    .filter((event) => (
      event.type === 'daily_goal_updated' &&
      event.metadata?.date === date &&
      isBeforeOrOnDay(event.timestamp, date)
    ))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  for (const event of goalEvents) {
    const goalId = String(event.metadata?.goalId ?? '');
    if (!goalId) continue;
    if (event.metadata?.action === 'removed') {
      goalMap.delete(goalId);
      continue;
    }
    const type = event.metadata?.goalType;
    if (type !== 'complete_count' && type !== 'complete_tasks' && type !== 'complete_priority') continue;
    const goal: DailyGoalItem = {
      id: goalId,
      type,
      title: String(event.metadata?.title ?? event.entityTitle),
      createdAt: event.timestamp,
    };
    if (typeof event.metadata?.targetCount === 'number') goal.targetCount = event.metadata.targetCount;
    if (typeof event.metadata?.targetPriority === 'string') {
      goal.targetPriority = event.metadata.targetPriority as DailyGoalItem['targetPriority'];
    }
    if (typeof event.metadata?.targetTaskIds === 'string' && event.metadata.targetTaskIds) {
      goal.targetTaskIds = event.metadata.targetTaskIds.split(',');
    }
    goalMap.set(goal.id, goal);
  }
  return goalEvents.length > 0 ? [...goalMap.values()] : fallback;
}

export function buildDailyProductivityRecord(
  date: string,
  tasks: Task[],
  historyEvents: HistoryEvent[],
  dailyPlans: Array<{
    date: string;
    taskIds: string[];
    goals: DailyGoalItem[];
    notes: string;
    updatedAt: string;
  }>,
  unestimatedFallbackMinutes = 60,
  savedRecords: DailyProductivityRecord[] = []
): DailyProductivityRecord {
  const saved = savedRecords.find((record) => record.date === date);
  if (saved) return saved;

  const plan = dailyPlans.find((item) => item.date === date);
  const planAvailableAtDayEnd = Boolean(plan && plan.updatedAt <= `${date}T23:59:59.999`);
  const historicalTasks = getHistoricalTasksAtDate(date, tasks, historyEvents);
  const completedEvents = historyEvents.filter(
    (event) => event.type === 'task_completed' && event.timestamp.slice(0, 10) === date
  );
  const completedIds = new Set(completedEvents.map((event) => event.entityId));
  const snapshotsById = new Map(historicalTasks.map((task) => [task.id, task]));
  for (const event of [...historyEvents].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
    if (event.entityType !== 'task' || event.timestamp > `${date}T23:59:59.999` || !event.taskSnapshot) continue;
    if (event.type === 'task_deleted') {
      if (event.timestamp.slice(0, 10) === date) snapshotsById.set(event.entityId, event.taskSnapshot);
      else snapshotsById.delete(event.entityId);
    } else {
      snapshotsById.set(event.entityId, event.taskSnapshot);
    }
  }
  const hasPlanEventsForDate = historyEvents.some(
    (event) => event.entityType === 'daily_plan' && event.metadata?.date === date &&
      event.timestamp <= `${date}T23:59:59.999`
  );
  const plannedIds = new Set(planAvailableAtDayEnd && !hasPlanEventsForDate ? plan?.taskIds ?? [] : []);

  for (const event of historyEvents) {
    if (
      event.entityType !== 'daily_plan' ||
      event.metadata?.date !== date ||
      event.timestamp > `${date}T23:59:59.999`
    ) continue;
    const taskId = String(event.metadata?.taskId ?? '');
    if (!taskId) continue;
    if (event.metadata?.action === 'removed') plannedIds.delete(taskId);
    if (event.metadata?.action === 'added') plannedIds.add(taskId);
  }
  for (const task of historicalTasks) {
    if (task.plannedDate === date) plannedIds.add(task.id);
  }
  for (const task of snapshotsById.values()) {
    if (task.plannedDate === date) plannedIds.add(task.id);
  }
  for (const event of completedEvents) {
    if (event.taskSnapshot) snapshotsById.set(event.entityId, event.taskSnapshot);
  }

  const plannedTasks = [...plannedIds]
    .map((id) => snapshotsById.get(id))
    .filter((task): task is HistoricalTaskSnapshot => Boolean(task));
  const completedTasks = completedEvents
    .map((event) => event.taskSnapshot ?? snapshotsById.get(event.entityId))
    .filter((task): task is HistoricalTaskSnapshot => Boolean(task));
  const pendingTasks = plannedTasks.filter((task) => task.status !== 'Completed');
  const carriedForwardTasks = pendingTasks.filter(
    (task) => task.plannedDate !== null && task.plannedDate < date
  );
  const hasGoalEvents = historyEvents.some(
    (event) => event.type === 'daily_goal_updated' && event.metadata?.date === date
  );
  const goals = goalsAtDate(
    date,
    historyEvents,
    !hasGoalEvents && planAvailableAtDayEnd ? plan?.goals ?? [] : []
  );
  const goalProgress = goals.map((goal) => {
    const target = goal.type === 'complete_count'
      ? goal.targetCount ?? 1
      : goal.type === 'complete_priority'
        ? plannedTasks.filter((task) => task.priority === goal.targetPriority).length
        : goal.targetTaskIds?.length ?? 0;
    const current = goal.type === 'complete_count'
      ? completedTasks.length
      : goal.type === 'complete_priority'
        ? completedTasks.filter((task) => task.priority === goal.targetPriority).length
        : completedTasks.filter((task) => goal.targetTaskIds?.includes(task.id)).length;
    return { goalId: goal.id, current, target, achieved: target > 0 && current >= target };
  });
  const completedPlannedCount = plannedTasks.filter((task) => completedIds.has(task.id)).length;
  const completedBeforeDeadline = completedTasks.filter((task) => {
    if (!task.deadlineDate || date > task.deadlineDate) return false;
    if (date < task.deadlineDate || !task.deadlineTime || !task.completedAt) return true;
    const completion = new Date(task.completedAt);
    if (Number.isNaN(completion.getTime())) return true;
    const [deadlineHour, deadlineMinute] = task.deadlineTime.split(':').map(Number);
    return completion.getHours() < deadlineHour ||
      (completion.getHours() === deadlineHour && completion.getMinutes() <= deadlineMinute);
  }).length;
  const completedAfterDeadline = completedTasks.filter((task) => {
    if (!task.deadlineDate) return false;
    if (date > task.deadlineDate) return true;
    if (date < task.deadlineDate || !task.deadlineTime || !task.completedAt) return false;
    const completion = new Date(task.completedAt);
    if (Number.isNaN(completion.getTime())) return false;
    const [deadlineHour, deadlineMinute] = task.deadlineTime.split(':').map(Number);
    return completion.getHours() > deadlineHour ||
      (completion.getHours() === deadlineHour && completion.getMinutes() > deadlineMinute);
  }).length;
  const notesEvent = historyEvents
    .filter((event) => (
      event.type === 'daily_plan_updated' &&
      event.metadata?.date === date &&
      event.metadata?.action === 'notes' &&
      event.timestamp <= `${date}T23:59:59.999`
    ))
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];

  return {
    date,
    createdAt: `${date}T23:59:59.999`,
    plannedTasks,
    completedTasks,
    pendingTasks,
    carriedForwardTasks,
    completedBeforeDeadline,
    completedAfterDeadline,
    goals,
    goalProgress,
    focusSessionsCompleted: null,
    focusSessionsMinutes: null,
    estimatedWorkloadMinutes: plannedTasks.reduce(
      (total, task) => total + (task.estimatedDurationMinutes ?? unestimatedFallbackMinutes),
      0
    ),
    actualTrackedMinutes: null,
    completionPercentage: plannedTasks.length
      ? Math.round((completedPlannedCount / plannedTasks.length) * 100)
      : 0,
    notes: typeof notesEvent?.metadata?.notes === 'string'
      ? notesEvent.metadata.notes
      : planAvailableAtDayEnd ? plan?.notes ?? '' : '',
  };
}

export function getRecordedHistoryDates(events: HistoryEvent[], records: DailyProductivityRecord[]): string[] {
  const dates = new Set(records.map((record) => record.date));
  for (const event of events) {
    if (event.entityType === 'task' || event.entityType === 'daily_plan') {
      dates.add(event.timestamp.slice(0, 10));
    }
    if (typeof event.metadata?.date === 'string') dates.add(event.metadata.date);
  }
  return [...dates].filter(Boolean).sort().reverse();
}
