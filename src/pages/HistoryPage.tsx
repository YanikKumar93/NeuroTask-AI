import React, { useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, Search, Save, History } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { HistoryEvent, HistoricalTaskSnapshot } from '../types/domain';
import { addDaysToDateString, getTodayDateString } from '../utils/date';
import {
  buildDailyProductivityRecord,
  getHistoricalTasksAtDate,
  getRecordedHistoryDates,
} from '../utils/history';

type HistoryTab = 'day' | 'week' | 'month' | 'timeline' | 'compare';
const tabs: Array<{ id: HistoryTab; label: string }> = [
  { id: 'day', label: 'Daily' },
  { id: 'week', label: 'Weekly' },
  { id: 'month', label: 'Monthly' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'compare', label: 'Compare' },
];

function dayRange(date: string): [string, string] {
  const day = new Date(`${date}T12:00:00`);
  const offset = (day.getDay() + 6) % 7;
  const start = addDaysToDateString(date, -offset);
  return [start, addDaysToDateString(start, 6)];
}

function monthRange(date: string): [string, string] {
  const [year, month] = date.split('-').map(Number);
  const start = `${year}-${String(month).padStart(2, '0')}-01`;
  const end = getTodayDateString(new Date(year, month, 0));
  return [start, end];
}

function countEvents(events: HistoryEvent[], type: HistoryEvent['type'], start: string, end: string): number {
  return events.filter((event) =>
    event.type === type && event.timestamp.slice(0, 10) >= start && event.timestamp.slice(0, 10) <= end
  ).length;
}

function historicalOverdueCount(date: string, snapshots: HistoricalTaskSnapshot[]): number {
  return snapshots.filter(
    (task) => task.status !== 'Completed' && task.deadlineDate !== null && task.deadlineDate < date
  ).length;
}

const Metric: React.FC<{ label: string; value: string | number }> = ({ label, value }) => (
  <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
    <div className="text-xs text-slate-500">{label}</div>
    <div className="mt-1 text-lg font-semibold text-slate-900 dark:text-slate-100">{value}</div>
  </div>
);

