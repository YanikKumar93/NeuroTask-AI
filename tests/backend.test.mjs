import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createApp } from '../server/app.js';
import { generateGeminiJson } from '../server/geminiService.js';
import { validateResourceItems, validateScheduleAgainstTasks } from '../server/validation.js';

async function withServer(app, run) {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

function makeMemorySupabaseFactory() {
  const rows = new Map();
  const userForToken = new Map([['token-a', { id: 'user-a' }], ['token-b', { id: 'user-b' }]]);
  class Query {
    constructor(table) {
      this.table = table;
      this.operation = 'select';
      this.filters = [];
      this.records = [];
    }
    select() { return this; }
    eq(key, value) { this.filters.push((row) => row[key] === value); return this; }
    in(key, values) { this.filters.push((row) => values.includes(row[key])); return this; }
    upsert(records) { this.operation = 'upsert'; this.records = Array.isArray(records) ? records : [records]; return this; }
    insert(records) { this.operation = 'insert'; this.records = Array.isArray(records) ? records : [records]; return this; }
    delete() { this.operation = 'delete'; return this; }
    single() { return this.run().then((result) => ({ ...result, data: result.data?.[0] ?? null })); }
    maybeSingle() { return this.single(); }
    then(resolve, reject) { return this.run().then(resolve, reject); }
    async run() {
      const tableRows = rows.get(this.table) ?? [];
      const matching = tableRows.filter((row) => this.filters.every((filter) => filter(row)));
      if (this.operation === 'select') return { data: matching.map((row) => ({ ...row })), error: null, count: matching.length };
      if (this.operation === 'delete') {
        rows.set(this.table, tableRows.filter((row) => !this.filters.every((filter) => filter(row))));
        return { data: null, error: null, count: matching.length };
      }
      if (this.operation === 'upsert') {
        for (const record of this.records) {
          const index = tableRows.findIndex((row) => row.id === record.id);
          if (index < 0) tableRows.push({ ...record });
          else tableRows[index] = { ...tableRows[index], ...record };
        }
        rows.set(this.table, tableRows);
        return { data: this.records.map((record) => ({ ...record })), error: null };
      }
      for (const record of this.records) tableRows.push({ ...record });
      rows.set(this.table, tableRows);
      return { data: this.records.map((record) => ({ ...record })), error: null };
    }
  }
  return () => ({
    auth: {
      getUser: async (token) => {
        const user = userForToken.get(token);
        return user
          ? { data: { user }, error: null }
          : { data: { user: null }, error: new Error('invalid token') };
      },
    },
    from: (table) => new Query(table),
  });
}

test('API health endpoint is public and does not require Supabase credentials', async () => {
  const app = createApp({ env: {} });
  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: 'ok' });
  });
});

test('protected API routes reject missing bearer tokens', async () => {
  const app = createApp({
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'test-key' },
  });
  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/session`);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error, 'UNAUTHENTICATED');
  });
});

test('session endpoint verifies bearer token and returns authenticated identity', async () => {
  const fakeClient = {
    auth: { getUser: async (token) => ({ data: { user: { id: 'user-123', email: 'user@example.test' } }, error: token === 'valid-token' ? null : new Error('bad token') }) },
  };
  const app = createApp({
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'test-key' },
    createSupabaseClient: () => fakeClient,
  });
  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/session`, {
      headers: { Authorization: 'Bearer valid-token' },
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { userId: 'user-123', email: 'user@example.test' });
  });
});

test('authenticated task CRUD is isolated by user identity', async () => {
  const app = createApp({
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'test-key' },
    createSupabaseClient: makeMemorySupabaseFactory(),
  });
  const task = {
    id: 'task-a',
    title: 'User A task',
    description: '',
    status: 'Not Started',
    priority: 'High',
    categoryId: null,
    projectId: null,
    goalId: null,
    startDate: null,
    plannedDate: null,
    deadlineDate: null,
    estimatedDurationMinutes: 45,
    createdAt: '2026-12-19T00:00:00.000Z',
    updatedAt: '2026-12-19T00:00:00.000Z',
    dependsOnTaskIds: [],
  };
  await withServer(app, async (baseUrl) => {
    const created = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-a', 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: task }),
    });
    assert.equal(created.status, 201);

    const ownerRead = await fetch(`${baseUrl}/api/tasks`, { headers: { Authorization: 'Bearer token-a' } });
    assert.deepEqual((await ownerRead.json()).items.map((item) => item.id), ['task-a']);

    const otherUserRead = await fetch(`${baseUrl}/api/tasks`, { headers: { Authorization: 'Bearer token-b' } });
    assert.deepEqual((await otherUserRead.json()).items, []);

    const cleared = await fetch(`${baseUrl}/api/tasks/task-a`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer token-a' },
    });
    assert.equal(cleared.status, 204);
    const ownerAfterDelete = await fetch(`${baseUrl}/api/tasks`, { headers: { Authorization: 'Bearer token-a' } });
    assert.deepEqual((await ownerAfterDelete.json()).items, []);
  });
});

