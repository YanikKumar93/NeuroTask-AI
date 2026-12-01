import type {
  DailySummaryReport,
  DeadlineClassification,
  DeadlineOverviewBuckets,
  DeadlineRadarEntry,
  DeadlineRadarRules,
  Task,
} from '../types/domain';
import {
  addDaysToDateString,
  formatCountdown,
  formatDuration,
  getRemainingMinutes,
  getTaskDeadlineDateObj,
  getTodayDateString,
  isTaskOverdue,
} from './date';
import { PRIORITY_WEIGHT } from './metrics';

export const DEFAULT_RADAR_RULES: DeadlineRadarRules = {
  criticalHoursThreshold: 24,
  atRiskHoursThreshold: 72,
  criticalPriorityWindowHours: 72,
  highPriorityAtRiskHours: 120,
  factorEstimatedDuration: true,
  elevateTodaysFocusRisk: true,
};

export const CLASSIFICATION_ORDER: Record<DeadlineClassification, number> = {
  Overdue: 0,
  Critical: 1,
  'At Risk': 2,
  'On Track': 3,
  Completed: 4,
};

/**
 * Transparent, deterministic rule-based task urgency classifier.
 * Returns classification plus human-readable reasons explaining every rule triggered.
 */
export function classifyTaskDeadline(
  task: Task,
  rules: DeadlineRadarRules = DEFAULT_RADAR_RULES,
  now: Date = new Date()
): DeadlineRadarEntry {
  const deadlineDateObj = getTaskDeadlineDateObj(task);
  const remainingMinutes = getRemainingMinutes(deadlineDateObj, now);
  const remainingHours = remainingMinutes !== null ? remainingMinutes / 60 : null;

  if (task.status === 'Completed') {
    return {
      task,
      classification: 'Completed',
      reasons: ['Task status is Completed'],
      deadlineDateObj,
      remainingMinutes,
    };
  }

  if (isTaskOverdue(task, now)) {
    return {
      task,
      classification: 'Overdue',
      reasons: [`Past deadline (${formatCountdown(remainingMinutes)})`],
      deadlineDateObj,
      remainingMinutes,
    };
  }

  const criticalReasons: string[] = [];
  const atRiskReasons: string[] = [];

  if (remainingHours !== null) {
    if (remainingHours <= rules.criticalHoursThreshold) {
      criticalReasons.push(
        `Due within ${rules.criticalHoursThreshold}h (${formatCountdown(remainingMinutes)})`
      );
    } else if (remainingHours <= rules.atRiskHoursThreshold) {
      atRiskReasons.push(
        `Approaching within ${rules.atRiskHoursThreshold}h (${formatCountdown(remainingMinutes)})`
      );
    }

    if (
      task.priority === 'Critical' &&
      remainingHours <= rules.criticalPriorityWindowHours
    ) {
      criticalReasons.push(
        `Critical priority due within ${rules.criticalPriorityWindowHours}h`
      );
    } else if (
      task.priority === 'High' &&
      remainingHours <= rules.highPriorityAtRiskHours
    ) {
      atRiskReasons.push(
        `High priority due within ${rules.highPriorityAtRiskHours}h`
      );
    }

    if (
      rules.factorEstimatedDuration &&
      task.estimatedDurationMinutes &&
      task.estimatedDurationMinutes > 0 &&
      remainingMinutes !== null
    ) {
      if (task.estimatedDurationMinutes >= remainingMinutes) {
        criticalReasons.push(
          `Est. effort (${formatDuration(task.estimatedDurationMinutes)}) meets or exceeds remaining time`
        );
      } else if (
        remainingHours <= 48 &&
        task.estimatedDurationMinutes >= remainingMinutes * 0.5
      ) {
        atRiskReasons.push(
          `Est. effort (${formatDuration(task.estimatedDurationMinutes)}) consumes ≥ 50% of remaining time`
        );
      }
    }

    if (task.status === 'On Hold' && remainingHours <= rules.atRiskHoursThreshold) {
      atRiskReasons.push('Task is currently On Hold with an approaching deadline');
    }

    if (task.status === 'Not Started' && remainingHours <= rules.criticalHoursThreshold) {
      criticalReasons.push('Not Started with deadline inside critical window');
    }
  } else {
    // Undated tasks
    if (task.priority === 'Critical') {
      atRiskReasons.push('Critical priority task with no deadline scheduled');
    }
  }

  if (rules.elevateTodaysFocusRisk && task.isTodaysFocus) {
    if (task.status === 'Not Started' && remainingHours !== null && remainingHours <= 48) {
      atRiskReasons.push("Today's Focus item is still Not Started");
    }
  }

  if (criticalReasons.length > 0) {
    return {
      task,
      classification: 'Critical',
      reasons: criticalReasons,
      deadlineDateObj,
      remainingMinutes,
    };
  }

  if (atRiskReasons.length > 0) {
    return {
      task,
      classification: 'At Risk',
      reasons: atRiskReasons,
      deadlineDateObj,
      remainingMinutes,
    };
  }

  const onTrackReasons: string[] = [];
  if (remainingMinutes !== null) {
    onTrackReasons.push(`Scheduled safely (${formatCountdown(remainingMinutes)})`);
  } else {
    onTrackReasons.push('No imminent deadline pressure');
  }
  if (task.status === 'In Progress') {
    onTrackReasons.push('Actively In Progress');
  }

  return {
    task,
    classification: 'On Track',
    reasons: onTrackReasons,
    deadlineDateObj,
    remainingMinutes,
  };
}

