import cors from 'cors';
import express from 'express';
import { createClient } from '@supabase/supabase-js';
import {
  analyzeUserProgress,
  answerWorkflowQuestion,
  extractTaskSuggestions,
  generateUserSchedule,
} from './ai.js';
import { DEFAULT_GEMINI_MODEL } from './geminiService.js';
import {
  aiChatRequestSchema,
  collectionSchema,
  itemSchema,
  parseTasksRequestSchema,
  preferenceSchema,
  progressRequestSchema,
  validateResourceItems,
  whatIfRequestSchema,
} from './validation.js';

const RESOURCES = {
  tasks: { table: 'tasks', id: (item) => item.id },
  projects: { table: 'projects', id: (item) => item.id },
  categories: { table: 'categories', id: (item) => item.id },
  history: { table: 'history_events', id: (item) => item.id },
  notifications: { table: 'notifications', id: (item) => item.id },
  schedules: { table: 'schedules', id: (item) => item.date },
  'daily-records': { table: 'daily_productivity_records', id: (item) => item.date },
  'focus-sessions': { table: 'focus_sessions', id: (item) => item.id },
  goals: { table: 'goals', id: (item) => item.id },
};

const nowIso = () => new Date().toISOString();
const apiError = (status, message) => Object.assign(new Error(message), { status });
const getModelConfig = (env, createClient) => ({
  apiKey: env.GEMINI_API_KEY,
  model: env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
  ...(createClient ? { createClient } : {}),
});

function validateItems(resource, items, getId) {
  const parsed = collectionSchema.parse({ items });
  const validItems = validateResourceItems(resource, parsed.items);
  const ids = new Set();
  for (const item of validItems) {
    const id = getId(item);
    if (typeof id !== 'string' || id.length < 1 || id.length > 200) {
      throw apiError(400, 'Every record must have a valid identifier.');
    }
    if (ids.has(id)) throw apiError(400, 'Duplicate record identifiers are not allowed.');
    ids.add(id);
  }
  return validItems;
}

function toRow(resource, item, userId) {
  const common = { id: RESOURCES[resource].id(item), user_id: userId, payload: item };
  switch (resource) {
    case 'tasks':
      return {
        ...common,
        title: String(item.title ?? ''),
        status: String(item.status ?? 'Not Started'),
        priority: String(item.priority ?? 'Medium'),
        category_id: item.categoryId ?? null,
        project_id: item.projectId ?? null,
        goal_id: item.goalId ?? null,
        start_date: item.startDate ?? null,
        planned_date: item.plannedDate ?? null,
        deadline_date: item.deadlineDate ?? null,
        estimated_duration_minutes: item.estimatedDurationMinutes ?? null,
        created_at: item.createdAt ?? nowIso(),
        updated_at: item.updatedAt ?? nowIso(),
      };
    case 'projects':
    case 'categories':
      return {
        ...common,
        name: String(item.name ?? ''),
        created_at: item.createdAt ?? nowIso(),
        updated_at: item.updatedAt ?? nowIso(),
      };
    case 'goals':
      return {
        ...common,
        title: String(item.title ?? ''),
        target_date: item.targetDate ?? null,
        created_at: item.createdAt ?? nowIso(),
        updated_at: item.updatedAt ?? nowIso(),
      };
    case 'schedules':
      return { ...common, schedule_date: item.date, updated_at: item.updatedAt ?? nowIso() };
    case 'daily-records':
      return { ...common, record_date: item.date, created_at: item.createdAt ?? nowIso() };
    case 'focus-sessions':
      return {
        ...common,
        task_id: item.taskId ?? null,
        project_id: item.projectId ?? null,
        started_at: item.startedAt,
        completed_at: item.completedAt,
        duration_minutes: item.durationMinutes,
      };
    case 'history':
      return {
        ...common,
        entity_type: String(item.entityType ?? 'task'),
        entity_id: String(item.entityId ?? ''),
        event_type: String(item.type ?? 'task_updated'),
        occurred_at: item.timestamp ?? nowIso(),
      };
    case 'notifications':
      return {
        ...common,
        task_id: item.taskId ?? null,
        dedupe_key: item.dedupeKey ?? null,
        notification_type: item.type ?? null,
        created_at: item.timestamp ?? nowIso(),
      };
    default:
      return common;
  }
}

