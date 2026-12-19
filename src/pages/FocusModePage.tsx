import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Clock3, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { FocusSessionRecord } from '../types/domain';
import { getTodayDateString } from '../utils/date';
import {
  getRemainingSeconds,
  getResetFocusDurationSeconds,
  getTimerDurationSeconds,
  RESET_FOCUS_MINUTES,
} from '../utils/focusTimer';
import { FliqloClock } from '../components/focus/FliqloClock';

type TimerStatus = 'idle' | 'running' | 'paused' | 'complete';
type TimerKind = 'focus' | 'break';

function createSessionId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `focus-${crypto.randomUUID()}`
    : `focus-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export const FocusModePage: React.FC = () => {
  const { tasks, projects, focusSessions, settings, updateSettings, addFocusSession, notifyUser, openTaskDetail, focusTaskId } = useApp();
  const [durationMinutes, setDurationMinutes] = useState(settings.focus.sessionLengthMinutes);
  const [taskId, setTaskId] = useState('');
  const [status, setStatus] = useState<TimerStatus>('idle');
  const [kind, setKind] = useState<TimerKind>('focus');
  const [remainingSeconds, setRemainingSeconds] = useState(settings.focus.sessionLengthMinutes * 60);
  const [deadlineMs, setDeadlineMs] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [saveError, setSaveError] = useState('');
  const sessionRef = useRef<FocusSessionRecord | null>(null);
  const completionHandled = useRef(false);

  const selectedTask = tasks.find((task) => task.id === taskId);
  useEffect(() => {
    setTaskId(focusTaskId ?? '');
  }, [focusTaskId]);
  const todaySessions = useMemo(
    () => focusSessions.filter((session) => session.completedAt.slice(0, 10) === getTodayDateString()),
    [focusSessions]
  );
  const todayMinutes = todaySessions.reduce((total, session) => total + session.durationMinutes, 0);

  useEffect(() => {
    if (status !== 'running' || deadlineMs === null) return;
    const tick = () => {
      const seconds = getRemainingSeconds(deadlineMs);
      setRemainingSeconds(seconds);
      if (seconds === 0 && !completionHandled.current) {
        completionHandled.current = true;
        setStatus('complete');
        if (kind === 'focus' && sessionRef.current) {
          const completedSession = {
            ...sessionRef.current,
            completedAt: new Date().toISOString(),
          };
          sessionRef.current = completedSession;
          void addFocusSession(completedSession).then(async () => {
            setNotice('Focus session saved to your history.');
            setSaveError('');
            try {
              await notifyUser({
                dedupeKey: `focus-session-completed:${completedSession.id}`,
                type: 'focus_session_completed',
                taskId: completedSession.taskId,
                title: 'Focus session complete',
                body: `${completedSession.durationMinutes} focused minutes${completedSession.taskTitle ? ` on ${completedSession.taskTitle}` : ''}.`,
                priority: null,
              });
            } catch (notificationError) {
              setSaveError(notificationError instanceof Error ? `Session saved, but its notification failed: ${notificationError.message}` : 'Session saved, but its notification failed.');
            }
          }).catch((error: unknown) => {
            setSaveError(error instanceof Error ? error.message : 'Could not save this focus session.');
          });
        } else {
          setNotice('Break complete. Start another focus session when you are ready.');
        }
      }
    };
    tick();
    const intervalId = window.setInterval(tick, 250);
    return () => window.clearInterval(intervalId);
  }, [status, deadlineMs, kind, addFocusSession, notifyUser]);

  useEffect(() => {
    if (status !== 'idle') return;
    setRemainingSeconds(getTimerDurationSeconds(
      kind,
      durationMinutes,
      settings.focus.breakLengthMinutes
    ));
  }, [durationMinutes, kind, settings.focus.breakLengthMinutes, status]);

  const startTimer = (timerKind: TimerKind) => {
    const now = Date.now();
    completionHandled.current = false;
    setSaveError('');
    setNotice('');
    const timerDurationSeconds = getTimerDurationSeconds(
      timerKind,
      durationMinutes,
      settings.focus.breakLengthMinutes
    );
    if (timerKind === 'focus') {
      sessionRef.current = {
        id: createSessionId(),
        startedAt: new Date(now).toISOString(),
        completedAt: new Date(now + timerDurationSeconds * 1000).toISOString(),
        durationMinutes,
        taskId: selectedTask?.id ?? null,
        taskTitle: selectedTask?.title ?? null,
        projectId: selectedTask?.projectId ?? null,
      };
    } else {
      sessionRef.current = null;
    }
    setRemainingSeconds(timerDurationSeconds);
    setKind(timerKind);
    setDeadlineMs(now + timerDurationSeconds * 1000);
    setStatus('running');
  };

  const pauseTimer = () => {
    if (deadlineMs === null) return;
    const seconds = getRemainingSeconds(deadlineMs);
    setRemainingSeconds(seconds);
    setDeadlineMs(null);
    setStatus('paused');
  };

  const resumeTimer = () => {
    setDeadlineMs(Date.now() + remainingSeconds * 1000);
    completionHandled.current = false;
    setStatus('running');
  };

  const resetTimer = () => {
    setStatus('idle');
    setKind('focus');
    setDeadlineMs(null);
    setDurationMinutes(RESET_FOCUS_MINUTES);
    setRemainingSeconds(getResetFocusDurationSeconds());
    sessionRef.current = null;
    completionHandled.current = false;
    setNotice('');
    setSaveError('');
    if (settings.focus.sessionLengthMinutes !== RESET_FOCUS_MINUTES) {
      void updateSettings({
        focus: { ...settings.focus, sessionLengthMinutes: RESET_FOCUS_MINUTES },
      });
    }
  };

  const timerLength = getTimerDurationSeconds(
    kind,
    durationMinutes,
    settings.focus.breakLengthMinutes
  );
  const progress = timerLength > 0 ? (1 - remainingSeconds / timerLength) * 100 : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Timer className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-xl font-semibold">Focus Mode</h2>
          </div>
          <p className="mt-1 text-sm text-slate-500">A local Pomodoro timer. Completed focus sessions are saved on this device.</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900">
          Today: <strong>{todaySessions.length} sessions · {todayMinutes} min</strong>
        </div>
      </header>

      <section className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.75fr)]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 text-center dark:border-slate-800 dark:bg-slate-900 sm:p-7">
          <FliqloClock
            totalSeconds={remainingSeconds}
            running={status === 'running'}
            modeLabel={kind === 'break' ? 'Break Timer' : 'Focus Watch'}
            statusLabel={
              status === 'paused'
                ? 'Paused'
                : status === 'complete'
                  ? 'Complete'
                  : status === 'running'
                    ? 'Running'
                    : 'Ready'
            }
          />
          <div className="mx-auto mt-5 h-2 max-w-xl overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full rounded-full bg-indigo-600 transition-[width]" style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} />
          </div>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            {status === 'running' ? (
              <button type="button" onClick={pauseTimer} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white cursor-pointer"><Pause className="h-4 w-4" />Pause</button>
            ) : status === 'paused' ? (
              <button type="button" onClick={resumeTimer} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white cursor-pointer"><Play className="h-4 w-4" />Resume</button>
            ) : status === 'complete' && kind === 'focus' ? (
              <button type="button" onClick={() => startTimer('break')} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white cursor-pointer"><Play className="h-4 w-4" />Start break ({settings.focus.breakLengthMinutes} min)</button>
            ) : status === 'complete' && kind === 'break' ? (
              <button type="button" onClick={() => startTimer('focus')} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white cursor-pointer"><Play className="h-4 w-4" />Start focus</button>
            ) : (
              <button type="button" onClick={() => startTimer(kind)} className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white cursor-pointer"><Play className="h-4 w-4" />{kind === 'break' ? 'Start break' : 'Start focus'}</button>
            )}
            <button
              type="button"
              onClick={resetTimer}
              title="Reset timer to 20 minutes"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />Reset (20m)
            </button>
          </div>
          {notice && <p role="status" className="mt-4 text-sm text-emerald-700 dark:text-emerald-400">{notice}</p>}
          {saveError && <p role="alert" className="mt-4 text-sm text-rose-600 dark:text-rose-400">{saveError}</p>}
        </div>

        <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold">Session setup</h3>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Focus duration (minutes)
            <input type="number" min="1" max="180" value={durationMinutes} disabled={status === 'running' || status === 'paused'} onChange={(event) => {
              const next = Math.max(1, Math.min(180, Number(event.target.value) || 1));
              setDurationMinutes(next);
              void updateSettings({ focus: { ...settings.focus, sessionLengthMinutes: next } });
            }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 disabled:opacity-60" />
          </label>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Break duration (minutes)
            <input type="number" min="1" max="60" value={settings.focus.breakLengthMinutes} disabled={status === 'running' || status === 'paused'} onChange={(event) => {
              const next = Math.max(1, Math.min(60, Number(event.target.value) || 1));
              void updateSettings({ focus: { ...settings.focus, breakLengthMinutes: next } });
            }} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 disabled:opacity-60" />
          </label>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Associate with task (optional)
            <select value={taskId} disabled={status === 'running' || status === 'paused'} onChange={(event) => setTaskId(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800 disabled:opacity-60">
              <option value="">No task</option>
              {tasks.filter((task) => task.status !== 'Completed').map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
            </select>
          </label>
          {selectedTask && <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">Linked project: {projects.find((project) => project.id === selectedTask.projectId)?.name ?? 'None'}</p>}
        </aside>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-indigo-500" /><h3 className="text-sm font-semibold">Focus session history</h3></div>
        {focusSessions.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">Completed sessions will appear here.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {focusSessions.slice(0, 20).map((session) => (
              <li key={session.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span className="flex min-w-0 items-center gap-2 truncate"><CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />{session.taskTitle ?? 'Unassigned focus session'}</span>
                <span className="shrink-0 text-xs text-slate-500">{session.durationMinutes} min · {new Date(session.completedAt).toLocaleString()}</span>
                {session.taskId && tasks.some((task) => task.id === session.taskId) && <button type="button" onClick={() => openTaskDetail(session.taskId!)} className="text-xs text-indigo-600 hover:underline dark:text-indigo-400">Open task</button>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
