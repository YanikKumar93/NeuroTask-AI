import type { DailyPlan, Priority, Task, WorkloadSettings } from '../types/domain';
import { addDaysToDateString, getTodayDateString } from '../utils/date';
import { PRIORITY_WEIGHT } from '../utils/metrics';
import { cloudAuthEnabled, getAccessToken } from '../auth/supabaseClient';

const viteEnv = import.meta.env ?? {};

const PRIORITIES: Priority[] = ['Low', 'Medium', 'High', 'Critical'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DEFAULT_BUFFER_MINUTES = 10;

export interface TaskSuggestion {
  id: string;
  title: string;
  description: string;
  categoryName: string | null;
  deadlineDate: string | null;
  estimatedDurationMinutes: number;
  priority: Priority;
}

export interface ScheduleBlock {
  taskId: string;
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  rationale: string;
  isExisting: boolean;
}

export interface SchedulePreview {
  startDate: string;
  days: number;
  blocks: ScheduleBlock[];
  unscheduled: Array<{ taskId: string; reason: string }>;
  warnings: string[];
  explanation: string;
}

export interface ScheduleRequest {
  tasks: Task[];
  allTasks: Task[];
  dailyPlans: DailyPlan[];
  startDate: string;
  days: number;
  availableHoursPerDay: number;
  settings: WorkloadSettings;
  movableTaskIds?: string[];
  minimumPlannedDates?: Record<string, string>;
}

export interface WhatIfDifference {
  task: Task;
  currentDate: string | null;
  alternativeDate: string | null;
  status: 'moved' | 'added' | 'removed';
}

export interface WhatIfPreview {
  baseline: SchedulePreview;
  alternative: SchedulePreview;
  differences: WhatIfDifference[];
  deadlineRisks: Array<{ taskId: string; title: string; plannedDate: string | null; deadlineDate: string }>;
  tradeOffs: string[];
}

export interface WhatIfPromptHints {
  availableHoursPerDay?: number;
  startDate?: string;
  days?: number;
  taskIdToPostpone?: string;
  finishAllPendingByDate?: string;
}

export type WorkflowAssistantResult =
  | { action: 'create_tasks'; responseText: string; suggestions: TaskSuggestion[] }
  | { action: 'schedule'; responseText: string; schedule: SchedulePreview }
  | { action: 'priorities'; responseText: string; taskIds: string[] }
  | {
      action: 'workload';
      responseText: string;
      activeCount: number;
      estimatedMinutes: number;
      capacityMinutes: number;
      overdueCount: number;
    }
  | { action: 'answer'; responseText: string };

export interface AiProgressInsights {
  summary: string;
  recommendations: string[];
  risks: string[];
}

function isValidDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function parseTime(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

function formatTime(totalMinutes: number): string {
  const safe = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(safe % 60).padStart(2, '0')}`;
}

function titleCase(value: string): string {
  return value.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function resolveDeadline(text: string, today: string): string | null {
  const expression = /\b(?:due\s+)?(day after tomorrow|tomorrow|today|in\s+\d+\s+(?:days?|weeks?)|next\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/i;
  const match = expression.exec(text);
  if (!match) return null;
  const value = match[1].toLowerCase();
  if (value === 'today') return today;
  if (value === 'tomorrow') return addDaysToDateString(today, 1);
  if (value === 'day after tomorrow') return addDaysToDateString(today, 2);

  const offset = /^in\s+(\d+)\s+(days?|weeks?)$/.exec(value);
  if (offset) {
    const count = Number(offset[1]) * (offset[2].startsWith('week') ? 7 : 1);
    return addDaysToDateString(today, count);
  }

  const weekday = value.replace('next ', '');
  const targetDay = WEEKDAYS.indexOf(weekday);
  const [year, month, day] = today.split('-').map(Number);
  const currentDay = new Date(year, month - 1, day).getDay();
  const delta = ((targetDay - currentDay + 7) % 7) || 7;
  return addDaysToDateString(today, delta);
}

function guessCategory(text: string): string | null {
  if (/\bphysics\b/i.test(text)) return 'Academics';
  if (/\b(math|maths|mathematics|calculus|algebra)\b/i.test(text)) return 'Exams';
  if (/\b(programming|coding|code|software|computer science)\b/i.test(text)) return 'Programming';
  if (/\b(electronics|circuit|lab|laboratory)\b/i.test(text)) return 'College';
  if (/\b(hackathon|project|prototype)\b/i.test(text)) return 'Projects';
  return null;
}

function guessPriority(deadlineDate: string | null, today: string): Priority {
  if (!deadlineDate) return 'Medium';
  const daysUntil = Math.round(
    (new Date(`${deadlineDate}T12:00:00`).getTime() - new Date(`${today}T12:00:00`).getTime()) /
      86_400_000
  );
  if (daysUntil <= 1) return 'Critical';
  if (daysUntil <= 3) return 'High';
  return 'Medium';
}

function guessDuration(title: string): number {
  if (/\b(test|exam|midterm|final)\b/i.test(title)) return 90;
  if (/\b(project|hackathon|prototype)\b/i.test(title)) return 120;
  if (/\b(report|assignment|lab)\b/i.test(title)) return 75;
  return 45;
}

export function parseNaturalLanguageTasks(
  text: string,
  today = getTodayDateString()
): TaskSuggestion[] {
  const segments = text
    .split(/[,;]|\s+\band\b\s+/i)
    .map((segment) => segment.trim())
    .filter(Boolean);

  const suggestions: TaskSuggestion[] = [];
  for (const [index, segment] of segments.entries()) {
    const deadlineDate = resolveDeadline(segment, today);
    const title = titleCase(
      segment
        .replace(/^(?:i have|i've got|please add|add|create|schedule)\s+/i, '')
        .replace(/^(?:a|an|the)\s+/i, '')
        .replace(/\b(?:due\s+)?(?:day after tomorrow|tomorrow|today|in\s+\d+\s+(?:days?|weeks?)|next\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/i, '')
        .replace(/\b(?:due|by|on)\s*$/i, '')
        .replace(/[.!?]+$/, '')
        .trim()
    );

    if (!title || title.length > 160) continue;
    const priority = guessPriority(deadlineDate, today);
    suggestions.push({
      id: `suggestion-${Date.now().toString(36)}-${index}`,
      title,
      description: `Suggested from your request: ${segment}`,
      categoryName: guessCategory(segment),
      deadlineDate,
      estimatedDurationMinutes: guessDuration(title),
      priority,
    });
  }
  return suggestions;
}

export function validateTaskSuggestions(value: unknown): TaskSuggestion[] {
  if (!Array.isArray(value)) throw new Error('AI response must contain a task suggestions array.');
  return value.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error(`Task suggestion ${index + 1} is invalid.`);
    const suggestion = item as Record<string, unknown>;
    if (typeof suggestion.title !== 'string' || !suggestion.title.trim() || suggestion.title.length > 160) {
      throw new Error(`Task suggestion ${index + 1} needs a valid title.`);
    }
    if (typeof suggestion.description !== 'string' || suggestion.description.length > 1000) {
      throw new Error(`Task suggestion ${index + 1} has an invalid description.`);
    }
    if (
      suggestion.categoryName !== null &&
      suggestion.categoryName !== undefined &&
      typeof suggestion.categoryName !== 'string'
    ) {
      throw new Error(`Task suggestion ${index + 1} has an invalid category.`);
    }
    if (
      suggestion.deadlineDate !== null &&
      suggestion.deadlineDate !== undefined &&
      !isValidDateString(suggestion.deadlineDate)
    ) {
      throw new Error(`Task suggestion ${index + 1} has an invalid deadline.`);
    }
    if (!Number.isInteger(suggestion.estimatedDurationMinutes) ||
      Number(suggestion.estimatedDurationMinutes) < 5 ||
      Number(suggestion.estimatedDurationMinutes) > 1440) {
      throw new Error(`Task suggestion ${index + 1} has an invalid estimated duration.`);
    }
    if (!PRIORITIES.includes(suggestion.priority as Priority)) {
      throw new Error(`Task suggestion ${index + 1} has an invalid priority.`);
    }
    return {
      id: typeof suggestion.id === 'string' ? suggestion.id : `suggestion-${index}`,
      title: suggestion.title.trim(),
      description: suggestion.description,
      categoryName: typeof suggestion.categoryName === 'string' ? suggestion.categoryName : null,
      deadlineDate: typeof suggestion.deadlineDate === 'string' ? suggestion.deadlineDate : null,
      estimatedDurationMinutes: Number(suggestion.estimatedDurationMinutes),
      priority: suggestion.priority as Priority,
    };
  });
}

function sortTasks(tasks: Task[]): Task[] {
  return [...tasks].sort((a, b) => {
    const aDeadline = a.deadlineDate ?? '9999-12-31';
    const bDeadline = b.deadlineDate ?? '9999-12-31';
    if (aDeadline !== bDeadline) return aDeadline.localeCompare(bDeadline);
    return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
  });
}

export function generateMockSchedule(request: ScheduleRequest): SchedulePreview {
  if (!isValidDateString(request.startDate)) throw new Error('Choose a valid schedule start date.');
  if (!Number.isInteger(request.days) || request.days < 1 || request.days > 14) {
    throw new Error('Schedule duration must be between one and fourteen days.');
  }
  if (!Number.isFinite(request.availableHoursPerDay) ||
    request.availableHoursPerDay <= 0 ||
    request.availableHoursPerDay > 24) {
    throw new Error('Available hours must be between 0 and 24.');
  }

  const startMinute = parseTime(request.settings.workingHoursStart) ?? 9 * 60;
  const endMinute = parseTime(request.settings.workingHoursEnd) ?? 17 * 60;
  if (endMinute <= startMinute) throw new Error('Configured workday must end after it starts.');
  const dailyLimit = Math.min(
    Math.floor(request.availableHoursPerDay * 60),
    request.settings.dailyCapacityMinutes,
    endMinute - startMinute
  );
  const dateRange = Array.from({ length: request.days }, (_, offset) =>
    addDaysToDateString(request.startDate, offset)
  );
  const workingDates = dateRange.filter((date) => {
    const [year, month, day] = date.split('-').map(Number);
    return request.settings.workingDays.includes(new Date(year, month - 1, day).getDay());
  });
  const movableIds = new Set(request.movableTaskIds ?? []);
  const plannedTaskIds = new Set(
    request.allTasks
      .filter(
        (task) =>
          task.status !== 'Completed' &&
          (task.plannedDate || request.dailyPlans.some((plan) => plan.taskIds.includes(task.id)))
      )
      .map((task) => task.id)
  );
  const planTaskIdsByDate = new Map(
    request.dailyPlans.map((plan) => [plan.date, new Set(plan.taskIds)])
  );
  const blocks: ScheduleBlock[] = [];
  const unscheduled: SchedulePreview['unscheduled'] = [];
  const warnings: string[] = [];
  const occupiedMinutes = new Map(workingDates.map((date) => [date, 0]));
  const taskIdsIncluded = new Set<string>();
  const taskMap = new Map(request.allTasks.map((task) => [task.id, task]));
  const blocksByTaskId = new Map<string, ScheduleBlock>();

  for (const date of workingDates) {
    const planIds = planTaskIdsByDate.get(date) ?? new Set<string>();
    const commitments = sortTasks(
      request.allTasks.filter(
        (task) =>
          task.status !== 'Completed' &&
          !movableIds.has(task.id) &&
          (task.plannedDate === date || planIds.has(task.id))
      )
    );
    let cursor = startMinute;
    for (const task of commitments) {
      if (taskIdsIncluded.has(task.id)) continue;
      const duration = Math.max(5, task.estimatedDurationMinutes ?? request.settings.defaultEstimatedDurationMinutes);
      if (cursor + duration > startMinute + dailyLimit || cursor + duration > 23 * 60 + 59) {
        unscheduled.push({
          taskId: task.id,
          reason: 'Existing planned work exceeds the selected daily availability and remains unchanged.',
        });
        warnings.push(`An existing commitment on ${date} exceeds available capacity.`);
        taskIdsIncluded.add(task.id);
        continue;
      }
      const block: ScheduleBlock = {
        taskId: task.id,
        date,
        startTime: formatTime(cursor),
        endTime: formatTime(cursor + duration),
        durationMinutes: duration,
        rationale: 'Kept in its existing planned date as a calendar commitment.',
        isExisting: true,
      };
      blocks.push(block);
      blocksByTaskId.set(task.id, block);
      taskIdsIncluded.add(task.id);
      cursor += duration + DEFAULT_BUFFER_MINUTES;
      occupiedMinutes.set(date, (occupiedMinutes.get(date) ?? 0) + duration + DEFAULT_BUFFER_MINUTES);
      if (cursor - startMinute > dailyLimit) {
        warnings.push(`Existing commitments exceed the available time on ${date}.`);
      }
    }
  }

  for (const block of blocks) {
    const task = taskMap.get(block.taskId);
    if (!task) continue;
    for (const dependencyId of task.dependsOnTaskIds ?? []) {
      const dependency = taskMap.get(dependencyId);
      if (dependency?.status === 'Completed') continue;
      const dependencyBlock = blocksByTaskId.get(dependencyId);
      if (
        !dependencyBlock ||
        dependencyBlock.date > block.date ||
        (dependencyBlock.date === block.date && dependencyBlock.startTime >= block.startTime)
      ) {
        warnings.push(`Existing plan conflicts with the prerequisite order for "${task.title}".`);
      }
    }
  }

  for (const task of request.tasks) {
    if (
      plannedTaskIds.has(task.id) &&
      !movableIds.has(task.id) &&
      !taskIdsIncluded.has(task.id) &&
      task.status !== 'Completed'
    ) {
      unscheduled.push({
        taskId: task.id,
        reason: 'Existing plan is outside the selected working dates; enable rebalancing to move it.',
      });
      taskIdsIncluded.add(task.id);
    }
  }

  const candidates = sortTasks(
    request.tasks.filter((task) => task.status !== 'Completed' && !taskIdsIncluded.has(task.id))
  );
  const pending = new Map(candidates.map((task) => [task.id, task]));
  while (pending.size > 0) {
    const ready = sortTasks(
      Array.from(pending.values()).filter((task) =>
        (task.dependsOnTaskIds ?? []).every((dependencyId) => {
          const dependency = taskMap.get(dependencyId);
          return dependency?.status === 'Completed' || blocksByTaskId.has(dependencyId);
        })
      )
    );
    if (ready.length === 0) {
      for (const task of pending.values()) {
        const blockedByCycle = (task.dependsOnTaskIds ?? []).some((id) => pending.has(id));
        unscheduled.push({
          taskId: task.id,
          reason: blockedByCycle
            ? 'A dependency cycle or unscheduled prerequisite prevents this task from being planned.'
            : 'A required prerequisite is missing or could not be scheduled.',
        });
      }
      break;
    }

    for (const task of ready) {
      pending.delete(task.id);
      const dependencies = (task.dependsOnTaskIds ?? [])
        .map((id) => blocksByTaskId.get(id))
        .filter((block): block is ScheduleBlock => Boolean(block));
      const earliestDependencyDate = dependencies.reduce(
        (latest, dependency) => dependency.date > latest ? dependency.date : latest,
        request.startDate
      );
      const duration = Math.max(5, task.estimatedDurationMinutes ?? request.settings.defaultEstimatedDurationMinutes);
      const eligibleDates = workingDates.filter(
        (date) =>
          date >= earliestDependencyDate &&
          date >= (request.minimumPlannedDates?.[task.id] ?? request.startDate) &&
          (!task.deadlineDate || task.deadlineDate < request.startDate || date <= task.deadlineDate)
      );
      const destination = eligibleDates
        .filter((date) => (occupiedMinutes.get(date) ?? 0) + duration <= dailyLimit)
        .sort((a, b) => {
          const preferred = request.minimumPlannedDates?.[task.id];
          if (preferred && a === preferred) return -1;
          if (preferred && b === preferred) return 1;
          return (occupiedMinutes.get(a) ?? 0) - (occupiedMinutes.get(b) ?? 0);
        })[0];

      if (!destination) {
        unscheduled.push({
          taskId: task.id,
          reason: task.deadlineDate && task.deadlineDate < request.startDate
            ? 'Overdue task does not fit in the available recovery window.'
            : 'No available time slot after its prerequisites and before the deadline.',
        });
        continue;
      }

      const used = occupiedMinutes.get(destination) ?? 0;
      const start = startMinute + used;
      const block: ScheduleBlock = {
        taskId: task.id,
        date: destination,
        startTime: formatTime(start),
        endTime: formatTime(start + duration),
        durationMinutes: duration,
        rationale: dependencies.length > 0
          ? 'Placed after its scheduled prerequisites.'
          : task.deadlineDate && task.deadlineDate <= destination
            ? 'Placed on its deadline date and prioritized by urgency.'
            : task.priority === 'Critical' || task.priority === 'High'
              ? 'Prioritized by task priority and available capacity.'
              : 'Placed in the lightest available workday.',
        isExisting: false,
      };
      blocks.push(block);
      blocksByTaskId.set(task.id, block);
      occupiedMinutes.set(destination, used + duration + DEFAULT_BUFFER_MINUTES);
      taskIdsIncluded.add(task.id);
    }
  }

  const preview: SchedulePreview = {
    startDate: request.startDate,
    days: request.days,
    blocks: blocks.sort((a, b) =>
      a.date === b.date
        ? a.startTime.localeCompare(b.startTime)
        : a.date.localeCompare(b.date)
    ),
    unscheduled,
    warnings: Array.from(new Set(warnings)),
    explanation: `Mock AI balanced task priority, deadlines, estimates, existing planned work, working days, and ${request.availableHoursPerDay} available hours per day. Existing planned tasks were preserved.`,
  };
  return validateSchedulePreview(preview, request.allTasks);
}

export function generateWhatIfPreview(
  request: ScheduleRequest,
  scenario: {
    availableHoursPerDay: number;
    plannedDateOverrides?: Record<string, string>;
    deadlineOverrides?: Record<string, string>;
    minimumPlannedDates?: Record<string, string>;
  }
): WhatIfPreview {
  const activeTasks = request.allTasks.filter((task) => task.status !== 'Completed');
  const baseline = generateMockSchedule({
    ...request,
    tasks: request.tasks.filter((task) => task.status !== 'Completed'),
    allTasks: request.allTasks,
    availableHoursPerDay: Math.max(0.5, request.settings.dailyCapacityMinutes / 60),
    movableTaskIds: [],
    minimumPlannedDates: {},
  });
  const plannedOverrides = scenario.plannedDateOverrides ?? {};
  const deadlineOverrides = scenario.deadlineOverrides ?? {};
  const changedTaskIds = Array.from(new Set([
    ...Object.keys(plannedOverrides),
    ...Object.keys(deadlineOverrides),
  ]));
  const scenarioTasks = request.allTasks.map((task) => ({
    ...task,
    ...(plannedOverrides[task.id] ? { plannedDate: plannedOverrides[task.id] } : {}),
    ...(deadlineOverrides[task.id] ? { deadlineDate: deadlineOverrides[task.id] } : {}),
  }));
  const scenarioTaskMap = new Map(scenarioTasks.map((task) => [task.id, task]));
  const alternative = generateMockSchedule({
    ...request,
    tasks: request.tasks
      .filter((task) => task.status !== 'Completed')
      .map((task) => scenarioTaskMap.get(task.id) ?? task),
    allTasks: scenarioTasks,
    availableHoursPerDay: scenario.availableHoursPerDay,
    movableTaskIds: Array.from(new Set([...(request.movableTaskIds ?? []), ...changedTaskIds])),
    minimumPlannedDates: scenario.minimumPlannedDates ?? plannedOverrides,
  });
  const baselineById = new Map(baseline.blocks.map((block) => [block.taskId, block]));
  const alternativeById = new Map(alternative.blocks.map((block) => [block.taskId, block]));
  const horizonEnd = addDaysToDateString(request.startDate, request.days - 1);
  const differences = activeTasks.flatMap((task): WhatIfDifference[] => {
    const plannedDate = task.plannedDate &&
      task.plannedDate >= request.startDate &&
      task.plannedDate <= horizonEnd
      ? task.plannedDate
      : null;
    const currentDate = baselineById.get(task.id)?.date ?? plannedDate;
    const alternativeDate = alternativeById.get(task.id)?.date ?? null;
    if (currentDate === alternativeDate) return [];
    return [{
      task,
      currentDate,
      alternativeDate,
      status: currentDate && alternativeDate
        ? 'moved'
        : alternativeDate
          ? 'added'
          : 'removed',
    }];
  });
  const deadlineRisks = new Map<string, WhatIfPreview['deadlineRisks'][number]>();
  for (const task of activeTasks) {
    const alternativeDate = alternativeById.get(task.id)?.date ?? null;
    const taskWithScenarioDeadline = scenarioTaskMap.get(task.id) ?? task;
    const missedDeadline = Boolean(
      taskWithScenarioDeadline.deadlineDate &&
      (!alternativeDate || alternativeDate > taskWithScenarioDeadline.deadlineDate) &&
      taskWithScenarioDeadline.deadlineDate <= horizonEnd
    );
    if (missedDeadline && taskWithScenarioDeadline.deadlineDate) {
      deadlineRisks.set(task.id, {
        taskId: task.id,
        title: task.title,
        plannedDate: alternativeDate,
        deadlineDate: taskWithScenarioDeadline.deadlineDate,
      });
    }
  }

  const tradeOffs: string[] = [];
  const baselineHours = Math.max(0.5, request.settings.dailyCapacityMinutes / 60);
  if (scenario.availableHoursPerDay < baselineHours) {
    tradeOffs.push(`Capacity falls from ${baselineHours} to ${scenario.availableHoursPerDay} hours per day.`);
  } else if (scenario.availableHoursPerDay > baselineHours) {
    tradeOffs.push(`The scenario adds ${scenario.availableHoursPerDay - baselineHours} hours of daily capacity.`);
  }
  const movedCount = differences.filter((difference) => difference.status === 'moved').length;
  const removedCount = differences.filter((difference) => difference.status === 'removed').length;
  if (movedCount > 0) tradeOffs.push(`${movedCount} task${movedCount === 1 ? '' : 's'} shift to different dates.`);
  if (removedCount > 0) tradeOffs.push(`${removedCount} task${removedCount === 1 ? '' : 's'} no longer fit in the schedule.`);
  if (Object.keys(deadlineOverrides).length > 0) {
    tradeOffs.push('Hypothetical deadlines are used for risk analysis only; applying this plan never changes task deadlines.');
  }
  if (alternative.warnings.length > 0) {
    tradeOffs.push('Some existing commitments or prerequisite orders conflict with the alternative plan.');
  }
  if (tradeOffs.length === 0) tradeOffs.push('The alternative plan has no date changes or capacity trade-offs for the selected tasks.');

  return {
    baseline,
    alternative: {
      ...alternative,
      explanation: 'What-if preview only. Your actual task dates and deadlines are unchanged until you explicitly apply the plan.',
    },
    differences,
    deadlineRisks: Array.from(deadlineRisks.values()),
    tradeOffs,
  };
}

export async function generateWhatIfPreviewAsync(
  request: ScheduleRequest,
  scenario: {
    availableHoursPerDay: number;
    plannedDateOverrides?: Record<string, string>;
    deadlineOverrides?: Record<string, string>;
    minimumPlannedDates?: Record<string, string>;
  }
): Promise<WhatIfPreview> {
  if (!configuredBackendUrl()) return generateWhatIfPreview(request, scenario);
  try {
    const response = await requestBackend<{ preview: unknown }>('what-if', {
      tasks: request.tasks.map((task) => task.id),
      allTasks: request.allTasks.map((task) => task.id),
      startDate: request.startDate,
      days: request.days,
      availableHoursPerDay: request.availableHoursPerDay,
      movableTaskIds: request.movableTaskIds ?? [],
      scenario,
    });
    if (!response.preview || typeof response.preview !== 'object') {
      throw new Error('The AI service returned an invalid what-if preview.');
    }
    const candidate = response.preview as Record<string, unknown>;
    const baseline = validateSchedulePreview(candidate.baseline, request.allTasks);
    const alternative = validateSchedulePreview(candidate.alternative, request.allTasks);
    const activeTasks = request.allTasks.filter((task) => task.status !== 'Completed');
    const baselineById = new Map(baseline.blocks.map((block) => [block.taskId, block.date]));
    const alternativeById = new Map(alternative.blocks.map((block) => [block.taskId, block.date]));
    const horizonEnd = addDaysToDateString(request.startDate, request.days - 1);
    const differences = activeTasks.flatMap((task): WhatIfDifference[] => {
      const currentDate = baselineById.get(task.id) ?? (
        task.plannedDate && task.plannedDate >= request.startDate && task.plannedDate <= horizonEnd
          ? task.plannedDate
          : null
      );
      const alternativeDate = alternativeById.get(task.id) ?? null;
      if (currentDate === alternativeDate) return [];
      return [{
        task,
        currentDate,
        alternativeDate,
        status: currentDate && alternativeDate ? 'moved' : alternativeDate ? 'added' : 'removed',
      }];
    });
    const deadlineRisks = activeTasks.flatMap((task) => {
      const deadlineDate = scenario.deadlineOverrides?.[task.id] ?? task.deadlineDate;
      const plannedDate = alternativeById.get(task.id) ?? null;
      if (!deadlineDate || deadlineDate > horizonEnd || (plannedDate && plannedDate <= deadlineDate)) return [];
      return [{ taskId: task.id, title: task.title, plannedDate, deadlineDate }];
    });
    const tradeOffs = candidate.tradeOffs;
    if (!Array.isArray(tradeOffs) || !tradeOffs.every((item) => typeof item === 'string')) {
      throw new Error('The AI service returned invalid scenario trade-offs.');
    }
    return { baseline, alternative, differences, deadlineRisks, tradeOffs };
  } catch (error) {
    if (
      error instanceof Error &&
      'status' in error &&
      error.status === 503 &&
      error.message.includes('AI service is not configured')
    ) {
      const localPreview = generateWhatIfPreview(request, scenario);
      return {
        ...localPreview,
        tradeOffs: [
          ...localPreview.tradeOffs,
          'AI is not configured on the backend; this preview uses the local schedule estimator.',
        ],
      };
    }
    throw error;
  }
}

export function parseWhatIfPrompt(
  text: string,
  tasks: Task[],
  today = getTodayDateString()
): WhatIfPromptHints {
  const hints: WhatIfPromptHints = {};
  const normalized = text.toLowerCase();
  const numberWords: Record<string, number> = {
    one: 1,
    two: 2,
    three: 3,
    four: 4,
    five: 5,
    six: 6,
  };
  const hoursMatch = /\b(\d+(?:\.\d+)?|one|two|three|four|five|six)\s+hours?\b/i.exec(normalized);
  if (hoursMatch) hints.availableHoursPerDay = Number(hoursMatch[1]) || numberWords[hoursMatch[1]];

  const datePhrase = /\b(?:day after tomorrow|tomorrow|today|next\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|by\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/i.exec(normalized)?.[0];
  if (datePhrase) {
    const weekday = /^(?:by\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)$/i.exec(datePhrase)?.[1];
    const resolved = resolveDeadline(weekday ? `next ${weekday}` : datePhrase, today);
    if (resolved) hints.startDate = resolved;
  } else if (/\bnext week\b/i.test(normalized)) {
    const [year, month, day] = today.split('-').map(Number);
    const weekday = new Date(year, month - 1, day).getDay();
    hints.startDate = addDaysToDateString(today, ((8 - weekday) % 7) || 7);
  }

  if (/\b(?:weekly|next week|by\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday))\b/i.test(normalized)) {
    const start = hints.startDate ?? today;
    const end = /\bby\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.exec(normalized)?.[1];
    if (end) {
      const target = resolveDeadline(`next ${end}`, today);
      if (target) hints.days = Math.min(14, Math.max(1, daysBetweenDates(start, target) + 1));
    } else {
      hints.days = 7;
    }
  } else if (hints.startDate) {
    hints.days = 1;
  }

  if (/\b(?:postpone|delay|push|move)\b/i.test(normalized)) {
    const matchingTask = tasks
      .filter((task) => task.status !== 'Completed')
      .map((task) => ({
        task,
        score: task.title.toLowerCase().split(/\W+/).filter((word) => word.length > 2 && normalized.includes(word)).length,
      }))
      .sort((a, b) => b.score - a.score)[0];
    if (matchingTask?.score) hints.taskIdToPostpone = matchingTask.task.id;
  }

  if (/\bfinish\b.*\b(?:all|every)\b.*\bpending\b|\bfinish all pending\b/i.test(normalized)) {
    hints.finishAllPendingByDate = hints.startDate ?? addDaysToDateString(today, 7);
    hints.days = Math.min(14, Math.max(1, daysBetweenDates(today, hints.finishAllPendingByDate) + 1));
    hints.startDate = today;
  }
  return hints;
}

function daysBetweenDates(start: string, end: string): number {
  const [startYear, startMonth, startDay] = start.split('-').map(Number);
  const [endYear, endMonth, endDay] = end.split('-').map(Number);
  return Math.round((Date.UTC(endYear, endMonth - 1, endDay) - Date.UTC(startYear, startMonth - 1, startDay)) / 86_400_000);
}

export function validateSchedulePreview(value: unknown, tasks: Task[]): SchedulePreview {
  if (!value || typeof value !== 'object') throw new Error('AI response must contain a schedule object.');
  const candidate = value as Record<string, unknown>;
  if (!isValidDateString(candidate.startDate) || !Number.isInteger(candidate.days) ||
    Number(candidate.days) < 1 || Number(candidate.days) > 14 || !Array.isArray(candidate.blocks) ||
    !Array.isArray(candidate.unscheduled) || !Array.isArray(candidate.warnings) ||
    typeof candidate.explanation !== 'string') {
    throw new Error('AI returned an invalid schedule structure.');
  }
  const taskMap = new Map(tasks.map((task) => [task.id, task]));
  const seenTaskIds = new Set<string>();
  const blocks = candidate.blocks.map((item, index): ScheduleBlock => {
    if (!item || typeof item !== 'object') throw new Error(`Schedule block ${index + 1} is invalid.`);
    const block = item as Record<string, unknown>;
    const startTime = block.startTime;
    const endTime = block.endTime;
    const start = typeof startTime === 'string' ? parseTime(startTime) : null;
    const end = typeof endTime === 'string' ? parseTime(endTime) : null;
    if (
      typeof block.taskId !== 'string' ||
      !taskMap.has(block.taskId) ||
      !isValidDateString(block.date) ||
      !dateIsWithinSchedule(block.date, candidate.startDate, Number(candidate.days)) ||
      start === null ||
      end === null ||
      end <= start ||
      !Number.isInteger(block.durationMinutes) ||
      Number(block.durationMinutes) !== end - start ||
      typeof block.rationale !== 'string' ||
      typeof block.isExisting !== 'boolean'
    ) {
      throw new Error(`Schedule block ${index + 1} contains invalid task or time data.`);
    }
    if (seenTaskIds.has(block.taskId)) throw new Error(`Task ${block.taskId} appears more than once in the schedule.`);
    seenTaskIds.add(block.taskId);
    return {
      taskId: block.taskId,
      date: block.date,
      startTime: startTime as string,
      endTime: endTime as string,
      durationMinutes: Number(block.durationMinutes),
      rationale: block.rationale,
      isExisting: block.isExisting,
    };
  });

  const byDate = new Map<string, ScheduleBlock[]>();
  for (const block of blocks) {
    const dayBlocks = byDate.get(block.date) ?? [];
    dayBlocks.push(block);
    byDate.set(block.date, dayBlocks);
  }
  for (const [date, dayBlocks] of byDate) {
    dayBlocks.sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (let index = 1; index < dayBlocks.length; index += 1) {
      if (dayBlocks[index].startTime < dayBlocks[index - 1].endTime) {
        throw new Error(`AI schedule has overlapping blocks on ${date}.`);
      }
    }
  }

  const unscheduled = candidate.unscheduled.map((item, index) => {
    if (!item || typeof item !== 'object') throw new Error(`Unscheduled task ${index + 1} is invalid.`);
    const entry = item as Record<string, unknown>;
    if (typeof entry.taskId !== 'string' || !taskMap.has(entry.taskId) ||
      typeof entry.reason !== 'string') {
      throw new Error(`Unscheduled task ${index + 1} contains invalid data.`);
    }
    return { taskId: entry.taskId, reason: entry.reason };
  });
  if (!candidate.warnings.every((warning) => typeof warning === 'string')) {
    throw new Error('AI schedule warnings must be text.');
  }

  return {
    startDate: candidate.startDate as string,
    days: Number(candidate.days),
    blocks,
    unscheduled,
    warnings: candidate.warnings as string[],
    explanation: candidate.explanation as string,
  };
}

function dateIsWithinSchedule(date: unknown, startDate: unknown, days: number): boolean {
  if (!isValidDateString(date) || !isValidDateString(startDate)) return false;
  const endDate = addDaysToDateString(startDate, days - 1);
  return date >= startDate && date <= endDate;
}

function configuredBackendUrl(): string | null {
  const configured = viteEnv.VITE_AI_BACKEND_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (!cloudAuthEnabled) return null;
  return (viteEnv.VITE_API_URL?.trim() || '/api').replace(/\/+$/, '');
}

async function requestBackend<T>(action: string, payload: unknown): Promise<T> {
  const baseUrl = configuredBackendUrl();
  if (!baseUrl) throw new Error('AI backend is not configured.');
  const token = await getAccessToken();
  const response = await fetch(`${baseUrl}/ai/${action}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: string } | null;
    const error = new Error(body?.message ?? `AI service returned HTTP ${response.status}.`);
    Object.assign(error, { status: response.status });
    throw error;
  }
  return response.json() as Promise<T>;
}