test('AI routes return a clear service-unavailable error when the backend key is absent', async () => {
  const fakeClient = {
    auth: { getUser: async () => ({ data: { user: { id: 'user-123' } }, error: null }) },
  };
  const app = createApp({
    env: { SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'test-key' },
    createSupabaseClient: () => fakeClient,
  });
  await withServer(app, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/ai/create-task`, {
      method: 'POST',
      headers: { Authorization: 'Bearer valid-token', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Physics assignment tomorrow', today: '2026-12-19' }),
    });
    assert.equal(response.status, 503);
    assert.match((await response.json()).message, /GEMINI_API_KEY/);
  });
});

test('Gemini service parses structured output and sanitizes provider failures', async () => {
  let observedRequest;
  const parsed = await generateGeminiJson({
    apiKey: 'test-secret-key',
    model: 'gemini-3.8-flash',
    system: 'Return JSON.',
    prompt: 'Test request',
    createClient: (key) => {
      assert.equal(key, 'test-secret-key');
      return {
        models: {
          generateContent: async (request) => {
            observedRequest = request;
            return { text: '{"ok":true}' };
          },
        },
      };
    },
  });
  assert.deepEqual(parsed, { ok: true });
  assert.equal(observedRequest.model, 'gemini-3.8-flash');
  assert.equal(observedRequest.config.responseMimeType, 'application/json');

  await assert.rejects(
    generateGeminiJson({
      apiKey: 'test-secret-key',
      createClient: () => ({
        models: { generateContent: async () => { throw Object.assign(new Error('quota key test-secret-key'), { status: 429 }); } },
      }),
    }),
    (error) => error.status === 429 && !error.message.includes('test-secret-key')
  );
  await assert.rejects(
    generateGeminiJson({
      apiKey: 'test-secret-key',
      createClient: () => ({ models: { generateContent: async () => ({ text: 'not json' }) } }),
    }),
    (error) => error.status === 502 && /invalid structured data/.test(error.message)
  );
});

test('Gemini AI endpoints use authenticated user data and return validated proposals', async () => {
  const task = {
    id: 'gemini-task',
    title: 'Physics assignment',
    description: 'Finish the mechanics problem set',
    status: 'Not Started',
    priority: 'High',
    categoryId: null,
    projectId: null,
    startDate: null,
    plannedDate: null,
    deadlineDate: '2026-12-21',
    estimatedDurationMinutes: 60,
    dependsOnTaskIds: [],
  };
  const fakeGeminiClient = {
    models: {
      generateContent: async ({ config, contents }) => {
        const systemInstruction = config.systemInstruction;
        if (systemInstruction.includes('Extract only tasks')) {
          return {
            text: JSON.stringify({
              suggestions: [{
                title: 'Physics assignment',
                description: 'Complete the assignment',
                categoryName: 'Physics',
                deadlineDate: '2026-12-21',
                estimatedDurationMinutes: 60,
                priority: 'High',
              }],
            }),
          };
        }
        if (systemInstruction.includes('workflow assistant')) {
          return { text: JSON.stringify({ responseText: 'Your physics assignment is due soon.', taskIds: ['gemini-task'] }) };
        }
        if (systemInstruction.includes('Analyze actual NeuroTask')) {
          return { text: JSON.stringify({ summary: 'One task is approaching its deadline.', recommendations: ['Plan the assignment today.'], risks: [] }) };
        }
        const request = JSON.parse(contents);
        const id = request.tasks[0].id;
        const date = request.startDate;
        return {
          text: JSON.stringify({
            schedule: {
              startDate: date,
              days: request.days,
              blocks: [{
                taskId: id,
                date,
                startTime: '09:00',
                endTime: '10:00',
                durationMinutes: 60,
                rationale: 'Approaching deadline',
                isExisting: false,
              }],
              unscheduled: [],
              warnings: [],
              explanation: 'Proposed task block.',
            },
          }),
        };
      },
    },
  };
  const app = createApp({
    env: {
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_ANON_KEY: 'test-supabase-key',
      GEMINI_API_KEY: 'test-secret-key',
      GEMINI_MODEL: 'gemini-3.8-flash',
    },
    createSupabaseClient: makeMemorySupabaseFactory(),
    createGeminiClient: (key) => {
      assert.equal(key, 'test-secret-key');
      return fakeGeminiClient;
    },
  });
  await withServer(app, async (baseUrl) => {
    const headers = { Authorization: 'Bearer token-a', 'Content-Type': 'application/json' };
    const saved = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ item: task }),
    });
    assert.equal(saved.status, 201);

    const suggestionsResponse = await fetch(`${baseUrl}/api/ai/create-task`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: 'Physics assignment due Monday', today: '2026-12-19' }),
    });
    assert.equal(suggestionsResponse.status, 200);
    const suggestions = await suggestionsResponse.json();
    assert.equal(suggestions.suggestions[0].title, 'Physics assignment');
    assert.equal(suggestions.suggestions[0].id.length > 0, true);

    const chatResponse = await fetch(`${baseUrl}/api/ai/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: 'What should I prioritize?', today: '2026-12-19' }),
    });
    assert.equal(chatResponse.status, 200);
    const chat = await chatResponse.json();
    assert.deepEqual(chat.taskIds, ['gemini-task']);
    assert.equal(chat.responseText.includes('test-secret-key'), false);

    for (const action of ['generate-schedule', 'reschedule']) {
      const response = await fetch(`${baseUrl}/api/ai/${action}`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          tasks: ['gemini-task'],
          allTasks: ['gemini-task'],
          startDate: '2026-12-19',
          days: 1,
          availableHoursPerDay: 4,
          movableTaskIds: ['gemini-task'],
        }),
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).schedule.blocks[0].taskId, 'gemini-task');
    }

    const whatIfResponse = await fetch(`${baseUrl}/api/ai/what-if`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        tasks: ['gemini-task'],
        allTasks: ['gemini-task'],
        startDate: '2026-12-19',
        days: 1,
        availableHoursPerDay: 4,
        scenario: { availableHoursPerDay: 2 },
      }),
    });
    assert.equal(whatIfResponse.status, 200);
    assert.ok((await whatIfResponse.json()).preview.alternative);

    const progressResponse = await fetch(`${baseUrl}/api/ai/analyze-progress`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ period: 'day', today: '2026-12-19' }),
    });
    assert.equal(progressResponse.status, 200);
    assert.deepEqual((await progressResponse.json()).insights.recommendations, ['Plan the assignment today.']);
  });
});

