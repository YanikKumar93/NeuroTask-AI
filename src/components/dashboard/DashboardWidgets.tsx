import React from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  CheckCircle2,
  Circle,
  Clock,
  Loader2,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Category, DeadlineClassification, Task } from '../../types/domain';
import { formatDuration, formatRelativeDate, formatTimeDisplay, isTaskOverdue } from '../../utils/date';
import { CategoryBadge, PriorityBadge, UrgencyBadge } from '../common/Badges';

interface StatCardProps {
  label: string;
  value: number | string;
  trend: string;
  icon: LucideIcon;
  accent: string;
  iconTone: string;
  onClick: () => void;
  index: number;
}

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  trend,
  icon: Icon,
  accent,
  iconTone,
  onClick,
  index,
}) => (
  <motion.button
    type="button"
    onClick={onClick}
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.28, delay: index * 0.05 }}
    whileHover={{ y: -3 }}
    className={`text-left rounded-2xl bg-gradient-to-br ${accent} bg-white dark:bg-[#1A2823] border p-5 cursor-pointer transition-shadow hover:shadow-[0_12px_30px_rgba(109,40,217,0.16)]`}
  >
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs font-medium text-slate-500 dark:text-[#A7B0AC]">{label}</span>
      <span className={`p-2 rounded-xl ${iconTone}`}>
        <Icon className="w-4 h-4" />
      </span>
    </div>
    <div className="mt-3 flex items-baseline justify-between gap-2">
      <span className="text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F1F5F2]">
        {value}
      </span>
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-600 dark:text-cyan-400">
        <TrendingUp className="w-3 h-3" />
        {trend}
      </span>
    </div>
  </motion.button>
);

interface TaskCardProps {
  task: Task;
  category?: Category;
  onToggleCompletion: () => void;
  onOpen: () => void;
}

export const TaskCard: React.FC<TaskCardProps> = ({
  task,
  category,
  onToggleCompletion,
  onOpen,
}) => {
  const completed = task.status === 'Completed';
  const overdue = isTaskOverdue(task);

  return (
    <motion.div
      layout
      whileHover={{ x: 3 }}
      transition={{ duration: 0.15 }}
      className={`relative pl-10 pr-3.5 py-3 rounded-xl border transition-colors ${
        completed
          ? 'bg-slate-50/60 border-slate-200/70 dark:bg-white/[0.02] dark:border-violet-500/10 opacity-65'
          : 'bg-white border-slate-200 dark:bg-[#121C19]/80 dark:border-violet-500/15 hover:border-violet-400/40'
      }`}
    >
      <button
        type="button"
        onClick={onToggleCompletion}
        aria-label={completed ? `Reopen ${task.title}` : `Complete ${task.title}`}
        className="absolute left-1.5 top-3.5 w-7 h-7 rounded-full bg-[#1A2823] flex items-center justify-center cursor-pointer transition-transform active:scale-90"
      >
        {completed ? (
          <CheckCircle2 className="w-5 h-5 text-cyan-400" />
        ) : (
          <Circle className="w-5 h-5 text-violet-400/70 hover:text-cyan-400" />
        )}
      </button>

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1.5">
          <button
            type="button"
            onClick={onOpen}
            className={`text-left text-sm font-medium hover:text-cyan-400 cursor-pointer ${
              completed ? 'line-through text-slate-400' : 'text-slate-900 dark:text-[#F1F5F2]'
            }`}
          >
            {task.title}
          </button>
          <div className="flex flex-wrap items-center gap-1.5">
            <CategoryBadge category={category} />
            <PriorityBadge priority={task.priority} />
            {task.estimatedDurationMinutes && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-[#A7B0AC]">
                <Clock className="w-3 h-3 text-cyan-400" />
                {formatDuration(task.estimatedDurationMinutes)}
              </span>
            )}
          </div>
        </div>

        {task.deadlineDate && (
          <span
            className={`text-[11px] font-semibold px-2 py-0.5 rounded-md shrink-0 ${
              overdue
                ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                : 'bg-violet-500/10 text-slate-600 dark:text-[#A7B0AC] border border-violet-500/15'
            }`}
          >
            {formatRelativeDate(task.deadlineDate)}
            {task.deadlineTime && ` · ${formatTimeDisplay(task.deadlineTime)}`}
          </span>
        )}
      </div>
    </motion.div>
  );
};

interface DeadlineCardProps {
  task: Task;
  classification: DeadlineClassification;
  onOpen: () => void;
}

export const DeadlineCard: React.FC<DeadlineCardProps> = ({ task, classification, onOpen }) => (
  <button
    type="button"
    onClick={onOpen}
    className="w-full py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-left hover:opacity-90 cursor-pointer"
  >
    <div className="min-w-0">
      <div className="text-xs font-semibold text-slate-900 dark:text-[#F1F5F2] truncate">
        {task.title}
      </div>
      <div className="text-[11px] text-slate-500 dark:text-[#A7B0AC]">
        Due {formatRelativeDate(task.deadlineDate!)}
        {task.deadlineTime && ` · ${formatTimeDisplay(task.deadlineTime)}`}
      </div>
    </div>
    <UrgencyBadge classification={classification} />
  </button>
);

