# NeuroTask AI

NeuroTask AI is a responsive productivity workspace for tasks, deadlines, daily planning, calendar and workload views, goals, focus sessions, analytics, notifications, and AI-assisted scheduling. It preserves a local-only mode and can be configured for Supabase accounts and cloud persistence.

## Architecture

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS, Recharts, and Framer Motion.
- **API:** Node.js and Express in `server/`. The API validates Supabase access tokens and uses the caller's token for database access, so Supabase Row Level Security remains active.
- **Authentication and database:** Supabase Auth and PostgreSQL. SQL schema and RLS policies are in `supabase/migrations/`.
- **AI:** Google Gemini API through the official `@google/genai` Node.js SDK. Gemini credentials are read only by the Express backend from `GEMINI_API_KEY` and must never be placed in a `VITE_*` variable.
- **Persistence:** When Supabase frontend settings are present, the existing repository uses the authenticated API adapter. Without them, the existing IndexedDB-first/localStorage-fallback mode continues to work.
- **Domain logic:** `src/storage/repository.ts` owns app operations; `src/state/AppContext.tsx` synchronizes application state; `src/services/` contains AI workflow and notification logic.

All cloud tables are scoped to `auth.uid()` by RLS. The browser uses only the Supabase publishable/anon key; this application does not need a service-role key.

## Local development

1. Install Node.js 20 or newer.
2. Install dependencies:

   ```powershell
   npm.cmd install
   ```

3. Optional cloud setup: copy `.env.example` to `.env` and set the Supabase project URL and publishable/anon key in both the `VITE_*` frontend variables and the backend variables. Never add real secrets to Git.
4. Run both the Vite frontend and Express API:

   ```powershell
   npm.cmd run dev
   ```

   Open the Vite URL (normally `http://localhost:5173`). Vite proxies `/api` to `http://127.0.0.1:3001`.

Without Supabase configuration, the app opens in its local-only mode. With the Supabase frontend variables set, login/signup is required and the API also needs its server-side Supabase variables.

## Supabase setup

1. Create a Supabase project and open **SQL Editor**.
2. Run `supabase/migrations/20261219000000_neurotask_core.sql`. It creates user profiles and tables for tasks, projects, categories, schedules and schedule sessions, goals and milestones, focus sessions, preferences, notifications, task history, and AI interactions. It enables per-user RLS policies and creates profile rows for new Auth users.
3. In **Authentication → URL Configuration**, set the local site URL to `http://localhost:5173`; add the production frontend origin before deployment. Enable email/password sign-in and configure email confirmation to match your product needs.
4. Put the project URL and publishable/anon key in `.env`:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
   SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   SUPABASE_ANON_KEY=YOUR_PUBLISHABLE_OR_ANON_KEY
   ```

5. Restart the dev process after changing environment variables. New accounts are isolated by RLS; existing local browser data is not automatically uploaded to a cloud account. Export a local backup and import it after signing in if you want to migrate it.

## Gemini AI setup

AI calls are optional. To enable AI chat, natural-language task extraction, schedule generation/rescheduling, What-If planning, and AI progress insights:

```dotenv
GEMINI_API_KEY=your-google-ai-studio-api-key
GEMINI_MODEL=gemini-3.8-flash
```

Create a key in Google AI Studio, then put it in the root `.env` file (or your hosting provider's secret settings). The default model is `gemini-3.8-flash`; use another Flash model ID if it is the one enabled for your AI Studio project. `.env.example` contains placeholders only, and `.env` is ignored by Git. Never prefix the key with `VITE_`.

The backend exposes authenticated `POST /api/ai/chat`, `/create-task`, `/generate-schedule`, `/reschedule`, `/what-if`, and `/analyze-progress` endpoints. Requests use the signed-in user's Supabase token and only read that user's tasks, plans, history, and focus sessions. Gemini responses are parsed and validated server-side; task suggestions and schedules remain previews until the user confirms or applies them. The backend never saves a generated schedule or changes a task deadline on Gemini's behalf.

With no key configured, the API logs a warning at startup and keeps serving non-AI routes. AI endpoints return a clear configuration error; local deterministic workflow features remain available when the backend is not configured.

## Scripts

```powershell
npm.cmd run dev          # Frontend and API in watch mode
npm.cmd run dev:web      # Frontend only
npm.cmd run dev:api      # Express API only
npm.cmd run build        # Type-check and build the frontend
npm.cmd run preview      # Preview the built frontend
npm.cmd run start:api    # Start the production API
npm.cmd test             # Frontend/domain and backend tests
```

The API health check is `GET /api/health`. Authenticated APIs include task/project/category/history/notification/schedule/goal/focus-session CRUD, calendar events, analytics, preferences, and AI workflow routes. API requests require `Authorization: Bearer <Supabase access token>`.

## Deployment preparation

- Run the SQL migration against the production Supabase project and verify every application table has RLS enabled before deploying.
- Deploy the API as a Node web service using `npm install` and `npm run start:api`; `render.yaml` provides a Render API service template. Configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `PORT`, and `APP_ORIGINS` in the host's secret/environment settings.
- Deploy the `dist/` output as a static Vite site (for example on Vercel, Netlify, or Render Static Sites). Set build command `npm install && npm run build`. Configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_URL=https://YOUR_API_HOST/api`, and `VITE_AI_BACKEND_URL=https://YOUR_API_HOST/api` at build time.
- Set `APP_ORIGINS` to the exact production frontend origin(s), without a trailing slash. Add those same origins to Supabase Auth's allowed redirect URLs.
- Do not commit `.env`; keep LLM credentials and server configuration in the hosting provider's secret manager. The Supabase publishable/anon key is browser-visible by design and depends on RLS for security.

## Tests and known limitations

`npm.cmd test` runs the existing productivity-domain suites plus API health, authentication-gate, and schedule-validation tests. `npm.cmd run build` checks the TypeScript frontend and creates the production assets.

Live Supabase authentication, database writes/RLS, email delivery, and third-party LLM calls require project credentials and are not exercised by the local automated suite. Cloud setup requires manually applying the SQL migration; this project does not run schema changes automatically. Cloud saves currently synchronize collections through the API and are not cross-tab realtime subscriptions. Local browser data must be explicitly exported/imported to move it to an account. Desktop notification delivery remains browser-dependent, and the app does not use a Web Push server to wake a fully closed browser.
