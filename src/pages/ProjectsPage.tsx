import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Circle,
  Edit3,
  FolderKanban,
  Plus,
  Trash2,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { ProjectWithMetrics } from '../types/domain';
import { formatRelativeDate, formatTimeDisplay, isTaskOverdue } from '../utils/date';
import { CategoryBadge, PriorityBadge, StatusBadge } from '../components/common/Badges';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

export const ProjectsPage: React.FC = () => {
  const {
    projectsWithMetrics,
    tasks,
    categories,
    selectedProjectId,
    setSelectedProjectId,
    openCreateProjectModal,
    openEditProjectModal,
    deleteProject,
    openCreateTaskModal,
    openTaskDetail,
    toggleTaskCompletion,
  } = useApp();

  const [projectToDelete, setProjectToDelete] = useState<ProjectWithMetrics | null>(null);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const selectedProject = useMemo(
    () => projectsWithMetrics.find((p) => p.id === selectedProjectId) ?? null,
    [projectsWithMetrics, selectedProjectId]
  );

  const associatedTasks = useMemo(() => {
    if (!selectedProject) return [];
    return tasks
      .filter((t) => t.projectId === selectedProject.id)
      .sort((a, b) => {
        if (a.status === 'Completed' && b.status !== 'Completed') return 1;
        if (a.status !== 'Completed' && b.status === 'Completed') return -1;
        return (a.deadlineDate ?? '9999-99-99').localeCompare(b.deadlineDate ?? '9999-99-99');
      });
  }, [selectedProject, tasks]);

  // Project Detail View
  if (selectedProject) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedProjectId(null)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All Projects</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openEditProjectModal(selectedProject)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit Project</span>
            </button>
            <button
              type="button"
              onClick={() => setProjectToDelete(selectedProject)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete</span>
            </button>
            <button
              type="button"
              onClick={() => openCreateTaskModal({ projectId: selectedProject.id })}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Project Task</span>
            </button>
          </div>
        </div>

        {/* Project Summary Card */}
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <PriorityBadge priority={selectedProject.priority} />
                <StatusBadge status={selectedProject.status} />
                {selectedProject.overdueTasks > 0 && (
                  <span className="px-2 py-0.5 rounded-md text-xs font-medium bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800">
                    {selectedProject.overdueTasks} overdue task
                    {selectedProject.overdueTasks === 1 ? '' : 's'}
                  </span>
                )}
              </div>
              <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                {selectedProject.name}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
                {selectedProject.description || 'No project description provided.'}
              </p>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400 shrink-0">
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
                <div className="text-[11px] uppercase tracking-wide text-slate-400">Start Date</div>
                <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                  {selectedProject.startDate ? formatRelativeDate(selectedProject.startDate) : '—'}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
                <div className="text-[11px] uppercase tracking-wide text-slate-400">Deadline</div>
                <div className="mt-0.5 font-medium text-slate-800 dark:text-slate-200">
                  {selectedProject.deadline ? formatRelativeDate(selectedProject.deadline) : '—'}
                </div>
              </div>
            </div>
          </div>

          {/* Calculated Progress */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-2">
              <div className="text-slate-600 dark:text-slate-300 font-medium">
                Calculated Completion Progress ({selectedProject.completedTasks} of{' '}
                {selectedProject.totalTasks} tasks completed • {selectedProject.inProgressTasks} in
                progress)
              </div>
              <div className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
                {selectedProject.progressPercentage}%
              </div>
            </div>
            <div className="h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${selectedProject.progressPercentage}%` }}
              />
            </div>
          </div>
        </section>

        {/* Associated Tasks */}
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Associated Tasks ({associatedTasks.length})
            </h3>
          </div>

          {associatedTasks.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                No tasks assigned to this project yet.
              </p>
              <button
                type="button"
                onClick={() => openCreateTaskModal({ projectId: selectedProject.id })}
                className="mt-3 px-3.5 py-1.5 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
              >
                + Add First Task
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {associatedTasks.map((task) => {
                const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;
                const isCompleted = task.status === 'Completed';
                const overdue = isTaskOverdue(task);
                return (
                  <div
                    key={task.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => toggleTaskCompletion(task.id)}
                        className={`mt-0.5 shrink-0 cursor-pointer ${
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
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openTaskDetail(task.id)}
                          className={`text-left text-sm font-medium hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer ${
                            isCompleted
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </button>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <PriorityBadge priority={task.priority} />
                          <StatusBadge status={task.status} />
                          <CategoryBadge category={category} />
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {task.deadlineDate ? (
                        <span
                          className={`text-xs font-medium ${
                            overdue
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {formatRelativeDate(task.deadlineDate)}
                          {task.deadlineTime && ` • ${formatTimeDisplay(task.deadlineTime)}`}
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">No deadline</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <ConfirmDialog
          open={Boolean(projectToDelete)}
          title="Delete project?"
          description={
            projectToDelete
              ? `"${projectToDelete.name}" will be deleted. Associated tasks (${projectToDelete.totalTasks}) will remain in My Tasks without a project assignment.`
              : ''
          }
          confirmLabel="Delete Project"
          onConfirm={async () => {
            if (projectToDelete) {
              await deleteProject(projectToDelete.id);
            }
            setProjectToDelete(null);
          }}
          onCancel={() => setProjectToDelete(null)}
        />
      </div>
    );
  }

  // Projects Overview Grid
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-slate-500 dark:text-slate-400">
          {projectsWithMetrics.length} project{projectsWithMetrics.length === 1 ? '' : 's'} tracked •
          Progress is calculated automatically from linked tasks.
        </div>
        <button
          type="button"
          onClick={openCreateProjectModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </button>
      </div>

      {projectsWithMetrics.length === 0 ? (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 py-16 text-center px-4">
          <FolderKanban className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No projects yet.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Group related tasks into projects to track deadlines and completion progress.
          </p>
          <button
            type="button"
            onClick={openCreateProjectModal}
            className="mt-4 px-4 py-2 text-xs font-medium rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white cursor-pointer"
          >
            Create First Project
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {projectsWithMetrics.map((project) => (
            <div
              key={project.id}
              className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <PriorityBadge priority={project.priority} />
                    <StatusBadge status={project.status} />
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditProjectModal(project)}
                      title="Edit project"
                      aria-label={`Edit ${project.name}`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setProjectToDelete(project)}
                      title="Delete project"
                      aria-label={`Delete ${project.name}`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setSelectedProjectId(project.id)}
                    className="text-left text-base font-semibold text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer"
                  >
                    {project.name}
                  </button>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                    {project.description || 'No description'}
                  </p>
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="text-slate-500 dark:text-slate-400">
                      {project.completedTasks}/{project.totalTasks} tasks completed
                    </span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {project.progressPercentage}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                      style={{ width: `${project.progressPercentage}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {project.deadline ? `Due ${formatRelativeDate(project.deadline)}` : 'No deadline'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedProjectId(project.id)}
                    className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    View Details →
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(projectToDelete)}
        title="Delete project?"
        description={
          projectToDelete
            ? `"${projectToDelete.name}" will be deleted. Associated tasks (${projectToDelete.totalTasks}) will remain in My Tasks without a project assignment.`
            : ''
        }
        confirmLabel="Delete Project"
        onConfirm={async () => {
          if (projectToDelete) {
            await deleteProject(projectToDelete.id);
          }
          setProjectToDelete(null);
        }}
        onCancel={() => setProjectToDelete(null)}
      />
    </div>
  );
};
