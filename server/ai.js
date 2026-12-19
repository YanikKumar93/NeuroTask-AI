import { randomUUID } from 'node:crypto';
import { generateGeminiJson } from './geminiService.js';
import {
  aiChatResponseSchema,
  progressInsightsSchema,
  progressRequestSchema,
  suggestionSchema,
  scheduleRequestSchema,
  validateScheduleAgainstTasks,
} from './validation.js';

export async function callStructuredModel({ apiKey, model, system, prompt, createClient }) {
  return generateGeminiJson({ apiKey, model, system, prompt, createClient });
}

function parseAiOutput(schema, output) {
  try {
    return schema.parse(output);
  } catch {
    throw Object.assign(new Error('Gemini returned data that did not match the required format. Please try again.'), { status: 502 });
  }
}

async function getUserRows(db, table, userId) {
  const { data, error } = await db.from(table).select('payload').eq('user_id', userId);
  if (error) throw error;
  return (data ?? []).map((row) => row.payload);
}

async function getUserWorkloadSettings(db, userId) {
  const { data, error } = await db
    .from('user_preferences')
    .select('payload')
    .eq('user_id', userId)
    .eq('id', 'app_settings')
    .maybeSingle();
  if (error) throw error;
  return data?.payload?.workload ?? {};
}

export async function extractTaskSuggestions({ modelConfig, text, today }) {
  const result = await callStructuredModel({
    ...modelConfig,
    system: [
      'Extract only tasks explicitly described by the user. Never invent deadlines.',
      'Return JSON with a "suggestions" array. Each entry must have title, description, categoryName, deadlineDate, estimatedDurationMinutes, and priority.',
      `Use YYYY-MM-DD dates relative to today ${today}. Use priority Low, Medium, High, or Critical.`,
      'Estimated duration must be an integer from 5 to 1440 minutes.',
    ].join(' '),
    prompt: text,
  });
  const entries = Array.isArray(result?.suggestions) ? result.suggestions : [];
  return entries.map((entry) => ({
    id: randomUUID(),
    ...parseAiOutput(suggestionSchema, entry),
  }));
}

export async function answerWorkflowQuestion({ modelConfig, text, today, db, userId }) {
  const [tasks, dailyPlans, settings] = await Promise.all([
    getUserRows(db, 'tasks', userId),
    getUserRows(db, 'schedules', userId),
    getUserWorkloadSettings(db, userId),
  ]);
  const activeTasks = tasks.filter((task) => task.status !== 'Completed');
  const estimatedMinutes = activeTasks.reduce(
    (total, task) => total + (Number(task.estimatedDurationMinutes) || Number(settings.defaultEstimatedDurationMinutes) || 30),
    0
  );
  const capacityMinutes = Number(settings.dailyCapacityMinutes) || 480;
  const overdueCount = activeTasks.filter((task) => task.deadlineDate && task.deadlineDate < today).length;
  const result = parseAiOutput(aiChatResponseSchema, await callStructuredModel({
    ...modelConfig,
    system: [
      'You are NeuroTask AI, a concise workflow assistant.',
      'Use only the supplied authenticated user data to answer questions about their tasks and schedules. Do not invent tasks, deadlines, completion history, or facts.',
      'For prioritization questions, return task IDs only from the provided task list, ordered by urgency and importance.',
      'Return JSON exactly as {responseText:string,taskIds:string[]}. Return an empty taskIds array unless the user asks what to prioritize or which tasks matter most.',
      'Do not modify, create, reschedule, or apply anything. Suggestions require explicit user confirmation.',
    ].join(' '),
    prompt: JSON.stringify({
      message: text,
      today,
      tasks: tasks.slice(0, 250).map((task) => ({
        id: task.id,
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        plannedDate: task.plannedDate,
        deadlineDate: task.deadlineDate,
        estimatedDurationMinutes: task.estimatedDurationMinutes,
        dependsOnTaskIds: task.dependsOnTaskIds ?? [],
      })),
      dailyPlans: dailyPlans.slice(0, 100),
    }),
  }));
  const activeTaskIds = new Set(activeTasks.slice(0, 250).map((task) => task.id));
  const taskIds = [...new Set(result.taskIds.filter((id) => activeTaskIds.has(id)))].slice(0, 10);
  const isWorkloadQuestion = /\b(workload|capacity|how much|overloaded|load)\b/i.test(text);
  const isPriorityQuestion = /\b(priorit\w*|what should i do|most important)\b/i.test(text);
  const answer = {
    action: 'answer',
    responseText: result.responseText,
  };
  const actionResult = isPriorityQuestion
    ? { ...answer, action: 'priorities', taskIds }
    : isWorkloadQuestion
      ? {
          ...answer,
          action: 'workload',
          activeCount: activeTasks.length,
          estimatedMinutes,
          capacityMinutes,
          overdueCount,
        }
      : answer;
  const { error } = await db.from('ai_interactions').insert({
    user_id: userId,
    action: 'chat',
    model: modelConfig.model,
    input_summary: text.slice(0, 300),
    result: actionResult,
  });
  if (error) throw error;
  return actionResult;
}