async function syncTaskDependencies(db, userId, tasks) {
  const taskIds = new Set(tasks.map((task) => task.id));
  const links = [];
  const dependents = new Map(tasks.map((task) => [task.id, []]));
  const dependencyCounts = new Map(tasks.map((task) => [task.id, 0]));
  for (const task of tasks) {
    const dependencyIds = task.dependsOnTaskIds ?? [];
    if (!Array.isArray(dependencyIds) || !dependencyIds.every((id) => typeof id === 'string')) {
      throw apiError(400, 'Task dependencies must be a list of task identifiers.');
    }
    for (const dependencyId of dependencyIds) {
      if (!taskIds.has(dependencyId)) throw apiError(400, 'A task dependency is missing from this user workspace.');
      if (dependencyId === task.id) throw apiError(400, 'A task cannot depend on itself.');
      links.push({ user_id: userId, task_id: task.id, depends_on_task_id: dependencyId });
      dependents.get(dependencyId).push(task.id);
      dependencyCounts.set(task.id, dependencyCounts.get(task.id) + 1);
    }
  }
  const ready = [...dependencyCounts.entries()].filter(([, count]) => count === 0).map(([id]) => id);
  let orderedCount = 0;
  while (ready.length) {
    const current = ready.pop();
    orderedCount += 1;
    for (const dependentId of dependents.get(current)) {
      const count = dependencyCounts.get(dependentId) - 1;
      dependencyCounts.set(dependentId, count);
      if (count === 0) ready.push(dependentId);
    }
  }
  if (orderedCount !== tasks.length) throw apiError(400, 'Task dependencies cannot contain cycles.');
  const { error: deleteError } = await db.from('task_dependencies').delete().eq('user_id', userId);
  if (deleteError) throw deleteError;
  if (links.length) {
    const { error } = await db.from('task_dependencies').insert(links);
    if (error) throw error;
  }
}

async function syncGoalMilestones(db, userId, goals) {
  const rows = goals.flatMap((goal) => (goal.milestones ?? []).map((milestone) => ({
    id: milestone.id,
    user_id: userId,
    goal_id: goal.id,
    title: milestone.title,
    due_date: milestone.dueDate ?? null,
    completed_at: milestone.completedAt ?? null,
    payload: milestone,
  })));
  const { data: current, error: readError } = await db.from('goal_milestones').select('id').eq('user_id', userId);
  if (readError) throw readError;
  const ids = new Set(rows.map((row) => row.id));
  const staleIds = (current ?? []).map((row) => row.id).filter((id) => !ids.has(id));
  if (staleIds.length) {
    const { error } = await db.from('goal_milestones').delete().eq('user_id', userId).in('id', staleIds);
    if (error) throw error;
  }
  if (rows.length) {
    const { error } = await db.from('goal_milestones').upsert(rows, { onConflict: 'id' });
    if (error) throw error;
  }
}

async function syncScheduleSessions(db, userId, plans) {
  const { error: deleteError } = await db.from('schedule_sessions').delete().eq('user_id', userId);
  if (deleteError) throw deleteError;
  const { data: taskRows, error: taskError } = await db.from('tasks').select('id').eq('user_id', userId);
  if (taskError) throw taskError;
  const validTaskIds = new Set((taskRows ?? []).map((row) => row.id));
  const sessions = plans.flatMap((plan) => (plan.taskIds ?? []).map((taskId) => ({
    id: `${plan.date}:${taskId}`,
    user_id: userId,
    schedule_id: plan.date,
    task_id: taskId,
    scheduled_date: plan.date,
    payload: { taskId, date: plan.date },
  })).filter((session) => validTaskIds.has(session.task_id)));
  if (sessions.length) {
    const { error } = await db.from('schedule_sessions').insert(sessions);
    if (error) throw error;
  }
}

async function clearTaskReference(db, userId, field, id) {
  const { data, error } = await db.from('tasks').select('id,payload').eq('user_id', userId);
  if (error) throw error;
  const updates = (data ?? [])
    .map((row) => row.payload)
    .filter((task) => task[field] === id)
    .map((task) => ({ ...task, [field]: null, updatedAt: nowIso() }));
  if (updates.length) {
    const { error: updateError } = await db.from('tasks').upsert(
      updates.map((task) => toRow('tasks', task, userId)),
      { onConflict: 'id' }
    );
    if (updateError) throw updateError;
  }
}