function validateWorkflowAssistantResult(value: unknown): WorkflowAssistantResult {
  if (!value || typeof value !== 'object') throw new Error('The AI service returned an invalid chat response.');
  const result = value as Record<string, unknown>;
  if (typeof result.responseText !== 'string' || !result.responseText.trim()) {
    throw new Error('The AI service returned an invalid chat response.');
  }
  if (result.action === 'answer') return { action: 'answer', responseText: result.responseText };
  if (
    result.action === 'priorities' &&
    Array.isArray(result.taskIds) &&
    result.taskIds.every((id) => typeof id === 'string')
  ) {
    return { action: 'priorities', responseText: result.responseText, taskIds: result.taskIds };
  }
  if (
    result.action === 'workload' &&
    ['activeCount', 'estimatedMinutes', 'capacityMinutes', 'overdueCount'].every((key) =>
      Number.isFinite(result[key])
    )
  ) {
    return {
      action: 'workload',
      responseText: result.responseText,
      activeCount: result.activeCount as number,
      estimatedMinutes: result.estimatedMinutes as number,
      capacityMinutes: result.capacityMinutes as number,
      overdueCount: result.overdueCount as number,
    };
  }
  throw new Error('The AI service returned an unsupported chat response.');
}

export function isAiBackendConfigured(): boolean {
  return Boolean(configuredBackendUrl());
}