test('backend validates model-generated schedules for task identity and overlapping blocks', () => {
  const request = { startDate: '2026-12-19', days: 1 };
  const valid = {
    startDate: request.startDate,
    days: 1,
    blocks: [{
      taskId: 'task-1', date: request.startDate, startTime: '09:00', endTime: '10:00',
      durationMinutes: 60, rationale: 'Deadline proximity', isExisting: false,
    }],
    unscheduled: [],
    warnings: [],
    explanation: 'One saved task scheduled.',
  };
  assert.equal(validateScheduleAgainstTasks(valid, ['task-1'], request).blocks.length, 1);
  assert.throws(() => validateScheduleAgainstTasks({
    ...valid,
    blocks: [
      ...valid.blocks,
      { ...valid.blocks[0], taskId: 'task-2', startTime: '09:30', endTime: '10:30' },
    ],
  }, ['task-1', 'task-2'], request), /overlapping/);
  assert.throws(() => validateScheduleAgainstTasks({
    ...valid,
    blocks: [{ ...valid.blocks[0], taskId: 'unowned-task' }],
  }, ['task-1'], request), /unavailable task/);
  assert.throws(() => validateResourceItems('tasks', [{
    id: 'bad-task',
    title: 'Bad status',
    description: '',
    status: 'Unexpected',
    priority: 'High',
    categoryId: null,
    projectId: null,
    startDate: null,
    plannedDate: null,
    deadlineDate: null,
    estimatedDurationMinutes: 30,
  }]));
});

test('backend rejects dependent tasks placed before their unfinished prerequisite', () => {
  const task = {
    startDate: '2026-12-19',
    days: 1,
    blocks: [
      { taskId: 'dependent', date: '2026-12-19', startTime: '09:00', endTime: '10:00', durationMinutes: 60, rationale: 'Task work', isExisting: false },
      { taskId: 'prerequisite', date: '2026-12-19', startTime: '10:00', endTime: '11:00', durationMinutes: 60, rationale: 'Required first', isExisting: false },
    ],
    unscheduled: [],
    warnings: [],
    explanation: 'Dependency order test.',
  };
  const tasks = [
    { id: 'dependent', status: 'Not Started', plannedDate: null, dependsOnTaskIds: ['prerequisite'] },
    { id: 'prerequisite', status: 'Not Started', plannedDate: null, dependsOnTaskIds: [] },
  ];
  assert.throws(() =>
    validateScheduleAgainstTasks(task, ['dependent', 'prerequisite'], { startDate: task.startDate, days: 1 }, tasks),
  /before its prerequisite/);
});