export async function analyzeUserProgress({ modelConfig, body, db, userId }) {
  const input = progressRequestSchema.parse(body);
  const today = input.today ?? new Date().toISOString().slice(0, 10);
  const [tasks, history, focusSessions, dailyPlans, settings] = await Promise.all([
    getUserRows(db, 'tasks', userId),
    getUserRows(db, 'history_events', userId),
    getUserRows(db, 'focus_sessions', userId),
    getUserRows(db, 'schedules', userId),
    getUserWorkloadSettings(db, userId),
  ]);
  const start = new Date(`${today}T00:00:00.000Z`);
  start.setUTCDate(start.getUTCDate() - (input.period === 'week' ? 6 : 0));
  const startDate = start.toISOString().slice(0, 10);
  const periodHistory = history.filter((event) => {
    const date = String(event.timestamp ?? '').slice(0, 10);
    return date >= startDate && date <= today;
  });
  const periodSessions = focusSessions.filter((session) => {
    const date = String(session.completedAt ?? '').slice(0, 10);
    return date >= startDate && date <= today;
  });
  const activeTasks = tasks.filter((task) => task.status !== 'Completed');
  const completedEvents = periodHistory.filter((event) => /completed/i.test(String(event.type ?? '')));
  const estimatedMinutes = activeTasks.reduce(
    (total, task) => total + (Number(task.estimatedDurationMinutes) || Number(settings.defaultEstimatedDurationMinutes) || 30),
    0
  );
  const context = {
    period: input.period,
    startDate,
    endDate: today,
    recordedCompletions: completedEvents.length,
    activeTasks: activeTasks.length,
    overdueTasks: activeTasks.filter((task) => task.deadlineDate && task.deadlineDate < today).map((task) => ({
      title: task.title,
      deadlineDate: task.deadlineDate,
      priority: task.priority,
    })),
    upcomingDeadlines: activeTasks.filter((task) => task.deadlineDate && task.deadlineDate >= today).slice(0, 30).map((task) => ({
      title: task.title,
      deadlineDate: task.deadlineDate,
      priority: task.priority,
      status: task.status,
    })),
    estimatedPendingMinutes: estimatedMinutes,
    dailyCapacityMinutes: Number(settings.dailyCapacityMinutes) || 480,
    focusSessionCount: periodSessions.length,
    focusMinutes: periodSessions.reduce((total, session) => total + (Number(session.durationMinutes) || 0), 0),
    history: periodHistory.slice(-300).map((event) => ({
      type: event.type,
      title: event.title,
      timestamp: event.timestamp,
    })),
    dailyPlans: dailyPlans.filter((plan) => plan.date >= startDate && plan.date <= today).slice(0, 14),
  };
  const insights = parseAiOutput(progressInsightsSchema, await callStructuredModel({
    ...modelConfig,
    system: [
      'Analyze actual NeuroTask AI productivity data and provide grounded coaching.',
      'Do not invent metrics, task details, or trends; distinguish recorded facts from recommendations.',
      'Return JSON exactly as {summary:string,recommendations:string[],risks:string[]}.',
      'Keep the summary concise, recommendations actionable, and risks limited to evidence in the supplied data.',
    ].join(' '),
    prompt: JSON.stringify(context),
  }));
  const { error } = await db.from('ai_interactions').insert({
    user_id: userId,
    action: 'analyze-progress',
    model: modelConfig.model,
    input_summary: `${input.period} report for ${startDate} through ${today}`,
    result: insights,
  });
  if (error) throw error;
  return insights;
}