async function replaceResource(db, userId, resource, items) {
  const config = RESOURCES[resource];
  const validItems = validateItems(resource, items, config.id);
  const rows = validItems.map((item) => toRow(resource, item, userId));
  if (resource === 'focus-sessions') {
    const [{ data: taskRows, error: taskError }, { data: projectRows, error: projectError }] = await Promise.all([
      db.from('tasks').select('id').eq('user_id', userId),
      db.from('projects').select('id').eq('user_id', userId),
    ]);
    if (taskError) throw taskError;
    if (projectError) throw projectError;
    const taskIds = new Set((taskRows ?? []).map((row) => row.id));
    const projectIds = new Set((projectRows ?? []).map((row) => row.id));
    for (const row of rows) {
      if (row.task_id && !taskIds.has(row.task_id)) row.task_id = null;
      if (row.project_id && !projectIds.has(row.project_id)) row.project_id = null;
    }
  }

  if (rows.length) {
    const { error } = await db.from(config.table).upsert(rows, { onConflict: 'id' });
    if (error) throw error;
  }

  const { data: current, error: readError } = await db.from(config.table).select('id').eq('user_id', userId);
  if (readError) throw readError;
  const wanted = new Set(rows.map((row) => row.id));
  const staleIds = (current ?? []).map((row) => row.id).filter((id) => !wanted.has(id));
  if (staleIds.length) {
    const { error } = await db.from(config.table).delete().eq('user_id', userId).in('id', staleIds);
    if (error) throw error;
  }

  if (resource === 'tasks') await syncTaskDependencies(db, userId, validItems);
  if (resource === 'goals') await syncGoalMilestones(db, userId, validItems);
  if (resource === 'schedules') await syncScheduleSessions(db, userId, validItems);
  return validItems;
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function buildTaskGraph(tasks) {
  return tasks.reduce((totals, task) => {
    totals.total += 1;
    if (task.status === 'Completed') totals.completed += 1;
    else if (task.status === 'In Progress') totals.inProgress += 1;
    else totals.pending += 1;
    if (task.deadlineDate && task.deadlineDate < new Date().toISOString().slice(0, 10) && task.status !== 'Completed') {
      totals.overdue += 1;
    }
    return totals;
  }, { total: 0, completed: 0, inProgress: 0, pending: 0, overdue: 0 });
}

export function createApp(options = {}) {
  const env = options.env ?? process.env;
  const app = express();
  const allowedOrigins = (env.APP_ORIGINS ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.disable('x-powered-by');
  app.use(cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
      return callback(apiError(403, 'This origin is not allowed.'));
    },
    credentials: false,
  }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));

  const authenticate = asyncRoute(async (req, _res, next) => {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
      throw apiError(503, 'Supabase is not configured on the backend.');
    }
    const header = req.get('authorization') ?? '';
    const token = /^Bearer\s+(.+)$/i.exec(header)?.[1];
    if (!token) throw apiError(401, 'Authentication is required.');

    const clientFactory = options.createSupabaseClient ?? createClient;
    const authClient = clientFactory(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data, error } = await authClient.auth.getUser(token);
    if (error || !data.user) throw apiError(401, 'Your session is invalid or expired.');
    req.user = data.user;
    req.db = clientFactory(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    next();
  });

  app.get('/api/session', authenticate, (req, res) => {
    res.json({ userId: req.user.id, email: req.user.email ?? null });
  });

  app.get('/api/preferences', authenticate, asyncRoute(async (req, res) => {
    const { data, error } = await req.db.from('user_preferences').select('id,payload').eq('user_id', req.user.id);
    if (error) throw error;
    res.json({ items: (data ?? []).map((row) => ({ id: row.id, value: row.payload })) });
  }));
  app.put('/api/preferences/:id', authenticate, asyncRoute(async (req, res) => {
    const { value } = preferenceSchema.parse(req.body);
    if (!['app_settings', 'app_meta'].includes(req.params.id)) throw apiError(404, 'Preference was not found.');
    const { data, error } = await req.db.from('user_preferences').upsert({
      id: req.params.id,
      user_id: req.user.id,
      payload: value,
      updated_at: nowIso(),
    }, { onConflict: 'user_id,id' }).select('id,payload').single();
    if (error) throw error;
    res.json({ item: { id: data.id, value: data.payload } });
  }));

  app.get('/api/calendar/events', authenticate, asyncRoute(async (req, res) => {
    const { data, error } = await req.db.from('tasks').select('payload').eq('user_id', req.user.id);
    if (error) throw error;
    const from = typeof req.query.from === 'string' ? req.query.from : null;
    const to = typeof req.query.to === 'string' ? req.query.to : null;
    const events = (data ?? []).map((row) => row.payload).filter((task) =>
      [task.plannedDate, task.deadlineDate].some((date) => date && (!from || date >= from) && (!to || date <= to))
    );
    res.json({ events });
  }));

  app.get('/api/analytics', authenticate, asyncRoute(async (req, res) => {
    const [{ data: taskRows, error: taskError }, { data: sessionRows, error: sessionError }] = await Promise.all([
      req.db.from('tasks').select('payload').eq('user_id', req.user.id),
      req.db.from('focus_sessions').select('payload').eq('user_id', req.user.id),
    ]);
    if (taskError) throw taskError;
    if (sessionError) throw sessionError;
    const tasks = (taskRows ?? []).map((row) => row.payload);
    const sessions = (sessionRows ?? []).map((row) => row.payload);
    res.json({
      taskSummary: buildTaskGraph(tasks),
      focusSessions: sessions.length,
      focusMinutes: sessions.reduce((sum, session) => sum + (Number(session.durationMinutes) || 0), 0),
    });
  }));

  const aiWindow = new Map();
  const limitAiCalls = (req, _res, next) => {
    const now = Date.now();
    const current = aiWindow.get(req.user.id);
    if (!current || now - current.startedAt >= 60000) {
      aiWindow.set(req.user.id, { startedAt: now, count: 1 });
      return next();
    }
    if (current.count >= 20) return next(apiError(429, 'AI request limit reached. Try again in a minute.'));
    current.count += 1;
    next();
  };

  app.post(['/api/workflow/:action', '/api/ai/:action'], authenticate, limitAiCalls, asyncRoute(async (req, res) => {
    const modelConfig = getModelConfig(env, options.createGeminiClient);
    const action = req.params.action === 'create-task' ? 'parse-tasks' : req.params.action;
    if (action === 'chat') {
      const input = aiChatRequestSchema.parse(req.body);
      const result = await answerWorkflowQuestion({
        modelConfig,
        text: input.text,
        today: input.today ?? new Date().toISOString().slice(0, 10),
        db: req.db,
        userId: req.user.id,
      });
      return res.json(result);
    }
    if (action === 'analyze-progress') {
      const input = progressRequestSchema.parse(req.body);
      const insights = await analyzeUserProgress({
        modelConfig,
        body: input,
        db: req.db,
        userId: req.user.id,
      });
      return res.json({ insights });
    }
    if (action === 'parse-tasks') {
      const input = parseTasksRequestSchema.parse(req.body);
      const today = input.today ?? new Date().toISOString().slice(0, 10);
      const suggestions = await extractTaskSuggestions({ modelConfig, text: input.text, today });
      const { error } = await req.db.from('ai_interactions').insert({
        user_id: req.user.id,
        action: 'parse-tasks',
        model: modelConfig.model,
        input_summary: input.text.slice(0, 500),
        result: { suggestions },
      });
      if (error) throw error;
      return res.json({ suggestions });
    }
    if (action === 'generate-schedule' || action === 'reschedule') {
      const schedule = await generateUserSchedule({
        modelConfig,
        body: req.body,
        db: req.db,
        userId: req.user.id,
        action,
      });
      return res.json({ schedule });
    }
    if (action === 'what-if') {
      const { scenario, ...scheduleRequest } = whatIfRequestSchema.parse(req.body);
      const [baseline, alternative] = await Promise.all([
        generateUserSchedule({
          modelConfig,
          body: scheduleRequest,
          db: req.db,
          userId: req.user.id,
          action: 'what-if-baseline',
        }),
        generateUserSchedule({
          modelConfig,
          body: {
            ...scheduleRequest,
            availableHoursPerDay: scenario.availableHoursPerDay,
          },
          db: req.db,
          userId: req.user.id,
          action: 'what-if-alternative',
          scenario,
        }),
      ]);
      const taskIds = [...new Set([...(scheduleRequest.tasks ?? []), ...(scheduleRequest.allTasks ?? [])])];
      const { data: taskRows, error: taskError } = await req.db
        .from('tasks')
        .select('id,payload')
        .eq('user_id', req.user.id)
        .in('id', taskIds);
      if (taskError) throw taskError;
      const taskMap = new Map((taskRows ?? []).map((row) => [row.id, row.payload]));
      const baselineDates = new Map(baseline.blocks.map((block) => [block.taskId, block.date]));
      const alternativeDates = new Map(alternative.blocks.map((block) => [block.taskId, block.date]));
      const endDate = new Date(`${scheduleRequest.startDate}T00:00:00.000Z`);
      endDate.setUTCDate(endDate.getUTCDate() + scheduleRequest.days - 1);
      const endDateString = endDate.toISOString().slice(0, 10);
      const differences = [];
      const deadlineRisks = [];
      for (const task of taskMap.values()) {
        if (task.status === 'Completed') continue;
        const currentDate = baselineDates.get(task.id) ?? (
          task.plannedDate >= scheduleRequest.startDate && task.plannedDate <= endDateString
            ? task.plannedDate
            : null
        );
        const alternativeDate = alternativeDates.get(task.id) ?? null;
        if (currentDate !== alternativeDate) {
          differences.push({
            task,
            currentDate,
            alternativeDate,
            status: currentDate && alternativeDate ? 'moved' : alternativeDate ? 'added' : 'removed',
          });
        }
        const hypotheticalDeadline = scenario.deadlineOverrides?.[task.id] ?? task.deadlineDate;
        if (
          hypotheticalDeadline &&
          hypotheticalDeadline <= endDateString &&
          (!alternativeDate || alternativeDate > hypotheticalDeadline)
        ) {
          deadlineRisks.push({
            taskId: task.id,
            title: task.title,
            plannedDate: alternativeDate,
            deadlineDate: hypotheticalDeadline,
          });
        }
      }
      const tradeOffs = [];
      if (scenario.availableHoursPerDay !== scheduleRequest.availableHoursPerDay) {
        tradeOffs.push(`The alternative uses ${scenario.availableHoursPerDay} available hours per day instead of ${scheduleRequest.availableHoursPerDay}.`);
      }
      if (differences.length) tradeOffs.push(`${differences.length} task date(s) differ from the baseline.`);
      if (deadlineRisks.length) tradeOffs.push(`${deadlineRisks.length} task(s) may miss a deadline under this scenario.`);
      if (alternative.unscheduled.length) tradeOffs.push(`${alternative.unscheduled.length} task(s) could not be placed within the alternative horizon.`);
      return res.json({ preview: { baseline, alternative, differences, deadlineRisks, tradeOffs } });
    }
    throw apiError(404, 'AI workflow action was not found.');
  }));

  app.use('/api', authenticate, (req, res, next) => {
    const resource = req.path.split('/').filter(Boolean)[0];
    if (!RESOURCES[resource]) return next(apiError(404, 'API resource was not found.'));
    req.resource = resource;
    next();
  });

  app.get('/api/:resource', asyncRoute(async (req, res) => {
    const config = RESOURCES[req.resource];
    const { data, error } = await req.db.from(config.table).select('id,payload').eq('user_id', req.user.id);
    if (error) throw error;
    res.json({ items: (data ?? []).map((row) => row.payload) });
  }));

  app.get('/api/:resource/:id', asyncRoute(async (req, res) => {
    const config = RESOURCES[req.resource];
    const { data, error } = await req.db.from(config.table).select('payload').eq('user_id', req.user.id).eq('id', req.params.id).maybeSingle();
    if (error) throw error;
    if (!data) throw apiError(404, 'Record was not found.');
    res.json({ item: data.payload });
  }));

  app.post('/api/:resource', asyncRoute(async (req, res) => {
    const config = RESOURCES[req.resource];
    const { item } = itemSchema.parse(req.body);
    const id = config.id(item);
    if (typeof id !== 'string' || !id) throw apiError(400, 'A valid record identifier is required.');
    const { data, error } = await req.db.from(config.table).select('id,payload').eq('user_id', req.user.id);
    if (error) throw error;
    if ((data ?? []).some((record) => record.id === id)) throw apiError(409, 'A record with that identifier already exists.');
    const items = [...(data ?? []).map((record) => record.payload), item];
    const saved = await replaceResource(req.db, req.user.id, req.resource, items);
    res.status(201).json({ item: saved.find((record) => config.id(record) === id) });
  }));

  app.put('/api/:resource', asyncRoute(async (req, res) => {
    const { items } = collectionSchema.parse(req.body);
    const saved = await replaceResource(req.db, req.user.id, req.resource, items);
    res.json({ items: saved });
  }));

  app.put('/api/:resource/:id', asyncRoute(async (req, res) => {
    const config = RESOURCES[req.resource];
    const { item } = itemSchema.parse(req.body);
    const id = config.id(item);
    if (id !== req.params.id) throw apiError(400, 'Record identifier does not match the request path.');
    const { data, error } = await req.db.from(config.table).select('id,payload').eq('user_id', req.user.id);
    if (error) throw error;
    const existing = (data ?? []).filter((record) => record.id !== id).map((record) => record.payload);
    if (existing.length === (data ?? []).length) throw apiError(404, 'Record was not found.');
    const saved = await replaceResource(req.db, req.user.id, req.resource, [...existing, item]);
    res.json({ item: saved.find((record) => config.id(record) === id) });
  }));

  app.delete('/api/:resource/:id', asyncRoute(async (req, res) => {
    const config = RESOURCES[req.resource];
    const { data: existing, error: existingError } = await req.db
      .from(config.table)
      .select('id')
      .eq('user_id', req.user.id)
      .eq('id', req.params.id)
      .maybeSingle();
    if (existingError) throw existingError;
    if (!existing) throw apiError(404, 'Record was not found.');
    const referenceField = {
      categories: 'categoryId',
      projects: 'projectId',
      goals: 'goalId',
    }[req.resource];
    if (referenceField) await clearTaskReference(req.db, req.user.id, referenceField, req.params.id);
    let updatedPlans = null;
    if (req.resource === 'tasks') {
      const { data: taskRows, error: taskError } = await req.db.from('tasks').select('id,payload').eq('user_id', req.user.id);
      if (taskError) throw taskError;
      const dependencyUpdates = (taskRows ?? [])
        .map((row) => row.payload)
        .filter((task) => Array.isArray(task.dependsOnTaskIds) && task.dependsOnTaskIds.includes(req.params.id))
        .map((task) => ({
          ...task,
          dependsOnTaskIds: task.dependsOnTaskIds.filter((taskId) => taskId !== req.params.id),
          updatedAt: nowIso(),
        }));
      if (dependencyUpdates.length) {
        const { error: dependencyError } = await req.db.from('tasks').upsert(
          dependencyUpdates.map((task) => toRow('tasks', task, req.user.id)),
          { onConflict: 'id' }
        );
        if (dependencyError) throw dependencyError;
      }
      const { data, error } = await req.db.from('schedules').select('id,payload').eq('user_id', req.user.id);
      if (error) throw error;
      const allPlans = (data ?? []).map((row) => row.payload);
      const changedPlans = allPlans
        .filter((plan) => (plan.taskIds ?? []).includes(req.params.id))
        .map((plan) => ({
          ...plan,
          taskIds: plan.taskIds.filter((taskId) => taskId !== req.params.id),
          updatedAt: nowIso(),
        }));
      if (changedPlans.length) {
        const changesByDate = new Map(changedPlans.map((plan) => [plan.date, plan]));
        updatedPlans = allPlans.map((plan) => changesByDate.get(plan.date) ?? plan);
        const { error: updateError } = await req.db.from('schedules').upsert(
          changedPlans.map((plan) => toRow('schedules', plan, req.user.id)),
          { onConflict: 'id' }
        );
        if (updateError) throw updateError;
      }
    }
    const { error, count } = await req.db.from(config.table).delete({ count: 'exact' }).eq('user_id', req.user.id).eq('id', req.params.id);
    if (error) throw error;
    if (count === 0) throw apiError(409, 'Record changed before the delete completed. Refresh and retry.');
    if (updatedPlans?.length) await syncScheduleSessions(req.db, req.user.id, updatedPlans);
    res.status(204).end();
  }));

  app.use((error, _req, res, _next) => {
    if (error?.name === 'ZodError') {
      return res.status(400).json({ error: 'VALIDATION_ERROR', message: error.issues.map((issue) => issue.message).join(' ') });
    }
    const status = Number.isInteger(error?.status) ? error.status : 500;
    if (status >= 500 && status !== 503) console.error('API request failed:', error);
    res.status(status).json({
      error: status === 401 ? 'UNAUTHENTICATED' : status === 403 ? 'FORBIDDEN' : 'API_ERROR',
      message: status === 503 ? error.message : status >= 500 ? 'The server could not complete this request.' : error.message,
    });
  });

  return app;
}

export const app = createApp();