export async function analyzeProgressWithAi(
  period: 'day' | 'week',
  today = getTodayDateString()
): Promise<AiProgressInsights | null> {
  if (!configuredBackendUrl()) return null;
  const response = await requestBackend<{ insights: unknown }>('analyze-progress', { period, today });
  if (!response.insights || typeof response.insights !== 'object') {
    throw new Error('The AI service returned invalid progress insights.');
  }
  const insights = response.insights as Record<string, unknown>;
  if (
    typeof insights.summary !== 'string' ||
    !Array.isArray(insights.recommendations) ||
    !insights.recommendations.every((item) => typeof item === 'string') ||
    !Array.isArray(insights.risks) ||
    !insights.risks.every((item) => typeof item === 'string')
  ) {
    throw new Error('The AI service returned invalid progress insights.');
  }
  return {
    summary: insights.summary,
    recommendations: insights.recommendations,
    risks: insights.risks,
  };
}

export async function generateTaskSuggestions(
  text: string,
  today = getTodayDateString()
): Promise<TaskSuggestion[]> {
  const backendUrl = configuredBackendUrl();
  if (!backendUrl) return validateTaskSuggestions(parseNaturalLanguageTasks(text, today));
  const response = await requestBackend<{ suggestions: unknown }>('create-task', { text, today });
  return validateTaskSuggestions(response.suggestions);
}