export async function generateUserSchedule({ modelConfig, body, db, userId, action = 'generate-schedule', scenario = null }) {
  const request = scheduleRequestSchema.parse(body);
  const requestedIds = [...new Set([...(request.tasks ?? []), ...(request.allTasks ?? [])])];
  if (requestedIds.length === 0) {
    return {
      startDate: request.startDate,
      days: request.days,
      blocks: [],
      unscheduled: [],
      warnings: [],
      explanation: 'There are no eligible tasks in your saved workspace for this schedule.',
    };
  }

  const { data: savedTasks, error: taskError } = await db
    .from('tasks')
    .select('id,payload')
    .eq('user_id', userId)
    .in('id', requestedIds);
  if (taskError) throw taskError;
  const taskMap = new Map((savedTasks ?? []).map((row) => [row.id, row.payload]));
  if (requestedIds.some((id) => !taskMap.has(id))) {
    throw Object.assign(new Error('One or more requested tasks are not in your saved workspace.'), { status: 400 });
  }
  const selectedTasks = request.tasks
    .map((id) => taskMap.get(id))
    .filter((task) => task && task.status !== 'Completed');
  const allTasks = (request.allTasks ?? request.tasks)
    .map((id) => taskMap.get(id))
    .filter(Boolean);
  if (selectedTasks.length === 0) {
    return {
      startDate: request.startDate,
      days: request.days,
      blocks: [],
      unscheduled: [],
      warnings: [],
      explanation: 'There are no unfinished selected tasks to schedule.',
    };
  }
  const taskIds = new Set(allTasks.map((task) => task.id));
  for (const id of [
    ...Object.keys(scenario?.plannedDateOverrides ?? {}),
    ...Object.keys(scenario?.deadlineOverrides ?? {}),
    ...Object.keys(scenario?.minimumPlannedDates ?? {}),
  ]) {
    if (!taskIds.has(id)) throw Object.assign(new Error('Hypothetical changes may only refer to your saved tasks.'), { status: 400 });
  }

  const { data: plans, error: plansError } = await db
    .from('schedules')
    .select('payload')
    .eq('user_id', userId);
  if (plansError) throw plansError;
  const horizonEnd = new Date(`${request.startDate}T00:00:00.000Z`);
  horizonEnd.setUTCDate(horizonEnd.getUTCDate() + request.days - 1);
  const finalDate = horizonEnd.toISOString().slice(0, 10);
  const dailyPlans = (plans ?? [])
    .map((row) => row.payload)
    .filter((plan) => plan.date >= request.startDate && plan.date <= finalDate);

  const { data: preferences, error: preferencesError } = await db
    .from('user_preferences')
    .select('payload')
    .eq('user_id', userId)
    .eq('id', 'app_settings')
    .maybeSingle();
  if (preferencesError) throw preferencesError;
  const settings = preferences?.payload?.workload ?? null;

  const result = await callStructuredModel({
    ...modelConfig,
    system: [
      'Create a realistic non-overlapping schedule using only the supplied saved tasks.',
      'Respect task deadlines, priority, estimated durations, existing commitments, task dependencies, daily capacity, and already planned work.',
      'Do not change any deadline. Never invent task IDs. Return JSON matching {schedule:{startDate,days,blocks:[{taskId,date,startTime,endTime,durationMinutes,rationale,isExisting}],unscheduled:[{taskId,reason}],warnings,explanation}}.',
      'Time values must use local 24-hour HH:mm. The schedule is a proposal only and is never applied automatically.',
    ].join(' '),
    prompt: JSON.stringify({
      action,
      startDate: request.startDate,
      days: request.days,
      availableHoursPerDay: request.availableHoursPerDay,
      settings,
      movableTaskIds: request.movableTaskIds ?? [],
      hypotheticalScenario: scenario,
      tasks: selectedTasks,
      allTasks,
      dailyPlans,
    }),
  });
  const schedule = result?.schedule ?? result;
  let validated;
  try {
    validated = validateScheduleAgainstTasks(schedule, selectedTasks.map((task) => task.id), request, allTasks);
  } catch {
    throw Object.assign(new Error('Gemini generated a schedule that did not pass validation. Please regenerate the plan.'), { status: 502 });
  }

  const interaction = {
    user_id: userId,
    action,
    model: modelConfig.model,
    input_summary: `${selectedTasks.length} saved task(s), ${request.days}-day horizon`,
    result: validated,
  };
  const { error: logError } = await db.from('ai_interactions').insert(interaction);
  if (logError) throw logError;
  return validated;
}
