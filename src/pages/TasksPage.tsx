import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Bell,
  CheckCircle2,
  Circle,
  Edit3,
  Eye,
  FilterX,
  LayoutGrid,
  List,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type {
  Priority,
  SortDirection,
  Task,
  TaskSortField,
  TaskStatus,
} from '../types/domain';
import {
  formatCountdown,
  formatDuration,
  formatRelativeDate,
  formatTimeDisplay,
  isTaskOverdue,
} from '../utils/date';
import { classifyTaskDeadline } from '../utils/deadlineRadar';
import { filterAndSortTasks } from '../utils/metrics';
import { CategoryBadge, PriorityBadge, UrgencyBadge } from '../components/common/Badges';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

const STATUSES: (TaskStatus | 'All')[] = [
  'All',
  'Not Started',
  'In Progress',
  'On Hold',
  'Completed',
];
const TASK_STATUS_OPTIONS: TaskStatus[] = ['Not Started', 'In Progress', 'Completed', 'On Hold'];
const KANBAN_LANES: { status: TaskStatus; label: string }[] = [
  { status: 'Not Started', label: 'Pending' },
  { status: 'In Progress', label: 'In Progress' },
  { status: 'On Hold', label: 'On Hold' },
  { status: 'Completed', label: 'Completed' },
];

