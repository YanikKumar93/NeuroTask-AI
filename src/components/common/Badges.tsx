import React from 'react';
import type {
  Category,
  DeadlineClassification,
  Priority,
  ProjectStatus,
  TaskStatus,
  WorkloadClassification,
} from '../../types/domain';

const PRIORITY_STYLES: Record<Priority, string> = {
  Low: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700/70',
  Medium: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30',
  High: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
  Critical: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/35',
};

const STATUS_STYLES: Record<TaskStatus | ProjectStatus, string> = {
  'Not Started':
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700/70',
  'In Progress':
    'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/35',
  Completed:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35',
  'On Hold':
    'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30',
};

const URGENCY_STYLES: Record<DeadlineClassification, string> = {
  Overdue:
    'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40',
  Critical:
    'bg-orange-50 text-orange-800 border-orange-300 dark:bg-violet-500/20 dark:text-violet-200 dark:border-violet-500/40',
  'At Risk':
    'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35',
  'On Track':
    'bg-sky-50 text-sky-700 border-sky-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
  Completed:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
};

const WORKLOAD_STYLES: Record<WorkloadClassification, string> = {
  Light:
    'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30',
  Moderate:
    'bg-sky-50 text-sky-700 border-sky-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30',
  Heavy:
    'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35',
  Overloaded:
    'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-500/20 dark:text-rose-300 dark:border-rose-500/40',
};

export const PriorityBadge: React.FC<{ priority: Priority }> = ({ priority }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${PRIORITY_STYLES[priority]}`}
  >
    {priority}
  </span>
);

export const StatusBadge: React.FC<{ status: TaskStatus | ProjectStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${STATUS_STYLES[status]}`}
  >
    {status}
  </span>
);

export const UrgencyBadge: React.FC<{
  classification: DeadlineClassification;
  title?: string;
}> = ({ classification, title }) => (
  <span
    title={title}
    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${URGENCY_STYLES[classification]}`}
  >
    {classification}
  </span>
);

export const WorkloadBadge: React.FC<{
  classification: WorkloadClassification;
  label?: string;
}> = ({ classification, label }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border ${WORKLOAD_STYLES[classification]}`}
  >
    {label ?? (classification === 'Moderate' ? 'Balanced' : classification)}
  </span>
);

export const CategoryBadge: React.FC<{
  category: Category | undefined;
  onClick?: () => void;
}> = ({ category, onClick }) => {
  if (!category) {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-500 border border-slate-200 dark:bg-white/5 dark:text-[#94A3B8] dark:border-violet-500/15">
        General
      </span>
    );
  }

  const baseClass =
    'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-white border border-slate-200 text-slate-700 dark:bg-white/5 dark:border-violet-500/20 dark:text-[#F8FAFC]';

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`${baseClass} hover:border-violet-500/40 transition-colors cursor-pointer`}
      >
        <span
          className="w-2 h-2 rounded-full shrink-0"
          style={{ backgroundColor: category.color }}
        />
        <span>{category.name}</span>
      </button>
    );
  }

  return (
    <span className={baseClass}>
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: category.color }}
      />
      <span>{category.name}</span>
    </span>
  );
};