function TaskHistoryList({ title, tasks }: { title: string; tasks: HistoricalTaskSnapshot[] }) {
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <h3 className="text-sm font-semibold">{title} <span className="text-slate-400">({tasks.length})</span></h3>
      {tasks.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">No tasks recorded.</p>
      ) : (
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {tasks.map((task) => (
            <li key={task.id} className="py-2 flex items-center justify-between gap-3 text-sm">
              <span className="truncate">{task.title}</span>
              <span className="shrink-0 text-xs text-slate-500">{task.status} · {task.priority}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function eventLabel(event: HistoryEvent): string {
  if (
    event.type === 'project_updated' &&
    event.metadata?.field === 'status' &&
    event.newValue === 'Completed'
  ) return 'Project milestone reached';
  const labels: Partial<Record<HistoryEvent['type'], string>> = {
    task_created: 'Task created',
    task_started: 'Task started',
    task_status_changed: 'Status changed',
    task_completed: 'Task completed',
    task_reopened: 'Task reopened',
    task_deleted: 'Task deleted',
    task_rescheduled: 'Task rescheduled',
    task_priority_changed: 'Priority changed',
    task_deadline_changed: 'Deadline changed',
    task_description_updated: 'Description updated',
    task_project_changed: 'Project changed',
    task_category_changed: 'Category changed',
    daily_goal_updated: 'Daily goal updated',
    daily_goal_achieved: 'Daily goal achieved',
    daily_plan_updated: 'Daily plan updated',
    project_created: 'Project created',
    project_updated: 'Project updated',
    project_deleted: 'Project deleted',
    category_created: 'Category created',
    category_updated: 'Category updated',
    category_deleted: 'Category deleted',
    focus_added: 'Added to focus',
    focus_removed: 'Removed from focus',
  };
  return labels[event.type] ?? event.type.replaceAll('_', ' ');
}

export const HistoryPage: React.FC = () => {
  const {
    tasks, historyEvents, dailyPlans, dailyProductivityRecords, focusSessions,
    settings, saveDailyProductivityRecord,
  } = useApp();
  const [tab, setTab] = useState<HistoryTab>('day');
  const [selectedDate, setSelectedDate] = useState(getTodayDateString());
  const [search, setSearch] = useState('');
  const [eventFilter, setEventFilter] = useState('all');
  const [compareStartA, setCompareStartA] = useState(addDaysToDateString(getTodayDateString(), -13));
  const [compareEndA, setCompareEndA] = useState(addDaysToDateString(getTodayDateString(), -7));
  const [compareStartB, setCompareStartB] = useState(addDaysToDateString(getTodayDateString(), -6));
  const [compareEndB, setCompareEndB] = useState(getTodayDateString());
  const [savedNotice, setSavedNotice] = useState('');

  const dates = useMemo(
    () => getRecordedHistoryDates(historyEvents, dailyProductivityRecords),
    [historyEvents, dailyProductivityRecords]
  );
  const record = useMemo(
    () => buildDailyProductivityRecord(
      selectedDate, tasks, historyEvents, dailyPlans, settings.workload.unestimatedFallbackMinutes,
      dailyProductivityRecords
    ),
    [selectedDate, tasks, historyEvents, dailyPlans, settings.workload.unestimatedFallbackMinutes, dailyProductivityRecords]
  );
  const week = dayRange(selectedDate);
  const month = monthRange(selectedDate);
  const dayEvents = historyEvents.filter((event) =>
    event.timestamp.slice(0, 10) === selectedDate ||
    (event.type === 'daily_goal_achieved' && event.metadata?.date === selectedDate)
  );
  const dayFocusSessions = focusSessions.filter(
    (session) => session.completedAt.slice(0, 10) === selectedDate
  );
  const rangeEvents = (start: string, end: string) => historyEvents.filter(
    (event) => event.timestamp.slice(0, 10) >= start && event.timestamp.slice(0, 10) <= end
  );
  const periodSummary = (start: string, end: string) => {
    const events = rangeEvents(start, end);
    const snapshot = getHistoricalTasksAtDate(end, tasks, historyEvents);
    return {
      created: countEvents(events, 'task_created', start, end),
      completed: countEvents(events, 'task_completed', start, end),
      pending: snapshot.filter((task) => task.status !== 'Completed').length,
      overdue: historicalOverdueCount(end, snapshot),
      completionRate: countEvents(events, 'task_created', start, end) === 0
        ? 0
        : Math.round(
          countEvents(events, 'task_completed', start, end) /
          countEvents(events, 'task_created', start, end) * 100
        ),
      focusChanges: events.filter((event) => event.type === 'focus_added').length,
      completedFocusSessions: focusSessions.filter(
        (session) => session.completedAt.slice(0, 10) >= start && session.completedAt.slice(0, 10) <= end
      ).length,
      focusMinutes: focusSessions.filter(
        (session) => session.completedAt.slice(0, 10) >= start && session.completedAt.slice(0, 10) <= end
      ).reduce((total, session) => total + session.durationMinutes, 0),
    };
  };
  const periodActivity = (start: string, end: string) => {
    const taskIds = new Set(historyEvents
      .filter((event) => event.type === 'task_created' &&
        event.timestamp.slice(0, 10) >= start && event.timestamp.slice(0, 10) <= end)
      .map((event) => event.entityId));
    for (const task of tasks) {
      if (task.createdAt.slice(0, 10) >= start && task.createdAt.slice(0, 10) <= end) taskIds.add(task.id);
    }
    const snapshots = getHistoricalTasksAtDate(end, tasks, historyEvents)
      .filter((task) => taskIds.has(task.id));
    const countBy = (labels: string[]) => labels.reduce<Array<{ label: string; count: number }>>((result, label) => {
      const existing = result.find((item) => item.label === label);
      if (existing) existing.count++;
      else result.push({ label, count: 1 });
      return result;
    }, []);
    return {
      categories: countBy(snapshots.map((task) => task.categoryName ?? (task.categoryId ? 'Archived category' : 'Uncategorized'))),
      projects: countBy(snapshots.map((task) => task.projectName ?? (task.projectId ? 'Archived project' : 'Unassigned'))),
    };
  };
  const periodWorkloadMinutes = (start: string, end: string) => {
    let total = 0;
    for (let cursor = start; cursor <= end; cursor = addDaysToDateString(cursor, 1)) {
      total += buildDailyProductivityRecord(
        cursor, tasks, historyEvents, dailyPlans,
        settings.workload.unestimatedFallbackMinutes, dailyProductivityRecords
      ).estimatedWorkloadMinutes;
    }
    return total;
  };
  const filteredEvents = historyEvents.filter((event) => {
    const matchesText = `${event.entityTitle} ${eventLabel(event)}`.toLowerCase().includes(search.toLowerCase());
    const matchesType = eventFilter === 'all' || event.entityType === eventFilter;
    return matchesText && matchesType;
  });

  const moveDate = (amount: number) => {
    if (tab === 'month') {
      const [year, month, day] = selectedDate.split('-').map(Number);
      const target = new Date(year, month - 1 + amount, 1);
      const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
      target.setDate(Math.min(day, lastDay));
      setSelectedDate(getTodayDateString(target));
      return;
    }
    const days = tab === 'week' ? 7 : 1;
    setSelectedDate(addDaysToDateString(selectedDate, amount * days));
  };
  const saveRecord = async () => {
    if (selectedDate > getTodayDateString()) return;
    await saveDailyProductivityRecord(selectedDate);
    setSavedNotice('Daily record saved and frozen.');
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-indigo-600" />
            <h1 className="text-xl font-semibold">Productivity History</h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">An event-based record of task and planning changes.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => moveDate(-1)} className="rounded-lg border p-2 dark:border-slate-700" aria-label="Previous period"><ChevronLeft className="w-4 h-4" /></button>
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-sm">
            <CalendarDays className="w-4 h-4 text-slate-500" />
            <input aria-label="History date" type="date" value={selectedDate} onChange={(event) => setSelectedDate(event.target.value)} className="bg-transparent outline-none" />
          </label>
          <button type="button" onClick={() => moveDate(1)} className="rounded-lg border p-2 dark:border-slate-700" aria-label="Next period"><ChevronRight className="w-4 h-4" /></button>
        </div>
      </header>

      <nav className="flex gap-1 overflow-x-auto rounded-lg bg-slate-100 dark:bg-slate-900 p-1" aria-label="History views">
        {tabs.map((item) => (
          <button key={item.id} type="button" onClick={() => setTab(item.id)} className={`rounded-md px-3 py-2 text-sm whitespace-nowrap ${tab === item.id ? 'bg-white dark:bg-slate-800 font-medium shadow-sm' : 'text-slate-500'}`}>
            {item.label}
          </button>
        ))}
      </nav>

      {tab === 'day' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold">{new Date(`${selectedDate}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</h2>
            {dailyProductivityRecords.some((item) => item.date === selectedDate) ? (
              <span className="text-xs text-emerald-700 dark:text-emerald-400">Frozen daily record</span>
            ) : (
              <button type="button" disabled={selectedDate > getTodayDateString()} onClick={saveRecord} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"><Save className="w-3.5 h-3.5" /> Save daily snapshot</button>
            )}
          </div>
          {selectedDate <= getTodayDateString() && !dailyProductivityRecords.some((item) => item.date === selectedDate) && (
            <p className="text-xs text-slate-500">Saving freezes the current historical record for this date. Later task edits will not change it.</p>
          )}
          {savedNotice && <p role="status" className="text-xs text-emerald-600">{savedNotice}</p>}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Metric label="Planned" value={record.plannedTasks.length} />
            <Metric label="Completed" value={record.completedTasks.length} />
            <Metric label="Completion" value={`${record.completionPercentage}%`} />
            <Metric label="Estimated workload" value={`${Math.round(record.estimatedWorkloadMinutes / 60 * 10) / 10}h`} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <TaskHistoryList title="Planned tasks" tasks={record.plannedTasks} />
            <TaskHistoryList title="Completed" tasks={record.completedTasks} />
            <TaskHistoryList title="Uncompleted" tasks={record.pendingTasks} />
            <TaskHistoryList title="Carried forward" tasks={record.carriedForwardTasks} />
          </div>
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
            <h3 className="text-sm font-semibold">Daily goals</h3>
            {record.goals.length ? record.goals.map((goal) => {
              const progress = record.goalProgress.find((item) => item.goalId === goal.id);
              return <div key={goal.id} className="mt-2 flex justify-between text-sm"><span>{goal.title}</span><span>{progress?.current ?? 0}/{progress?.target ?? 0}</span></div>;
            }) : <p className="mt-2 text-sm text-slate-500">No goal record for this date.</p>}
            <p className="mt-3 text-xs text-slate-500">Completed before deadline: {record.completedBeforeDeadline} · after deadline: {record.completedAfterDeadline} · focus sessions: {record.focusSessionsCompleted ?? dayFocusSessions.length} ({record.focusSessionsMinutes ?? dayFocusSessions.reduce((total, session) => total + session.durationMinutes, 0)} min)</p>
            {record.notes && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-600 dark:text-slate-300">{record.notes}</p>}
          </section>
          <EventList events={dayEvents} />
        </div>
      )}

      {(tab === 'week' || tab === 'month') && (() => {
        const [start, end] = tab === 'week' ? week : month;
        const period = periodSummary(start, end);
        const activity = periodActivity(start, end);
        const datesInRange: string[] = [];
        for (let cursor = start; cursor <= end; cursor = addDaysToDateString(cursor, 1)) datesInRange.push(cursor);
        const monthWeeks: Array<{ start: string; end: string; created: number; completed: number }> = [];
        if (tab === 'month') {
          for (let cursor = start; cursor <= end;) {
            const weekEnd = addDaysToDateString(cursor, 6) < end ? addDaysToDateString(cursor, 6) : end;
            monthWeeks.push({
              start: cursor,
              end: weekEnd,
              created: countEvents(historyEvents, 'task_created', cursor, weekEnd),
              completed: countEvents(historyEvents, 'task_completed', cursor, weekEnd),
            });
            cursor = addDaysToDateString(weekEnd, 1);
          }
        }
        const dailyRecords = datesInRange.map((date) =>
          buildDailyProductivityRecord(date, tasks, historyEvents, dailyPlans, settings.workload.unestimatedFallbackMinutes, dailyProductivityRecords)
        );
        const workload = dailyRecords.reduce((sum, item) => sum + item.estimatedWorkloadMinutes, 0);
        return (
          <div className="space-y-4">
            <h2 className="font-semibold">{tab === 'week' ? `Week of ${start}` : new Date(`${start}T12:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Metric label="Created" value={period.created} /><Metric label="Completed" value={period.completed} />
              <Metric label="Remaining" value={period.pending} /><Metric label="Overdue at end" value={period.overdue} />
              <Metric label="Completion rate" value={`${period.completionRate}%`} /><Metric label="Estimated workload" value={`${Math.round(workload / 60)}h`} />
              <Metric label="Focus additions" value={period.focusChanges} />
              <Metric label="Focus sessions" value={period.completedFocusSessions} />
              <Metric label="Focus minutes" value={period.focusMinutes} />
            </div>
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
              <h3 className="text-sm font-semibold">Daily completion</h3>
              <div className="mt-4 flex h-36 items-end gap-1">
                {dailyRecords.map((item) => (
                  <button key={item.date} type="button" title={`${item.date}: ${item.completedTasks.length} completed`} onClick={() => { setSelectedDate(item.date); setTab('day'); }} className="flex-1 rounded-t bg-indigo-500/80 hover:bg-indigo-600" style={{ height: `${Math.max(4, item.plannedTasks.length ? item.completionPercentage : 0)}%` }} />
                ))}
              </div>
              <div className="mt-2 flex justify-between text-[10px] text-slate-400"><span>{start}</span><span>{end}</span></div>
            </section>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {dailyRecords.map((item) => (
                <button key={item.date} type="button" onClick={() => { setSelectedDate(item.date); setTab('day'); }} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-left hover:border-indigo-300">
                  <div className="text-xs text-slate-500">{item.date}</div>
                  <div className="mt-1 text-sm font-medium">{item.completedTasks.length} completed · {item.pendingTasks.length} pending · {item.completionPercentage}%</div>
                  <div className="mt-1 text-xs text-slate-500">{item.carriedForwardTasks.length} carried forward · {Math.round(item.estimatedWorkloadMinutes / 60 * 10) / 10}h planned</div>
                </button>
              ))}
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <ActivityBreakdown title="Category activity" items={activity.categories} />
              <ActivityBreakdown title="Project activity" items={activity.projects} />
            </div>
            {tab === 'month' && (
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <h3 className="text-sm font-semibold">Weekly summaries</h3>
                <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {monthWeeks.map((item) => (
                    <div key={item.start} className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-xs">
                      <div className="font-medium">{item.start} – {item.end}</div>
                      <div className="mt-1 text-slate-500">{item.created} created · {item.completed} completed</div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        );
      })()}

      {tab === 'timeline' && (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="flex flex-1 items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2">
              <Search className="w-4 h-4 text-slate-400" />
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search events or task names" className="w-full bg-transparent text-sm outline-none" />
            </label>
            <select aria-label="Filter history by type" value={eventFilter} onChange={(event) => setEventFilter(event.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm">
              <option value="all">All activity</option><option value="task">Tasks</option><option value="project">Projects</option><option value="category">Categories</option><option value="daily_plan">Planning</option>
            </select>
          </div>
          {dates.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">No history events have been recorded yet.</p>}
          <EventList events={filteredEvents} />
        </div>
      )}

      {tab === 'compare' && (
        <div className="space-y-4">
          <p className="text-sm text-slate-500">Compare activity from stored events and historical task snapshots.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <DateRange title="Period A" start={compareStartA} end={compareEndA} setStart={setCompareStartA} setEnd={setCompareEndA} />
            <DateRange title="Period B" start={compareStartB} end={compareEndB} setStart={setCompareStartB} setEnd={setCompareEndB} />
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {[['Period A', compareStartA, compareEndA], ['Period B', compareStartB, compareEndB]].map(([label, start, end]) => {
              const stats = periodSummary(String(start), String(end));
              const sessions = rangeEvents(String(start), String(end)).filter((event) => event.type === 'focus_added').length;
              const snapshots = getHistoricalTasksAtDate(String(end), tasks, historyEvents);
              return (
                <section key={String(label)} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                  <h3 className="text-sm font-semibold">{label} <span className="font-normal text-slate-500">{String(start)} – {String(end)}</span></h3>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Metric label="Tasks completed" value={stats.completed} /><Metric label="Tasks created" value={stats.created} />
                    <Metric label="Completion rate" value={`${stats.completionRate}%`} /><Metric label="Overdue at end" value={historicalOverdueCount(String(end), snapshots)} />
                    <Metric label="Focus additions" value={sessions} /><Metric label="Focus sessions" value={stats.completedFocusSessions} /><Metric label="Focus minutes" value={stats.focusMinutes} /><Metric label="Estimated workload" value={`${Math.round(periodWorkloadMinutes(String(start), String(end)) / 60)}h`} />
                  </div>
                </section>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex items-center gap-2 text-xs text-slate-400"><Clock3 className="w-3.5 h-3.5" /> Historical values use event snapshots; older records without snapshots may reflect current task details.</div>
      <p className="text-xs text-slate-400">Focus session totals use completed sessions currently available in local history.</p>
    </div>
  );
};

function DateRange({
  title, start, end, setStart, setEnd,
}: {
  title: string;
  start: string;
  end: string;
  setStart: (value: string) => void;
  setEnd: (value: string) => void;
}) {
  return (
    <fieldset className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <legend className="px-1 text-sm font-medium">{title}</legend>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <label className="text-xs text-slate-500">Start<input type="date" value={start} onChange={(event) => setStart(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1.5 text-sm" /></label>
        <label className="text-xs text-slate-500">End<input type="date" value={end} onChange={(event) => setEnd(event.target.value)} className="mt-1 block w-full rounded-md border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1.5 text-sm" /></label>
      </div>
    </fieldset>
  );
}

function ActivityBreakdown({
  title,
  items,
}: {
  title: string;
  items: Array<{ label: string; count: number }>;
}) {
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <h3 className="text-sm font-semibold">{title}</h3>
      {items.length ? (
        <ul className="mt-2 space-y-2">
          {items.sort((a, b) => b.count - a.count).map((item) => (
            <li key={item.label} className="flex justify-between gap-3 text-sm">
              <span className="truncate">{item.label}</span><span className="text-slate-500">{item.count}</span>
            </li>
          ))}
        </ul>
      ) : <p className="mt-2 text-sm text-slate-500">No categorized activity in this period.</p>}
    </section>
  );
}

function EventList({ events }: { events: HistoryEvent[] }) {
  const ordered = [...events].sort((a, b) => b.timestamp.localeCompare(a.timestamp));
  return (
    <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <h3 className="text-sm font-semibold">Activity <span className="text-slate-400">({ordered.length})</span></h3>
      {!ordered.length ? <p className="mt-3 text-sm text-slate-500">No matching events recorded.</p> : (
        <ol className="mt-3 space-y-3">
          {ordered.map((event) => (
            <li key={event.id} className="flex gap-3 text-sm">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap justify-between gap-x-3">
                  <span className="font-medium">{eventLabel(event)} · {event.entityTitle}</span>
                  <time className="text-xs text-slate-500">{new Date(event.timestamp).toLocaleString()}</time>
                </div>
                {event.previousValue !== undefined && (
                  <p className="mt-0.5 text-xs text-slate-500">{String(event.previousValue ?? '—')} → {String(event.newValue ?? '—')}</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