export const TasksPage: React.FC = () => {
  const {
    tasks,
    categories,
    projects,
    settings,
    taskFilters,
    setTaskFilters,
    resetTaskFilters,
    openCreateTaskModal,
    openEditTaskModal,
    openTaskDetail,
    openCategoryModal,
    toggleTaskCompletion,
    toggleTodaysFocus,
    updateTask,
    deleteTask,
    openFocusMode,
  } = useApp();

  const [sortField, setSortField] = useState<TaskSortField>(settings.defaultSortField);
  const [sortDirection, setSortDirection] = useState<SortDirection>(settings.defaultSortDirection);
  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'kanban'>('list');
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
  const [kanbanError, setKanbanError] = useState('');

  useEffect(() => {
    setSortField(settings.defaultSortField);
    setSortDirection(settings.defaultSortDirection);
  }, [settings.defaultSortField, settings.defaultSortDirection]);

  const priorityOptions: (Priority | 'All')[] = ['All', ...settings.tasks.priorityOrder];
  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );
  const projectMap = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects]
  );

  const visibleTasks = useMemo(
    () => filterAndSortTasks(tasks, taskFilters, sortField, sortDirection, new Date(), settings.tasks.priorityOrder),
    [tasks, taskFilters, sortField, sortDirection, settings.tasks.priorityOrder]
  );

  const updateTaskStatus = async (taskId: string, status: TaskStatus) => {
    setKanbanError('');
    try {
      await updateTask(taskId, { status });
    } catch (error) {
      setKanbanError(error instanceof Error ? error.message : 'Unable to update task status.');
    }
  };

  const hasActiveFilters =
    taskFilters.search !== '' ||
    taskFilters.priority !== 'All' ||
    taskFilters.status !== 'All' ||
    taskFilters.categoryId !== 'All' ||
    taskFilters.projectId !== 'All' ||
    taskFilters.onlyTodaysFocus ||
    taskFilters.hideCompleted ||
    taskFilters.onlyOverdue;

  return (
    <div className="space-y-5">
      {/* Toolbar & Filters */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={taskFilters.search}
              onChange={(e) => setTaskFilters((prev) => ({ ...prev, search: e.target.value }))}
              placeholder="Search tasks by title, description, notes, or #tag..."
              aria-label="Filter tasks by search"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => openFocusMode()} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
              <span aria-hidden="true">◷</span><span>Focus Mode</span>
            </button>
            <button
              type="button"
              onClick={openCategoryModal}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Tag className="w-3.5 h-3.5" />
              <span>Manage Categories</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateTaskModal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Task</span>
            </button>
          </div>
        </div>

        {/* Dropdown Filters + Sorting */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={taskFilters.priority}
            onChange={(e) =>
              setTaskFilters((prev) => ({
                ...prev,
                priority: e.target.value as Priority | 'All',
              }))
            }
            aria-label="Filter by priority"
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            {priorityOptions.map((p) => (
              <option key={p} value={p}>
                Priority: {p}
              </option>
            ))}
          </select>

          <select
            value={taskFilters.status}
            onChange={(e) =>
              setTaskFilters((prev) => ({
                ...prev,
                status: e.target.value as TaskStatus | 'All',
              }))
            }
            aria-label="Filter by status"
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                Status: {s}
              </option>
            ))}
          </select>

          <select
            value={taskFilters.categoryId}
            onChange={(e) => setTaskFilters((prev) => ({ ...prev, categoryId: e.target.value }))}
            aria-label="Filter by category"
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="All">Category: All</option>
            <option value="Uncategorized">Category: Uncategorized</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                Category: {c.name}
              </option>
            ))}
          </select>

          <select
            value={taskFilters.projectId}
            onChange={(e) => setTaskFilters((prev) => ({ ...prev, projectId: e.target.value }))}
            aria-label="Filter by project"
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
          >
            <option value="All">Project: All</option>
            <option value="Unassigned">Project: No Project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                Project: {p.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5">
            <select
              value={sortField}
              onChange={(e) => setSortField(e.target.value as TaskSortField)}
              aria-label="Sort tasks by"
              className="flex-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <option value="deadline">Sort: Deadline</option>
              <option value="priority">Sort: Priority</option>
              <option value="createdAt">Sort: Creation Date</option>
              <option value="status">Sort: Status</option>
              <option value="title">Sort: Title</option>
              <option value="estimatedDuration">Sort: Est. Duration</option>
            </select>
            <button
              type="button"
              onClick={() => setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'))}
              title={`Direction: ${sortDirection === 'asc' ? 'Ascending' : 'Descending'}`}
              aria-label="Toggle sort direction"
              className="px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-1 text-xs font-medium"
            >
              <ArrowDownUp className="w-3.5 h-3.5" />
              <span className="uppercase">{sortDirection}</span>
            </button>
          </div>
        </div>

        {/* Quick Pill Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                setTaskFilters((prev) => ({
                  ...prev,
                  onlyTodaysFocus: !prev.onlyTodaysFocus,
                }))
              }
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                taskFilters.onlyTodaysFocus
                  ? 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/60 dark:border-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Today&apos;s Focus</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setTaskFilters((prev) => ({
                  ...prev,
                  onlyOverdue: !prev.onlyOverdue,
                }))
              }
              className={`px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                taskFilters.onlyOverdue
                  ? 'bg-rose-50 border-rose-300 text-rose-700 dark:bg-rose-950/60 dark:border-rose-700 dark:text-rose-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Overdue Only
            </button>

            <button
              type="button"
              onClick={() =>
                setTaskFilters((prev) => ({
                  ...prev,
                  hideCompleted: !prev.hideCompleted,
                }))
              }
              className={`px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors ${
                taskFilters.hideCompleted
                  ? 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              Hide Completed
            </button>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetTaskFilters}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer"
              >
                <FilterX className="w-3 h-3" />
                <span>Clear filters</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-pressed={viewMode === 'list'}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                List
              </button>
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                aria-pressed={viewMode === 'kanban'}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
                  viewMode === 'kanban'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                Board
              </button>
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Showing <span className="font-semibold text-slate-800 dark:text-slate-200">{visibleTasks.length}</span> of{' '}
              <span className="font-semibold text-slate-800 dark:text-slate-200">{tasks.length}</span> tasks
            </div>
          </div>
        </div>
      </section>

      {/* Task List */}
      <section className={`rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden ${settings.tasks.defaultTaskView === 'compact' ? 'task-list-compact' : ''}`}>
        {viewMode === 'kanban' ? (
          <div className="p-4">
            {kanbanError && (
              <p role="alert" className="mb-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
                {kanbanError}
              </p>
            )}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-4">
              {KANBAN_LANES.map((lane) => {
                const laneTasks = visibleTasks.filter((task) => task.status === lane.status);
                return (
                  <div
                    key={lane.status}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (draggedTaskId) void updateTaskStatus(draggedTaskId, lane.status);
                      setDraggedTaskId(null);
                    }}
                    className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/30"
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                        {lane.label}
                      </h3>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                        {laneTasks.length}
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {laneTasks.map((task) => {
                        const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;
                        const radarEntry = classifyTaskDeadline(task, settings.radarRules);
                        return (
                          <article
                            key={task.id}
                            draggable
                            onDragStart={(event) => {
                              setDraggedTaskId(task.id);
                              event.dataTransfer.effectAllowed = 'move';
                              event.dataTransfer.setData('text/plain', task.id);
                            }}
                            onDragEnd={() => setDraggedTaskId(null)}
                            className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm transition-colors hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-indigo-700"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => openTaskDetail(task.id)}
                                className={`text-left text-sm font-medium hover:text-indigo-600 dark:hover:text-indigo-400 ${
                                  task.status === 'Completed'
                                    ? 'text-slate-400 line-through dark:text-slate-500'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {task.title}
                              </button>
                              <button
                                type="button"
                                onClick={() => setTaskToDelete(task)}
                                aria-label={`Delete ${task.title}`}
                                title="Delete task"
                                className="shrink-0 rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                            {task.description && (
                              <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                                {task.description}
                              </p>
                            )}
                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              <CategoryBadge category={category} />
                              <PriorityBadge priority={task.priority} />
                            </div>
                            {task.deadlineDate && (
                              <div className={`mt-2 text-[11px] ${isTaskOverdue(task) && task.status !== 'Completed' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'}`}>
                                Due {formatRelativeDate(task.deadlineDate)}
                                {task.status !== 'Completed' && (
                                  <span className="ml-1">· {formatCountdown(radarEntry.remainingMinutes)}</span>
                                )}
                              </div>
                            )}
                            <div className="mt-3 flex items-center justify-between gap-2">
                              <select
                                value={task.status}
                                onChange={(event) => void updateTaskStatus(task.id, event.target.value as TaskStatus)}
                                aria-label={`Status for ${task.title}`}
                                className="min-w-0 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                              >
                                {TASK_STATUS_OPTIONS.map((status) => (
                                  <option key={status} value={status}>{status === 'Not Started' ? 'Pending' : status}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => openEditTaskModal(task)}
                                aria-label={`Edit ${task.title}`}
                                title="Edit task"
                                className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400 cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </article>
                        );
                      })}
                      {laneTasks.length === 0 && (
                        <p className="rounded-lg border border-dashed border-slate-300 px-3 py-5 text-center text-xs text-slate-400 dark:border-slate-700">
                          Drop tasks here
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : visibleTasks.length === 0 ? (
          <div className="py-16 px-4 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No tasks match your current filters.
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Try clearing your filters or create a new task to get started.
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetTaskFilters}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Reset Filters
                </button>
              )}
              <button
                type="button"
                onClick={() => openCreateTaskModal()}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
              >
                Create Task
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 pl-4 pr-2 w-10">Done</th>
                  <th className="py-3 px-3">Task</th>
                  <th className="py-3 px-3 hidden md:table-cell">Category</th>
                  <th className="py-3 px-3 hidden xl:table-cell">Project</th>
                  {settings.tasks.displayPriority && <th className="py-3 px-3">Priority</th>}
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 hidden sm:table-cell">Deadline</th>
                  <th className="py-3 px-3 hidden lg:table-cell">Est.</th>
                  <th className="py-3 pl-2 pr-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-sm">
                {visibleTasks.map((task) => {
                  const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;
                  const project = task.projectId ? projectMap.get(task.projectId) : undefined;
                  const isCompleted = task.status === 'Completed';
                  const overdue = isTaskOverdue(task);
                  const radarEntry = classifyTaskDeadline(task, settings.radarRules);
                  const activeRemindersCount = task.reminders.filter((r) => r.enabled).length;

                  return (
                    <tr
                      key={task.id}
                      className={`group transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                        isCompleted ? 'opacity-70' : ''
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-3 pl-4 pr-2 align-top">
                        <button
                          type="button"
                          onClick={() => toggleTaskCompletion(task.id)}
                          aria-label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
                          className={`mt-0.5 cursor-pointer transition-colors ${
                            isCompleted
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-slate-300 hover:text-indigo-600 dark:text-slate-600 dark:hover:text-indigo-400'
                          }`}
                        >
                          {isCompleted ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <Circle className="w-5 h-5" />
                          )}
                        </button>
                      </td>

                      {/* Title & Tags */}
                      <td className="py-3 px-3 align-top max-w-xs">
                        <button
                          type="button"
                          onClick={() => openTaskDetail(task.id)}
                          className={`text-left font-medium hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer ${
                            isCompleted
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </button>
                        {task.description && (
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                            {task.description}
                          </p>
                        )}
                        {task.tags.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {task.tags.slice(0, 3).map((tag) => (
                              <span
                                key={tag}
                                className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                              >
                                #{tag}
                              </span>
                            ))}
                            {task.tags.length > 3 && (
                              <span className="text-[10px] text-slate-400">
                                +{task.tags.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Category */}
                      <td className="py-3 px-3 align-top hidden md:table-cell">
                        <CategoryBadge
                          category={category}
                          onClick={
                            category
                              ? () =>
                                  setTaskFilters((prev) => ({
                                    ...prev,
                                    categoryId: category.id,
                                  }))
                              : undefined
                          }
                        />
                      </td>

                      {/* Project */}
                      <td className="py-3 px-3 align-top hidden xl:table-cell">
                        {project ? (
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300 line-clamp-1">
                            {project.name}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>

                      {/* Priority */}
                      {settings.tasks.displayPriority && <td className="py-3 px-3 align-top">
                        <div className="flex flex-col items-start gap-1">
                          <PriorityBadge priority={task.priority} />
                          <UrgencyBadge
                            classification={radarEntry.classification}
                            title={radarEntry.reasons.join(' • ')}
                          />
                        </div>
                      </td>}

                      {/* Status inline change */}
                      <td className="py-3 px-3 align-top">
                        <select
                          value={task.status}
                          onChange={(e) =>
                            updateTask(task.id, { status: e.target.value as TaskStatus })
                          }
                          aria-label={`Status for ${task.title}`}
                          className="px-2 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          {TASK_STATUS_OPTIONS.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>

                      {/* Deadline */}
                      <td className="py-3 px-3 align-top hidden sm:table-cell whitespace-nowrap">
                        {task.deadlineDate ? (
                          <div
                            className={`text-xs font-medium ${
                              overdue
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {formatRelativeDate(task.deadlineDate)}
                            {settings.tasks.displayDeadlineTime && task.deadlineTime && ` • ${formatTimeDisplay(task.deadlineTime)}`}
                            {!isCompleted && (
                              <span className="block text-[11px] font-normal text-slate-400">
                                {formatCountdown(radarEntry.remainingMinutes)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">No deadline</span>
                        )}
                        {activeRemindersCount > 0 && !isCompleted && (
                          <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                            <Bell className="w-3 h-3" />
                            {activeRemindersCount}
                          </span>
                        )}
                      </td>

                      {/* Estimated */}
                      <td className="py-3 px-3 align-top hidden lg:table-cell text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatDuration(task.estimatedDurationMinutes)}
                      </td>

                      {/* Actions */}
                      <td className="py-3 pl-2 pr-4 align-top text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleTodaysFocus(task.id)}
                            title={
                              task.isTodaysFocus
                                ? "Remove from Today's Focus"
                                : "Add to Today's Focus"
                            }
                            aria-label={`Toggle Today's Focus for ${task.title}`}
                            className={`p-1.5 rounded-md cursor-pointer transition-colors ${
                              task.isTodaysFocus
                                ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/50'
                                : 'text-slate-400 hover:text-amber-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Sparkles className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openTaskDetail(task.id)}
                            title="View details"
                            aria-label={`View details for ${task.title}`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditTaskModal(task)}
                            title="Edit task"
                            aria-label={`Edit ${task.title}`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setTaskToDelete(task)}
                            title="Delete task"
                            aria-label={`Delete ${task.title}`}
                            className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(taskToDelete)}
        title="Delete task?"
        description={
          taskToDelete
            ? `"${taskToDelete.title}" will be permanently removed from local storage.`
            : ''
        }
        confirmLabel="Delete Task"
        onConfirm={async () => {
          if (taskToDelete) {
            await deleteTask(taskToDelete.id);
          }
          setTaskToDelete(null);
        }}
        onCancel={() => setTaskToDelete(null)}
      />
    </div>
  );
};