interface AIPlannerCardProps {
  utilizationPercentage: number;
  capacityMinutes: number;
  optimizing: boolean;
  onOptimize: () => void;
  onOpenPlanner: () => void;
}

export const AIPlannerCard: React.FC<AIPlannerCardProps> = ({
  utilizationPercentage,
  capacityMinutes,
  optimizing,
  onOptimize,
  onOpenPlanner,
}) => (
  <section className="nt-neural-surface rounded-2xl p-6 space-y-4">
    <div className="nt-neural-mesh absolute inset-0 opacity-45 pointer-events-none" />
    <div className="relative z-10 space-y-4">
      <div className="flex items-center justify-between">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-cyan-400 p-[1.5px] shadow-[0_0_24px_rgba(109,40,217,0.28)]">
          <div className="w-full h-full rounded-[10px] bg-[#121C19] flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-cyan-300 animate-pulse" />
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
          {utilizationPercentage}% Capacity Used
        </span>
      </div>

      <div>
        <h3 className="text-lg font-bold text-[#F1F5F2]">AI Workflow Planner</h3>
        <p className="mt-1 text-xs text-[#A7B0AC] leading-relaxed">
          Let NeuroTask optimize your schedule. Automatically balances priorities, deadlines, and
          estimated effort around your {formatDuration(capacityMinutes)} daily capacity.
        </p>
      </div>

      <div className="h-2 rounded-full bg-[#0B1210]/80 overflow-hidden border border-violet-500/20">
        <motion.div
          initial={{ width: 0 }}
          animate={{ width: `${Math.min(100, utilizationPercentage)}%` }}
          transition={{ duration: 0.7, ease: 'easeOut' }}
          className="h-full rounded-full bg-gradient-to-r from-violet-500 via-indigo-500 to-cyan-400"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2.5 pt-1">
        <button
          type="button"
          onClick={onOptimize}
          disabled={optimizing}
          className="nt-btn-glow inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-70"
        >
          {optimizing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Optimizing...</span>
            </>
          ) : (
            <>
              <Zap className="w-3.5 h-3.5" />
              <span>Optimize Schedule</span>
            </>
          )}
        </button>
        <button
          type="button"
          onClick={onOpenPlanner}
          className="px-3.5 py-2.5 rounded-xl border border-violet-500/30 bg-[#121C19]/70 text-xs font-medium text-[#F1F5F2] hover:border-cyan-400/50 cursor-pointer"
        >
          Open Planner →
        </button>
      </div>
    </div>
  </section>
);

interface ProductivityChartProps {
  data: Array<{ day: string; completed: number; planned: number; score: number }>;
  onOpenAnalytics: () => void;
}

export const ProductivityChart: React.FC<ProductivityChartProps> = ({ data, onOpenAnalytics }) => (
  <section className="rounded-2xl bg-white dark:bg-[#1A2823] border border-slate-200 dark:border-violet-500/15 p-5 sm:p-6 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2.5">
        <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400">
          <Activity className="w-4 h-4" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F2]">
            Weekly Productivity Analytics
          </h3>
          <p className="text-xs text-slate-500 dark:text-[#A7B0AC]">
            Daily task completion versus planned workload over the last 7 days
          </p>
        </div>
      </div>

      <div className="flex items-center gap-4 text-xs">
        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-[#A7B0AC]">
          <span className="w-2.5 h-2.5 rounded-full bg-[#7C3AED]" />
          Completed
        </span>
        <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-[#A7B0AC]">
          <span className="w-2.5 h-2.5 rounded-full bg-[#3B82F6]" />
          Planned
        </span>
        <button
          type="button"
          onClick={onOpenAnalytics}
          className="font-medium text-violet-500 dark:text-cyan-400 hover:underline cursor-pointer"
        >
          Full Analytics →
        </button>
      </div>
    </div>

    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="ntCompletedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#7C3AED" stopOpacity={0.45} />
              <stop offset="95%" stopColor="#7C3AED" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="ntPlannedFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.32} />
              <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(167, 139, 250, 0.12)" vertical={false} />
          <XAxis
            dataKey="day"
            tick={{ fill: '#9CA3AF', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fill: '#9CA3AF', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: '#10091F',
              borderColor: 'rgba(167, 139, 250, 0.28)',
              borderRadius: '12px',
              color: '#FFFFFF',
              fontSize: '12px',
            }}
          />
          <Area
            type="monotone"
            dataKey="planned"
            name="Planned Tasks"
            stroke="#3B82F6"
            strokeWidth={2}
            fillOpacity={1}
            fill="url(#ntPlannedFill)"
          />
          <Area
            type="monotone"
            dataKey="completed"
            name="Completed Tasks"
            stroke="#7C3AED"
            strokeWidth={2.5}
            fillOpacity={1}
            fill="url(#ntCompletedFill)"
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  </section>
);