export async function generateSchedule(request: ScheduleRequest): Promise<SchedulePreview> {
  if (!configuredBackendUrl()) return generateMockSchedule(request);
  const response = await requestBackend<{ schedule: unknown }>(
    request.movableTaskIds?.length ? 'reschedule' : 'generate-schedule',
    {
    tasks: request.tasks.map((task) => task.id),
    allTasks: request.allTasks.map((task) => task.id),
    startDate: request.startDate,
    days: request.days,
    availableHoursPerDay: request.availableHoursPerDay,
    movableTaskIds: request.movableTaskIds ?? [],
    }
  );
  return validateSchedulePreview(response.schedule, request.allTasks);
}

export async function processAssistantRequest(
  text: string,
  tasks: Task[],
  dailyPlans: DailyPlan[],
  settings: WorkloadSettings,
  today = getTodayDateString()
): Promise<WorkflowAssistantResult> {
  const normalized = text.toLowerCase();
  const taskCreationIntent =
    /\b(?:i have|i've got)\b|\b(?:add|create)\b.*\b(?:task|assignment|test|project|report|lab|exam)\b/i.test(text);
  if (taskCreationIntent) {
    const suggestions = await generateTaskSuggestions(text, today);
    if (suggestions.length > 0) {
      return {
        action: 'create_tasks',
        responseText: `I extracted ${suggestions.length} task suggestion${suggestions.length === 1 ? '' : 's'}. Review the details below, then confirm before I add anything.`,
        suggestions,
      };
    }
  }

  const activeTasks = tasks.filter((task) => task.status !== 'Completed');
  const isWorkloadQuestion = /\b(workload|capacity|how much|overloaded|load)\b/.test(normalized);
  const isPriorityQuestion = /\b(priorit\w*|what should i do|most important)\b/.test(normalized);
  const isReschedule = /\b(reschedule|rebalance|missed|move pending)\b/.test(normalized);
  const isWeekly = /\b(week|weekly)\b/.test(normalized);
  const isScheduleRequest = /\b(schedule|plan|reschedule|rebalance|missed|move pending)\b/.test(normalized);
  if (configuredBackendUrl() && (isWorkloadQuestion || isPriorityQuestion || !isScheduleRequest)) {
    const response = await requestBackend<unknown>('chat', { text, today });
    return validateWorkflowAssistantResult(response);
  }
  if (isWorkloadQuestion) {
    const estimatedMinutes = activeTasks.reduce(
      (total, task) => total + (task.estimatedDurationMinutes ?? settings.defaultEstimatedDurationMinutes),
      0
    );
    return {
      action: 'workload',
      responseText: 'Here is the current workload snapshot from your saved tasks.',
      activeCount: activeTasks.length,
      estimatedMinutes,
      capacityMinutes: settings.dailyCapacityMinutes,
      overdueCount: activeTasks.filter((task) => Boolean(task.deadlineDate && task.deadlineDate < today)).length,
    };
  }

  if (isPriorityQuestion) {
    const priorityTasks = sortTasks(activeTasks).slice(0, 5);
    return {
      action: 'priorities',
      responseText: priorityTasks.length
        ? 'These tasks rank highest by deadline proximity and priority. You can inspect each task before acting.'
        : 'There are no unfinished tasks to prioritize.',
      taskIds: priorityTasks.map((task) => task.id),
    };
  }

  if (!isScheduleRequest && !configuredBackendUrl()) {
    return {
      action: 'answer',
      responseText: 'I can help with task suggestions, prioritization, workload, and schedule plans. Connect the Gemini backend for open-ended workflow questions.',
    };
  }
  const days = isWeekly || isReschedule ? 7 : 1;
  const request: ScheduleRequest = {
    tasks: activeTasks,
    allTasks: activeTasks,
    dailyPlans,
    startDate: today,
    days,
    availableHoursPerDay: settings.dailyCapacityMinutes / 60,
    settings,
    movableTaskIds: isReschedule ? activeTasks.map((task) => task.id) : [],
  };
  const schedule = await generateSchedule(request);
  const action = isReschedule
    ? 'reschedule'
    : isWeekly
      ? 'weekly'
      : 'daily';
  const responseText = action === 'reschedule'
    ? 'I prepared a revised plan for unfinished tasks. Existing dates are only changed after you review and apply it.'
    : action === 'weekly'
      ? 'I distributed unfinished work across the next week, respecting your workday and daily capacity.'
      : 'I prepared a time-blocked plan for today, preserving tasks already on the calendar.';
  return { action: 'schedule', responseText, schedule };
}
