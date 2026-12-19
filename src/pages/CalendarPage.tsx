import React, { useMemo, useState } from 'react';
import {
  Activity,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Flag,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { Task, WorkloadClassification } from '../types/domain';
import {
  addDaysToDateString,
  formatDuration,
  formatRelativeDate,
  formatTimeDisplay,
  getTodayDateString,
  isTaskOverdue,
} from '../utils/date';
import {
  formatMonthYearLabel,
  getMonthGridDates,
  getWeekDates,
  parseDateStrLocal,
  shiftMonthAnchor,
} from '../utils/calendar';
import { evaluateDayWorkload, getTasksForDate } from '../utils/workload';
import { PriorityBadge, StatusBadge, WorkloadBadge } from '../components/common/Badges';

type CalendarViewMode = 'month' | 'week' | 'day' | 'deadlines' | 'workload';

const WEEKDAY_HEADERS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const PRIORITY_DOT: Record<Task['priority'], string> = {
  Critical: 'bg-rose-500',
  High: 'bg-amber-500',
  Medium: 'bg-sky-500',
  Low: 'bg-slate-400',
};

const STATUS_DOT: Record<Task['status'], string> = {
  'Not Started': 'bg-slate-400',
  'In Progress': 'bg-indigo-500',
  Completed: 'bg-emerald-500',
  'On Hold': 'bg-amber-500',
};

const WORKLOAD_CELL_TINT: Record<WorkloadClassification, string> = {
  Light: 'bg-emerald-50/50 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900/60',
  Moderate: 'bg-sky-50/50 border-sky-200 dark:bg-sky-950/20 dark:border-sky-900/60',
  Heavy: 'bg-amber-50/60 border-amber-300 dark:bg-amber-950/25 dark:border-amber-900/70',
  Overloaded: 'bg-rose-50/70 border-rose-300 dark:bg-rose-950/30 dark:border-rose-900/70',
};

export const CalendarPage: React.FC = () => {
  const {
    tasks,
    dailyPlans,
    settings,
    setActivePage,
    setSelectedPlannerDate,
    openCreateTaskModal,
    openTaskDetail,
    openRescheduleModal,
    toggleTaskCompletion,
  } = useApp();

  const todayStr = getTodayDateString();
  const [viewMode, setViewMode] = useState<CalendarViewMode>(settings.planner.defaultCalendarView);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [dropTargetDate, setDropTargetDate] = useState<string | null>(null);

  const handleTaskDropOnDate = (targetDateStr: string) => {
    if (!draggedTaskId) return;
    const task = tasks.find((t) => t.id === draggedTaskId);
    setDraggedTaskId(null);
    setDropTargetDate(null);
    if (task) {
      openRescheduleModal(task, targetDateStr);
    }
  };

  const anchorObj = useMemo(() => parseDateStrLocal(selectedDate), [selectedDate]);
  const monthGrid = useMemo(
    () => getMonthGridDates(anchorObj.getFullYear(), anchorObj.getMonth(), settings.planner.weekStartDay),
    [anchorObj, settings.planner.weekStartDay]
  );
  const weekDays = useMemo(
    () => getWeekDates(selectedDate, settings.planner.weekStartDay),
    [selectedDate, settings.planner.weekStartDay]
  );
  const weekdayHeaders = useMemo(
    () => [...WEEKDAY_HEADERS.slice(settings.planner.weekStartDay), ...WEEKDAY_HEADERS.slice(0, settings.planner.weekStartDay)],
    [settings.planner.weekStartDay]
  );

  const selectedDayInfo = useMemo(
    () => getTasksForDate(selectedDate, tasks, dailyPlans),
    [selectedDate, tasks, dailyPlans]
  );

  const selectedDayWorkload = useMemo(
    () => evaluateDayWorkload(selectedDate, tasks, dailyPlans, settings.workload),
    [selectedDate, tasks, dailyPlans, settings.workload]
  );

  const deadlineGroups = useMemo(() => {
    const dated = tasks
      .filter((t) => Boolean(t.deadlineDate))
      .sort((a, b) => (a.deadlineDate ?? '').localeCompare(b.deadlineDate ?? ''));

    const groups = new Map<string, Task[]>();
    for (const t of dated) {
      const key = t.deadlineDate!;
      const arr = groups.get(key) ?? [];
      arr.push(t);
      groups.set(key, arr);
    }
    return Array.from(groups.entries());
  }, [tasks]);

  const handleNavigate = (dir: -1 | 1) => {
    if (viewMode === 'month' || viewMode === 'workload') {
      setSelectedDate(shiftMonthAnchor(selectedDate, dir));
    } else if (viewMode === 'week') {
      setSelectedDate(addDaysToDateString(selectedDate, dir * 7));
    } else {
      setSelectedDate(addDaysToDateString(selectedDate, dir));
    }
  };

  const renderHeaderTitle = () => {
    if (viewMode === 'month' || viewMode === 'workload') {
      return formatMonthYearLabel(anchorObj.getFullYear(), anchorObj.getMonth());
    }
    if (viewMode === 'week') {
      return `Week of ${formatRelativeDate(weekDays[0].dateStr)} (${weekDays[0].dateStr})`;
    }
    if (viewMode === 'day') {
      return `${formatRelativeDate(selectedDate)} — ${selectedDate}`;
    }
    return 'All Task Deadlines';
  };

  const renderTaskChip = (task: Task, contextDateStr: string) => {
    const completed = task.status === 'Completed';
    const overdue = isTaskOverdue(task);
    const isDueHere = task.deadlineDate === contextDateStr;
    const isPlannedHere = task.plannedDate === contextDateStr;

    return (
      <button
        key={task.id}
        type="button"
        draggable
        onDragStart={(e) => {
          setDraggedTaskId(task.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', task.id);
        }}
        onDragEnd={() => {
          setDraggedTaskId(null);
          setDropTargetDate(null);
        }}
        title={`${task.title} — ${task.status} (drag onto another date to reschedule)`}
        onClick={(e) => {
          e.stopPropagation();
          openTaskDetail(task.id);
        }}
        className={`w-full text-left px-1.5 py-1 rounded text-[11px] flex items-center gap-1.5 border transition-colors cursor-pointer ${
          completed
            ? 'bg-slate-100/70 border-slate-200 text-slate-400 line-through dark:bg-slate-800/40 dark:border-slate-800'
            : overdue
              ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/60 dark:border-rose-800 dark:text-rose-200'
              : isDueHere
                ? 'bg-amber-50/70 border-amber-200 text-slate-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-slate-200'
                : 'bg-indigo-50/60 border-indigo-200 text-slate-800 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-slate-200'
        }`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${PRIORITY_DOT[task.priority]}`} />
        <span className="truncate flex-1 font-medium">{task.title}</span>
        <span
          aria-label={`Status: ${task.status}`}
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_DOT[task.status]}`}
        />
        {isDueHere && !completed && (
          <Flag className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400 shrink-0" />
        )}
        {isPlannedHere && !isDueHere && !completed && (
          <Clock className="w-2.5 h-2.5 text-indigo-500 shrink-0" />
        )}
      </button>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Bar: Navigation + View Switcher */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {viewMode !== 'deadlines' && (
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
              <button
                type="button"
                onClick={() => handleNavigate(-1)}
                aria-label="Previous period"
                className="p-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayStr)}
                className="px-3 py-1.5 text-xs font-semibold border-x border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => handleNavigate(1)}
                aria-label="Next period"
                className="p-2 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {renderHeaderTitle()}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-xs">
            {(
              [
                { id: 'month', label: 'Month' },
                { id: 'week', label: 'Week' },
                { id: 'day', label: 'Day' },
                { id: 'deadlines', label: 'Deadlines' },
                { id: 'workload', label: 'Workload' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setViewMode(tab.id)}
                className={`px-3 py-1.5 font-medium cursor-pointer transition-colors ${
                  viewMode === tab.id
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() =>
              openCreateTaskModal({
                plannedDate: selectedDate,
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Task on Date</span>
          </button>
        </div>
      </section>

      {/* Main Content + Selected Date Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className={viewMode === 'day' || viewMode === 'deadlines' ? 'xl:col-span-12' : 'xl:col-span-8'}>
          {/* MONTH VIEW */}
          {viewMode === 'month' && (
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
                {weekdayHeaders.map((wd) => (
                  <div
                    key={wd}
                    className="py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400"
                  >
                    {wd}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
                {monthGrid.map((cell) => {
                  const { allDayTasks } = getTasksForDate(cell.dateStr, tasks, dailyPlans);
                  const isToday = cell.dateStr === todayStr;
                  const isSelected = cell.dateStr === selectedDate;
                  return (
                    <div
                      key={cell.dateStr}
                      onClick={() => setSelectedDate(cell.dateStr)}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dropTargetDate !== cell.dateStr) setDropTargetDate(cell.dateStr);
                      }}
                      onDragLeave={() => {
                        if (dropTargetDate === cell.dateStr) setDropTargetDate(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        handleTaskDropOnDate(cell.dateStr);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => e.key === 'Enter' && setSelectedDate(cell.dateStr)}
                      className={`min-h-[110px] p-2 flex flex-col gap-1 cursor-pointer transition-colors ${
                        !cell.inCurrentMonth ? 'bg-slate-50/50 dark:bg-slate-950/30 opacity-60' : ''
                      } ${
                        dropTargetDate === cell.dateStr
                          ? 'ring-2 ring-inset ring-cyan-400 bg-cyan-500/10'
                          : isSelected
                            ? 'ring-2 ring-inset ring-indigo-500 bg-indigo-50/20 dark:bg-indigo-950/20'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center ${
                            isToday
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {cell.dayNumber}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openCreateTaskModal({
                              plannedDate: cell.dateStr,
                            });
                          }}
                          title={`Add task on ${cell.dateStr}`}
                          className="p-0.5 rounded text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-slate-800"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="space-y-1">
                        {allDayTasks.slice(0, 3).map((t) => renderTaskChip(t, cell.dateStr))}
                        {allDayTasks.length > 3 && (
                          <div className="text-[10px] font-medium text-slate-500 pl-1">
                            +{allDayTasks.length - 3} more
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* WEEK VIEW */}
          {viewMode === 'week' && (
            <section className="grid grid-cols-1 md:grid-cols-7 gap-3">
              {weekDays.map((day, idx) => {
                const w = evaluateDayWorkload(day.dateStr, tasks, dailyPlans, settings.workload);
                const isToday = day.dateStr === todayStr;
                const isSelected = day.dateStr === selectedDate;
                return (
                  <div
                    key={day.dateStr}
                    onClick={() => setSelectedDate(day.dateStr)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dropTargetDate !== day.dateStr) setDropTargetDate(day.dateStr);
                    }}
                    onDragLeave={() => {
                      if (dropTargetDate === day.dateStr) setDropTargetDate(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleTaskDropOnDate(day.dateStr);
                    }}
                    className={`rounded-xl bg-white dark:bg-slate-900 border p-3 flex flex-col gap-2.5 min-h-[260px] cursor-pointer ${
                      dropTargetDate === day.dateStr
                        ? 'border-cyan-400 ring-2 ring-cyan-400/60 bg-cyan-500/10'
                        : isSelected
                          ? 'border-indigo-500 ring-1 ring-indigo-500'
                          : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
                      <div>
                        <div className="text-[11px] font-semibold uppercase text-slate-400">
                          {weekdayHeaders[idx]}
                        </div>
                        <div
                          className={`text-sm font-bold ${
                            isToday ? 'text-indigo-600 dark:text-indigo-400' : ''
                          }`}
                        >
                          {day.dayNumber}
                        </div>
                      </div>
                      <WorkloadBadge classification={w.classification} label={w.classification} />
                    </div>

                    <div className="flex-1 space-y-1.5">
                      {w.tasks.length === 0 ? (
                        <p className="text-[11px] text-slate-400 italic">No tasks</p>
                      ) : (
                        w.tasks.map((t) => renderTaskChip(t, day.dateStr))
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openCreateTaskModal({
                          plannedDate: day.dateStr,
                        });
                      }}
                      className="w-full py-1 rounded-md text-[11px] font-medium border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 hover:text-indigo-600 hover:border-indigo-400 cursor-pointer"
                    >
                      + Add Task
                    </button>
                  </div>
                );
              })}
            </section>
          )}

          {/* WORKLOAD CALENDAR VIEW */}
          {viewMode === 'workload' && (
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-800/40">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <Activity className="w-4 h-4 text-indigo-600" />
                  <span>
                    Workload Calendar (Daily Capacity: {formatDuration(settings.workload.dailyCapacityMinutes)})
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <WorkloadBadge classification="Light" label="Light" />
                  <WorkloadBadge classification="Moderate" label="Balanced" />
                  <WorkloadBadge classification="Heavy" label="Heavy" />
                  <WorkloadBadge classification="Overloaded" label="Overloaded" />
                </div>
              </div>

              <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800">
                {weekdayHeaders.map((wd) => (
                  <div
                    key={wd}
                    className="py-2 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500"
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
                {monthGrid.map((cell) => {
                  const w = evaluateDayWorkload(
                    cell.dateStr,
                    tasks,
                    dailyPlans,
                    settings.workload
                  );
                  const isSelected = cell.dateStr === selectedDate;
                  const isToday = cell.dateStr === todayStr;

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => setSelectedDate(cell.dateStr)}
                      className={`min-h-[96px] p-2 text-left flex flex-col justify-between transition-colors cursor-pointer ${
                        !cell.inCurrentMonth ? 'opacity-45' : ''
                      } ${
                        w.activeTasks.length > 0 ? WORKLOAD_CELL_TINT[w.classification] : ''
                      } ${
                        isSelected ? 'ring-2 ring-inset ring-indigo-600' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span
                          className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center ${
                            isToday ? 'bg-indigo-600 text-white' : ''
                          }`}
                        >
                          {cell.dayNumber}
                        </span>
                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          {w.utilizationPercentage}%
                        </span>
                      </div>

                      <div className="space-y-1 w-full">
                        <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                          {w.activeTasks.length === 0
                            ? 'Free'
                            : `${formatDuration(w.activeEstimatedMinutes)} (${w.activeTasks.length})`}
                        </div>
                        <div className="h-1.5 rounded-full bg-white/80 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              w.classification === 'Overloaded'
                                ? 'bg-rose-600'
                                : w.classification === 'Heavy'
                                  ? 'bg-amber-500'
                                  : w.classification === 'Moderate'
                                    ? 'bg-sky-500'
                                    : 'bg-emerald-500'
                            }`}
                            style={{ width: `${Math.min(100, w.utilizationPercentage)}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* DAY VIEW */}
          {viewMode === 'day' && (
            <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Day Agenda — {formatRelativeDate(selectedDate)}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedDayWorkload.activeTasks.length} active •{' '}
                    {formatDuration(selectedDayWorkload.activeEstimatedMinutes)} estimated load
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <WorkloadBadge classification={selectedDayWorkload.classification} />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedPlannerDate(selectedDate);
                      setActivePage('planner');
                    }}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Open in Daily Planner
                  </button>
                </div>
              </div>

              {selectedDayInfo.allDayTasks.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">
                  No tasks planned or due on {selectedDate}.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedDayInfo.allDayTasks.map((task) => {
                    const completed = task.status === 'Completed';
                    return (
                      <div
                        key={task.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => void toggleTaskCompletion(task.id)}
                            className={`cursor-pointer ${
                              completed ? 'text-emerald-600' : 'text-slate-300 hover:text-indigo-600'
                            }`}
                          >
                            {completed ? (
                              <CheckCircle2 className="w-5 h-5" />
                            ) : (
                              <Circle className="w-5 h-5" />
                            )}
                          </button>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => openTaskDetail(task.id)}
                              className={`text-sm font-medium hover:text-indigo-600 cursor-pointer ${
                                completed ? 'line-through text-slate-400' : ''
                              }`}
                            >
                              {task.title}
                            </button>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <PriorityBadge priority={task.priority} />
                              <StatusBadge status={task.status} />
                              {task.deadlineTime && (
                                <span className="text-xs text-slate-500">
                                  Due {formatTimeDisplay(task.deadlineTime)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => openRescheduleModal(task)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Reschedule</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* DEADLINES VIEW */}
          {viewMode === 'deadlines' && (
            <section className="space-y-4">
              {deadlineGroups.length === 0 ? (
                <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 py-12 text-center text-sm text-slate-500">
                  No tasks have deadlines assigned yet.
                </div>
              ) : (
                deadlineGroups.map(([dateStr, groupTasks]) => (
                  <div
                    key={dateStr}
                    className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
                  >
                    <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-semibold">
                        <CalendarIcon className="w-4 h-4 text-indigo-600" />
                        <span>
                          {formatRelativeDate(dateStr)} ({dateStr})
                        </span>
                      </div>
                      <span className="text-xs text-slate-500">{groupTasks.length} tasks</span>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {groupTasks.map((task) => {
                        const completed = task.status === 'Completed';
                        return (
                          <div
                            key={task.id}
                            className="px-5 py-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <button
                                type="button"
                                onClick={() => void toggleTaskCompletion(task.id)}
                                className={`cursor-pointer ${
                                  completed ? 'text-emerald-600' : 'text-slate-300 hover:text-indigo-600'
                                }`}
                              >
                                {completed ? (
                                  <CheckCircle2 className="w-5 h-5" />
                                ) : (
                                  <Circle className="w-5 h-5" />
                                )}
                              </button>
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => openTaskDetail(task.id)}
                                  className={`text-sm font-medium hover:text-indigo-600 cursor-pointer ${
                                    completed ? 'line-through text-slate-400' : ''
                                  }`}
                                >
                                  {task.title}
                                </button>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                  <PriorityBadge priority={task.priority} />
                                  <StatusBadge status={task.status} />
                                  {task.deadlineTime && (
                                    <span className="text-xs text-slate-500">
                                      {formatTimeDisplay(task.deadlineTime)}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => openRescheduleModal(task)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span>Reschedule</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </section>
          )}
        </div>

        {/* Selected Date Inspector Sidebar (Month, Week, Workload modes) */}
        {(viewMode === 'month' || viewMode === 'week' || viewMode === 'workload') && (
          <aside className="xl:col-span-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4 h-fit">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                  Selected Date
                </div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {formatRelativeDate(selectedDate)} ({selectedDate})
                </h3>
              </div>
              <WorkloadBadge classification={selectedDayWorkload.classification} />
            </div>

            {/* Workload Breakdown */}
            <div className="rounded-xl bg-slate-50/70 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">Active Est. Load</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatDuration(selectedDayWorkload.activeEstimatedMinutes)} /{' '}
                  {formatDuration(selectedDayWorkload.capacityMinutes)} (
                  {selectedDayWorkload.utilizationPercentage}%)
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    selectedDayWorkload.classification === 'Overloaded'
                      ? 'bg-rose-600'
                      : selectedDayWorkload.classification === 'Heavy'
                        ? 'bg-amber-500'
                        : selectedDayWorkload.classification === 'Moderate'
                          ? 'bg-sky-500'
                          : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, selectedDayWorkload.utilizationPercentage)}%` }}
                />
              </div>
              {selectedDayWorkload.advisories.length > 0 && (
                <div className="text-[11px] text-slate-500 space-y-0.5 pt-1">
                  {selectedDayWorkload.advisories.map((a) => (
                    <div key={a}>• {a}</div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedPlannerDate(selectedDate);
                  setActivePage('planner');
                }}
                className="flex-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Open in Daily Planner
              </button>
              <button
                type="button"
                onClick={() =>
                  openCreateTaskModal({
                    plannedDate: selectedDate,
                  })
                }
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
              >
                + Add Task
              </button>
            </div>

            {/* Day Tasks List */}
            <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Tasks ({selectedDayInfo.allDayTasks.length})
              </div>
              {selectedDayInfo.allDayTasks.length === 0 ? (
                <p className="text-xs text-slate-400">No tasks scheduled for this date.</p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {selectedDayInfo.allDayTasks.map((task) => {
                    const completed = task.status === 'Completed';
                    return (
                      <div
                        key={task.id}
                        className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() => openTaskDetail(task.id)}
                            className={`text-left text-xs font-semibold hover:text-indigo-600 truncate block w-full cursor-pointer ${
                              completed ? 'line-through text-slate-400' : ''
                            }`}
                          >
                            {task.title}
                          </button>
                          <div className="flex items-center gap-1.5 mt-1">
                            <PriorityBadge priority={task.priority} />
                            {task.estimatedDurationMinutes && (
                              <span className="text-[11px] text-slate-400">
                                {formatDuration(task.estimatedDurationMinutes)}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => openRescheduleModal(task)}
                          title="Reschedule task"
                          className="p-1 rounded text-slate-400 hover:text-indigo-600 cursor-pointer shrink-0"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
