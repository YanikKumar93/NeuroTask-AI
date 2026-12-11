# ORBIT

A local-first personal productivity workspace for tasks, projects, deadlines, daily planning, workload, analytics, historical records, and focus sessions. No account or cloud configuration is required for local testing.

## Features

- Task, project, and category management with priorities, statuses, deadlines, reminders, and task history.
- Daily Planner, month/week/day/deadline/workload calendar views, daily goals, workload estimates, and user-approved rescheduling.
- Deadline Radar, local notification preferences, analytics, and daily/weekly/monthly productivity history.
- Personalizable dashboard, light/dark/system appearance, task defaults, planner preferences, and workload settings.
- Pomodoro-style focus timer with configurable focus/break lengths, optional task association, and durable completed-session history.
- JSON backup and restore, and CSV downloads for tasks, projects, categories, task events, daily records, and focus sessions.
- Installable PWA with an offline application shell and cached production assets.

## Technology and architecture

- React 19 and TypeScript, built with Vite and Tailwind CSS.
- `src/App.tsx` provides the application shell and page navigation; `src/state/AppContext.tsx` coordinates shared state and UI actions.
- `src/pages` contains feature pages; `src/components` contains reusable layout, task, project, category, and notification UI.
- `src/storage/repository.ts` owns application data operations. `src/storage/indexedDbAdapter.ts` is the primary durable store and `src/storage/localStorageAdapter.ts` is used when IndexedDB is unavailable.
- `src/types/domain.ts` defines persisted records. Task event history is append-only; daily records are date snapshots; completed focus sessions are separate records.
- `public/manifest.webmanifest`, `public/icon.svg`, and `public/sw.js` provide PWA metadata, icon, offline caching, and notification event handling.
- `tests` contains Node test suites for Phases 2–7. Tests bundle the TypeScript sources with esbuild before running.

## Install and run

Install Node.js LTS, open PowerShell in the project directory, and run:

```powershell
npm.cmd install
npm.cmd run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). To build and serve a production version:

```powershell
npm.cmd run build
npm.cmd run preview
```

Run the automated suites with:

```powershell
npm.cmd test
```

## Windows and PWA installation

For regular Windows browser use, open the deployed HTTPS address in Microsoft Edge or Chrome. For an installed desktop-style window in Edge, open the browser menu, choose **Apps**, then **Install this site as an app** (the exact menu wording may vary by Edge version). In Chrome, use **Save and share** or the install icon in the address bar, then **Install page as app**.

The PWA manifest requests a standalone window. The service worker caches the app shell and production JavaScript/CSS assets on first installation/update. Open the app online once before relying on offline access. Offline use is limited to the last successfully cached build and the data already stored in that browser profile; updates require connectivity.

## Notifications

In Settings, enable notifications and grant browser permission. Use **Test Notification** to verify browser notification access. In-app notifications work while the app is open. Windows/Edge/Chrome desktop notifications require browser permission and may be affected by Windows Focus Assist, battery settings, and browser background-app policies.

The application does not use a Web Push server. A fully closed browser cannot be woken to deliver scheduled notifications. Periodic background sync is browser-dependent and best-effort; do not rely on it for critical reminders.

## Data storage, export, and restore

Records are stored in the current browser profile on this PC using IndexedDB, with Local Storage used only when IndexedDB is unavailable. No login, Supabase URL, API key, or network connection is required for local testing. Data is specific to this browser profile and local site origin; clearing browser site data, using a private window, or switching browsers can remove or hide it.

In **Settings → Local-First Data Persistence**:

- **Export JSON Backup** downloads tasks, projects, categories, task events, plans, daily snapshots, focus sessions, notification logs, and settings.
- CSV buttons export reusable task, project, category, event, daily-history, and focus-session records.
- Import first validates the selected JSON file and asks for confirmation. Before replacing local data, the app downloads a safety JSON backup of the current data. Keep that file in a safe location before continuing.

Backups are not encrypted. Store them somewhere private, and verify an export is present before clearing site data or changing devices. Restore accepts supported older backup versions and fills newer fields with defaults where possible.

## Troubleshooting

- **No saved records appear:** Confirm that you opened the same browser profile and origin as before. Browser storage is isolated by profile and site address.
- **Storage initialization error:** Do not clear browser data. Export is unavailable until the storage problem is resolved; check browser storage permissions and available disk space.
- **Offline launch fails:** Open the production app online once so the service worker can cache the app shell, and ensure the origin uses HTTPS or localhost.
- **Install option missing:** Use a secure HTTPS deployment, load the app once, and check that the browser supports PWA installation.
- **Desktop notifications do not appear:** Check the browser's site notification permission and Windows notification/Focus Assist settings. Notifications cannot wake a fully closed browser in this app.
- **Import is rejected:** Use a valid JSON backup exported by this app (or a supported older application version). The importer rejects malformed arrays, duplicate record identifiers, invalid task records, and unsupported versions without replacing stored data.

## Known limitations

- A running timer is held in page memory; completed sessions persist, but an active countdown is not restored after a page refresh or browser restart.
- The timer saves a completed focus session when the app is running and the timer reaches zero; it does not independently notify or wake the user.
- PWA installation, offline storage quota, periodic sync, and desktop notifications depend on the browser and Windows policies.
- Backup downloads can be blocked by browser download settings; verify that the safety backup file was downloaded before proceeding with a restore.
- Cross-device synchronization and server-side backups are intentionally not provided.
- Account login and cloud sync are deferred until deployment.
