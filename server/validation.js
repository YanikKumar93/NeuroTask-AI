import { z } from 'zod';

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Date must be a real calendar date.');
const priority = z.enum(['Low', 'Medium', 'High', 'Critical']);

export const collectionSchema = z.object({
  items: z.array(z.record(z.string(), z.unknown())).max(10000),
}).strict();

export const itemSchema = z.object({
  item: z.record(z.string(), z.unknown()),
}).strict();

export const preferenceSchema = z.object({
  value: z.unknown(),
}).strict();

const identifier = z.string().min(1).max(200);
const optionalDate = dateOnly.nullable().optional();
const taskSchema = z.object({
  id: identifier,
  title: z.string().trim().min(1).max(200),
  description: z.string().max(20000),
  status: z.enum(['Not Started', 'In Progress', 'Completed', 'On Hold']),
  priority,
  categoryId: identifier.nullable(),
  projectId: identifier.nullable(),
  goalId: identifier.nullable().optional(),
  startDate: optionalDate,
  plannedDate: optionalDate,
  deadlineDate: optionalDate,
  estimatedDurationMinutes: z.number().int().min(0).max(10080).nullable(),
  dependsOnTaskIds: z.array(identifier).max(1000).optional(),
}).passthrough();

const resourceSchemas = {
  tasks: taskSchema,
  projects: z.object({
    id: identifier,
    name: z.string().trim().min(1).max(200),
    priority,
    status: z.enum(['Not Started', 'In Progress', 'Completed', 'On Hold']),
    startDate: optionalDate,
    deadline: optionalDate,
  }).passthrough(),
  categories: z.object({
    id: identifier,
    name: z.string().trim().min(1).max(100),
    color: z.string().min(1).max(100),
  }).passthrough(),
  history: z.object({
    id: identifier,
    entityType: z.string().min(1).max(50),
    entityId: identifier,
    type: z.string().min(1).max(100),
    timestamp: z.string().datetime({ offset: true }),
  }).passthrough(),
  notifications: z.object({
    id: identifier,
    type: z.string().min(1).max(100),
    title: z.string().min(1).max(300),
    body: z.string().max(5000),
    timestamp: z.string().datetime({ offset: true }),
  }).passthrough(),
  schedules: z.object({
    date: dateOnly,
    taskIds: z.array(identifier).max(1000),
    goals: z.array(z.record(z.string(), z.unknown())).max(100),
    notes: z.string().max(10000),
  }).passthrough(),
  'daily-records': z.object({ date: dateOnly }).passthrough(),
  'focus-sessions': z.object({
    id: identifier,
    startedAt: z.string().datetime({ offset: true }),
    completedAt: z.string().datetime({ offset: true }),
    durationMinutes: z.number().int().positive().max(1440),
    taskId: identifier.nullable(),
    projectId: identifier.nullable(),
  }).passthrough(),
  goals: z.object({
    id: identifier,
    title: z.string().trim().min(1).max(120),
    targetDate: optionalDate,
    milestones: z.array(z.object({
      id: identifier,
      title: z.string().trim().min(1).max(200),
      dueDate: optionalDate,
      completedAt: z.string().datetime({ offset: true }).nullable(),
    }).passthrough()).max(1000),
  }).passthrough(),
};

export function validateResourceItems(resource, items) {
  const schema = resourceSchemas[resource];
  if (!schema) throw new Error('Unsupported resource.');
  return items.map((item) => schema.parse(item));
}

export const parseTasksRequestSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  today: dateOnly.optional(),
}).strict();

export const aiChatRequestSchema = z.object({
  text: z.string().trim().min(1).max(5000),
  today: dateOnly.optional(),
}).strict();

export const aiChatResponseSchema = z.object({
  responseText: z.string().trim().min(1).max(4000),
  taskIds: z.array(identifier).max(20).default([]),
}).strict();

export const progressRequestSchema = z.object({
  period: z.enum(['day', 'week']),
  today: dateOnly.optional(),
}).strict();

export const progressInsightsSchema = z.object({
  summary: z.string().trim().min(1).max(2000),
  recommendations: z.array(z.string().trim().min(1).max(500)).max(8),
  risks: z.array(z.string().trim().min(1).max(500)).max(8),
}).strict();

export const scheduleRequestSchema = z.object({
  tasks: z.array(z.string().min(1).max(200)).max(500),
  allTasks: z.array(z.string().min(1).max(200)).max(1000).optional(),
  startDate: dateOnly,
  days: z.number().int().min(1).max(14),
  availableHoursPerDay: z.number().min(0.5).max(24),
  movableTaskIds: z.array(z.string().min(1).max(200)).max(500).optional(),
}).strict();