export function buildRadarEntries(
  tasks: Task[],
  rules: DeadlineRadarRules = DEFAULT_RADAR_RULES,
  now: Date = new Date()
): DeadlineRadarEntry[] {
  return tasks
    .map((task) => classifyTaskDeadline(task, rules, now))
    .sort((a, b) => {
      const classDiff =
        CLASSIFICATION_ORDER[a.classification] - CLASSIFICATION_ORDER[b.classification];
      if (classDiff !== 0) return classDiff;

      const aRem = a.remainingMinutes ?? Number.MAX_SAFE_INTEGER;
      const bRem = b.remainingMinutes ?? Number.MAX_SAFE_INTEGER;
      if (aRem !== bRem) return aRem - bRem;

      return PRIORITY_WEIGHT[b.task.priority] - PRIORITY_WEIGHT[a.task.priority];
    });
}

export function computeDeadlineOverview(
  entries: DeadlineRadarEntry[],
  now: Date = new Date()
): DeadlineOverviewBuckets {
  const todayStr = getTodayDateString(now);
  const tomorrowStr = addDaysToDateString(todayStr, 1);
  const in3DaysStr = addDaysToDateString(todayStr, 3);
  const in7DaysStr = addDaysToDateString(todayStr, 7);

  const active = entries.filter((e) => e.classification !== 'Completed');

  const dueToday = active.filter((e) => e.task.deadlineDate === todayStr);
  const dueTomorrow = active.filter((e) => e.task.deadlineDate === tomorrowStr);
  const dueWithin3Days = active.filter(
    (e) =>
      Boolean(e.task.deadlineDate) &&
      e.task.deadlineDate! >= todayStr &&
      e.task.deadlineDate! <= in3DaysStr
  );
  const dueWithin7Days = active.filter(
    (e) =>
      Boolean(e.task.deadlineDate) &&
      e.task.deadlineDate! >= todayStr &&
      e.task.deadlineDate! <= in7DaysStr
  );
  const overdue = active.filter((e) => e.classification === 'Overdue');
  const critical = active.filter(
    (e) => e.classification === 'Critical' || e.task.priority === 'Critical'
  );
  const approaching = active.filter(
    (e) => e.classification === 'Critical' || e.classification === 'At Risk'
  );

  return {
    dueToday,
    dueTomorrow,
    dueWithin3Days,
    dueWithin7Days,
    overdue,
    critical,
    approaching,
  };
}

export function generateDailySummaryReport(
  tasks: Task[],
  rules: DeadlineRadarRules = DEFAULT_RADAR_RULES,
  now: Date = new Date()
): DailySummaryReport {
  const todayStr = getTodayDateString(now);
  const entries = buildRadarEntries(tasks, rules, now);
  const overview = computeDeadlineOverview(entries, now);

  const todaysTasks = tasks.filter(
    (t) => t.status !== 'Completed' && (t.deadlineDate === todayStr || t.isTodaysFocus)
  );

  const todaysEstimatedMinutes = todaysTasks.reduce(
    (sum, t) => sum + (t.estimatedDurationMinutes ?? 0),
    0
  );

  return {
    generatedAt: now.toISOString(),
    dateLabel: now.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    todaysTasks,
    criticalTasks: overview.critical,
    approachingTasks: overview.approaching,
    overdueTasks: overview.overdue,
    todaysEstimatedMinutes,
  };
}