export const whatIfRequestSchema = z.object({
  tasks: z.array(z.string().min(1).max(200)).max(500),
  allTasks: z.array(z.string().min(1).max(200)).max(1000).optional(),
  startDate: dateOnly,
  days: z.number().int().min(1).max(14),
  availableHoursPerDay: z.number().min(0.5).max(24),
  movableTaskIds: z.array(z.string().min(1).max(200)).max(500).optional(),
  scenario: z.object({
    availableHoursPerDay: z.number().min(0.5).max(24),
    plannedDateOverrides: z.record(z.string().min(1), dateOnly).optional(),
    deadlineOverrides: z.record(z.string().min(1), dateOnly).optional(),
    minimumPlannedDates: z.record(z.string().min(1), dateOnly).optional(),
  }).strict(),
}).strict();

export const suggestionSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).default(''),
  categoryName: z.string().max(100).nullable().default(null),
  deadlineDate: dateOnly.nullable().default(null),
  estimatedDurationMinutes: z.number().int().min(5).max(1440),
  priority,
});

export const schedulePreviewSchema = z.object({
  startDate: dateOnly,
  days: z.number().int().min(1).max(14),
  blocks: z.array(z.object({
    taskId: z.string().min(1),
    date: dateOnly,
    startTime: z.string().regex(/^\d{2}:\d{2}$/),
    endTime: z.string().regex(/^\d{2}:\d{2}$/),
    durationMinutes: z.number().int().min(1).max(1440),
    rationale: z.string().max(1000),
    isExisting: z.boolean(),
  })),
  unscheduled: z.array(z.object({
    taskId: z.string().min(1),
    reason: z.string().max(1000),
  })),
  warnings: z.array(z.string().max(1000)).max(50),
  explanation: z.string().max(4000),
}).strict();

export function validateScheduleAgainstTasks(schedule, taskIds, request, tasks = []) {
  const parsed = schedulePreviewSchema.parse(schedule);
  const availableTaskIds = new Set(taskIds);
  if (parsed.startDate !== request.startDate || parsed.days !== request.days) {
    throw new Error('Generated schedule dates do not match the requested horizon.');
  }
  const seen = new Set();
  const byDate = new Map();
  const taskMap = new Map(tasks.map((task) => [task.id, task]));
  const lastDate = new Date(`${request.startDate}T00:00:00.000Z`);
  lastDate.setUTCDate(lastDate.getUTCDate() + request.days - 1);
  const lastDateString = lastDate.toISOString().slice(0, 10);
  for (const block of parsed.blocks) {
    if (!availableTaskIds.has(block.taskId)) throw new Error('Generated schedule references an unavailable task.');
    if (block.date < request.startDate || block.date > lastDateString) throw new Error('Generated schedule has a date outside the requested range.');
    if (seen.has(block.taskId)) throw new Error('Generated schedule contains a task more than once.');
    seen.add(block.taskId);
    const start = timeToMinutes(block.startTime);
    const end = timeToMinutes(block.endTime);
    if (start === null || end === null || end <= start || end - start !== block.durationMinutes) {
      throw new Error('Generated schedule contains an invalid time block.');
    }
    const dateBlocks = byDate.get(block.date) ?? [];
    dateBlocks.push({ start, end });
    byDate.set(block.date, dateBlocks);
  }
  for (const dateBlocks of byDate.values()) {
    dateBlocks.sort((left, right) => left.start - right.start);
    for (let index = 1; index < dateBlocks.length; index += 1) {
      if (dateBlocks[index].start < dateBlocks[index - 1].end) {
        throw new Error('Generated schedule contains overlapping blocks.');
      }
      const blockByTaskId = new Map(parsed.blocks.map((block) => [block.taskId, block]));
      for (const task of tasks) {
        const taskBlock = blockByTaskId.get(task.id);
        if (!taskBlock) continue;
        for (const dependencyId of task.dependsOnTaskIds ?? []) {
          const prerequisite = taskMap.get(dependencyId);
          if (!prerequisite) throw new Error('Generated schedule references a missing prerequisite task.');
          if (prerequisite.status === 'Completed') continue;
          const prerequisiteBlock = blockByTaskId.get(dependencyId);
          if (prerequisiteBlock) {
            if (
              prerequisiteBlock.date > taskBlock.date ||
              (prerequisiteBlock.date === taskBlock.date && prerequisiteBlock.endTime > taskBlock.startTime)
            ) {
              throw new Error('Generated schedule places a task before its prerequisite.');
            }
          } else if (!prerequisite.plannedDate || prerequisite.plannedDate >= taskBlock.date) {
            throw new Error('Generated schedule does not place an unfinished prerequisite first.');
          }
        }
      }
    }
  }
  for (const item of parsed.unscheduled) {
    if (!availableTaskIds.has(item.taskId)) throw new Error('Generated schedule references an unavailable task.');
    if (seen.has(item.taskId)) throw new Error('A task cannot be both scheduled and unscheduled.');
    seen.add(item.taskId);
  }
  if (taskIds.some((taskId) => !seen.has(taskId))) throw new Error('Generated schedule omitted one or more requested tasks.');
  return parsed;
}

function timeToMinutes(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}
