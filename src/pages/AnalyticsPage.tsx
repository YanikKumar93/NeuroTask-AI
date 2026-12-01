import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FolderKanban,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { AnalyticsRangePreset } from '../utils/analytics';
import {
  getAnalyticsRange,
  getPeriodReport,
  getProductivityAnalytics,
  getProjectProgressSeries,
  getTopProductivityInsight,
} from '../utils/analytics';
import { formatDuration, formatRelativeDate, getTodayDateString, isTaskOverdue } from '../utils/date';

const RANGE_OPTIONS: { id: AnalyticsRangePreset; label: string }[] = [
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: '6m', label: 'Last 6 months' },
  { id: '12m', label: 'Last 12 months' },
  { id: 'all', label: 'All time' },
  { id: 'custom', label: 'Custom range' },
];

const COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#f43f5e', '#0ea5e9', '#8b5cf6', '#64748b'];

interface ChartSeries {
  label: string;
  color: string;
  values: number[];
}

const ChartCard: React.FC<{
  title: string;
  subtitle?: string;
  labels: string[];
  series: ChartSeries[];
  emptyMessage?: string;
  percentage?: boolean;
}> = ({ title, subtitle, labels, series, emptyMessage = 'No records in this date range.', percentage }) => {
  const hasData = series.some((item) => item.values.some((value) => value > 0));
  const chartWidth = Math.max(640, labels.length * 22);
  const chartHeight = 210;
  const left = 32;
  const right = 12;
  const top = 14;
  const bottom = 38;
  const plotWidth = chartWidth - left - right;
  const plotHeight = chartHeight - top - bottom;
  const maxValue = percentage ? 100 : Math.max(1, ...series.flatMap((item) => item.values));
  const x = (index: number) =>
    left + (labels.length <= 1 ? plotWidth / 2 : (index / (labels.length - 1)) * plotWidth);
  const y = (value: number) => top + plotHeight - (Math.min(maxValue, value) / maxValue) * plotHeight;
  const shownLabels = Math.min(7, labels.length);

  return (
    <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {!hasData ? (
        <div className="h-40 flex items-center justify-center text-xs text-slate-400">{emptyMessage}</div>
      ) : (
        <div className="overflow-x-auto">
          <svg
            role="img"
            aria-label={title}
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            className="w-full min-w-[640px] h-52"
          >
            {[0, 0.5, 1].map((step) => {
              const value = maxValue * step;
              const lineY = y(value);
              return (
                <g key={step}>
                  <line x1={left} y1={lineY} x2={chartWidth - right} y2={lineY} stroke="currentColor" className="text-slate-200 dark:text-slate-700" strokeDasharray="3 4" />
                  <text x={left - 5} y={lineY + 4} textAnchor="end" className="fill-slate-400" fontSize="10">
                    {percentage ? `${Math.round(value)}%` : Math.round(value)}
                  </text>
                </g>
              );
            })}
            {series.map((item) => (
              <g key={item.label}>
                {item.values.length === 1 ? (
                  <circle cx={x(0)} cy={y(item.values[0])} r="3" fill={item.color} />
                ) : (
                  <>
                    <path
                      d={item.values.map((value, index) => `${index === 0 ? 'M' : 'L'} ${x(index)} ${y(value)}`).join(' ')}
                      fill="none"
                      stroke={item.color}
                      strokeWidth="2"
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                    {item.values.length <= 45 &&
                      item.values.map((value, index) => (
                        <circle key={`${item.label}-${index}`} cx={x(index)} cy={y(value)} r="2.5" fill={item.color}>
                          <title>{labels[index]}: {value}{percentage ? '%' : ''}</title>
                        </circle>
                      ))}
                  </>
                )}
              </g>
            ))}
            {labels.map((label, index) => {
              const labelStep = Math.max(1, Math.ceil(labels.length / shownLabels));
              if (index % labelStep !== 0 && index !== labels.length - 1) return null;
              return (
                <text key={`${label}-${index}`} x={x(index)} y={chartHeight - 10} textAnchor="middle" className="fill-slate-400" fontSize="9">
                  {label}
                </text>
              );
            })}
          </svg>
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {series.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
            {item.label}
          </span>
        ))}
      </div>
    </section>
  );
};

const DistributionCard: React.FC<{
  title: string;
  items: { id: string; label: string; total: number; completed: number; pending: number; completionRate: number }[];
  emptyMessage?: string;
}> = ({ title, items, emptyMessage = 'No records to compare yet.' }) => (
  <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
    {items.length === 0 ? (
      <div className="py-8 text-center text-xs text-slate-400">{emptyMessage}</div>
    ) : (
      <div className="space-y-3">
        {items.map((item, index) => (
          <div key={item.id} className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-slate-700 dark:text-slate-300">{item.label}</span>
              <span className="shrink-0 text-slate-500">
                {item.completed} complete · {item.pending} pending · {item.completionRate}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              <div
                className="h-full"
                style={{
                  width: `${item.total ? (item.completed / item.total) * 100 : 0}%`,
                  backgroundColor: COLORS[index % COLORS.length],
                }}
              />
            </div>
          </div>
        ))}
      </div>
    )}
  </section>
);

const CountDistributionCard: React.FC<{
  title: string;
  items: { label: string; count: number }[];
}> = ({ title, items }) => {
  const max = Math.max(1, ...items.map((item) => item.count));
  return (
    <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400">No days in this range.</div>
      ) : (
        <div className="space-y-3">
          {items.map((item, index) => (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
                <span className="text-slate-500">{item.count} days</span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(item.count / max) * 100}%`,
                    backgroundColor: COLORS[index % COLORS.length],
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

export const AnalyticsPage: React.FC = () => {
  const { tasks, projects, categories, historyEvents, focusSessions, settings, setSelectedProjectId, setActivePage } = useApp();
  const [rangePreset, setRangePreset] = useState<AnalyticsRangePreset>('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState(getTodayDateString());
  const [projectFilter, setProjectFilter] = useState('all');
  const [projectAnalysisId, setProjectAnalysisId] = useState('');
  const [reportKind, setReportKind] = useState<'week' | 'month'>('week');

  const range = useMemo(
    () => getAnalyticsRange(rangePreset, tasks, historyEvents, customStart, customEnd),
    [rangePreset, tasks, historyEvents, customStart, customEnd]
  );
  const analyticsTasks = useMemo(
    () => projectFilter === 'all'
      ? tasks
      : tasks.filter((task) =>
          projectFilter === 'unassigned'
            ? task.projectId === null
            : task.projectId === projectFilter
        ),
    [tasks, projectFilter]
  );
  const analyticsHistory = useMemo(
    () => projectFilter === 'all'
      ? historyEvents
      : historyEvents.filter((event) => analyticsTasks.some((task) => task.id === event.entityId)),
    [projectFilter, historyEvents, analyticsTasks]
  );
  const summary = useMemo(
    () => getProductivityAnalytics(analyticsTasks, projects, categories, analyticsHistory, range, new Date(), settings.workload),
    [analyticsTasks, projects, categories, analyticsHistory, range, settings.workload]
  );
  const weeklyReport = useMemo(
    () => getPeriodReport('week', analyticsTasks, categories, projects, analyticsHistory, range.endDate, settings.workload),
    [analyticsTasks, categories, projects, analyticsHistory, range.endDate, settings.workload]
  );
  const monthlyReport = useMemo(
    () => getPeriodReport('month', analyticsTasks, categories, projects, analyticsHistory, range.endDate, settings.workload),
    [analyticsTasks, categories, projects, analyticsHistory, range.endDate, settings.workload]
  );
  const report = reportKind === 'week' ? weeklyReport : monthlyReport;
  const selectedProject = projects.find((project) => project.id === projectAnalysisId);
  const rangeTaskIds = new Set(
    tasks
      .filter((task) => {
        const created = new Date(task.createdAt);
        if (Number.isNaN(created.getTime())) return false;
        const createdDate = getTodayDateString(created);
        return createdDate >= range.startDate && createdDate <= range.endDate;
      })
      .map((task) => task.id)
  );
  const projectTasks = tasks.filter(
    (task) => task.projectId === projectAnalysisId && rangeTaskIds.has(task.id)
  );
  const projectCompleted = projectTasks.filter((task) => task.status === 'Completed').length;
  const focusInRange = focusSessions.filter(
    (session) => session.completedAt.slice(0, 10) >= range.startDate && session.completedAt.slice(0, 10) <= range.endDate
  );
  const projectFocusSessions = focusSessions.filter((session) => session.projectId === projectAnalysisId);
  const projectProgress = useMemo(
    () => projectAnalysisId
      ? getProjectProgressSeries(projectAnalysisId, tasks, historyEvents, range)
      : [],
    [projectAnalysisId, tasks, historyEvents, range]
  );
  const projectProgressLabels = projectProgress.map((point) =>
    new Date(`${point.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  );

  const today = getTodayDateString();
  const bestDay = [...summary.buckets].sort((a, b) => b.completed - a.completed)[0];
  const topInsight = getTopProductivityInsight(summary);
  const statusItems = summary.statusDistribution.filter((item) => item.total > 0);
  const priorityItems = summary.priorityDistribution.filter((item) => item.total > 0);
  const chartCaption = summary.buckets.length > 90
    ? 'Grouped into monthly buckets for readability.'
    : summary.buckets.length > 30
      ? 'Grouped into weekly buckets for readability.'
      : 'Daily totals.';

  const statCards = [
    { label: 'Tasks created', value: summary.created, icon: CalendarDays, detail: 'created in range' },
    { label: 'Tasks completed', value: summary.completed, icon: CheckCircle2, detail: 'completion events in range' },
    { label: 'Pending', value: summary.pending, icon: Clock3, detail: 'from range-created tasks' },
    { label: 'In progress', value: summary.inProgress, icon: Activity, detail: 'from range-created tasks' },
    { label: 'Overdue now', value: summary.overdue, icon: Target, detail: 'range-created active tasks' },
    { label: 'Completion rate', value: `${summary.completionPercentage}%`, icon: TrendingUp, detail: 'created cohort completed to date' },
  ];

  return (
    <div className="space-y-5">
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {RANGE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => setRangePreset(option.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                  rangePreset === option.id
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          {rangePreset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs text-slate-500">
                From <input type="date" value={customStart} max={customEnd} onChange={(event) => setCustomStart(event.target.value)} className="ml-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-slate-800 dark:text-slate-200" />
              </label>
              <label className="text-xs text-slate-500">
                To <input type="date" value={customEnd} min={customStart} max={today} onChange={(event) => setCustomEnd(event.target.value)} className="ml-1 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-slate-800 dark:text-slate-200" />
              </label>
            </div>
          )}
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <span>Project filter</span>
          <select value={projectFilter} onChange={(event) => setProjectFilter(event.target.value)} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-2 text-slate-700 dark:text-slate-200">
            <option value="all">All projects</option>
            <option value="unassigned">Unassigned</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </div>
        <p className="w-full text-[11px] text-slate-400">
          {formatRelativeDate(range.startDate)} – {formatRelativeDate(range.endDate)} · {chartCaption}
        </p>
      </section>

      <section className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        {statCards.map(({ label, value, icon: Icon, detail }) => (
          <div key={label} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500">{label}</span>
              <Icon className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{value}</div>
            <div className="text-[10px] text-slate-400">{detail}</div>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          ['Completed before deadline', summary.completedBeforeDeadline],
          ['Completed after deadline', summary.completedAfterDeadline],
          ['Daily average', summary.dailyProductivity],
          ['Weekly average', summary.weeklyProductivity],
          ['Monthly average', summary.monthlyProductivity],
          ['Average bucket completion rate', `${summary.averageCompletionRate}%`],
          ['Previous-period rate change', `${summary.completionChange > 0 ? '+' : ''}${summary.completionChange} pts`],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-3.5 py-3">
            <div className="text-[11px] text-slate-500">{label}</div>
            <div className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100">{value}</div>
          </div>
        ))}
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Focus sessions</div>
          <div className="mt-1 text-xl font-semibold">{focusInRange.length}</div>
          <div className="text-[10px] text-slate-400">completed in selected range</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500">Tracked focus time</div>
          <div className="mt-1 text-xl font-semibold">{focusInRange.reduce((total, session) => total + session.durationMinutes, 0)} min</div>
          <div className="text-[10px] text-slate-400">from saved session records</div>
        </div>
      </section>

      {topInsight && (
        <section className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/60 dark:bg-indigo-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">Data snapshot</h3>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-200">{topInsight}</p>
            {bestDay && bestDay.completed > 0 && (
              <p className="mt-0.5 text-xs text-slate-500">
                Highest completion bucket: {bestDay.label} ({bestDay.completed}).
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
            {summary.completionChange >= 0 ? <ArrowUpRight className="w-4 h-4 text-emerald-500" /> : <ArrowDownRight className="w-4 h-4 text-rose-500" />}
            {summary.completionChange >= 0 ? '+' : ''}{summary.completionChange} percentage points vs previous range
          </div>
        </section>
      )}

      <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <ChartCard
          title="Tasks created versus completed"
          subtitle="Daily, weekly, or monthly task counts according to the selected range."
          labels={summary.buckets.map((bucket) => bucket.label)}
          series={[
            { label: 'Created', color: '#4f46e5', values: summary.buckets.map((bucket) => bucket.created) },
            { label: 'Completed', color: '#10b981', values: summary.buckets.map((bucket) => bucket.completed) },
          ]}
        />
        <ChartCard
          title="Completion rate over time"
          subtitle="Share of tasks created in each time bucket that are currently completed."
          labels={summary.buckets.map((bucket) => bucket.label)}
          percentage
          series={[{ label: 'Created-cohort completion rate', color: '#0ea5e9', values: summary.buckets.map((bucket) => bucket.completionRate) }]}
        />
        <ChartCard
          title="Overdue task trend"
          subtitle="Active tasks whose deadline falls within each time bucket."
          labels={summary.buckets.map((bucket) => bucket.label)}
          series={[{ label: 'Overdue deadlines', color: '#f43f5e', values: summary.buckets.map((bucket) => bucket.overdue) }]}
        />
        <ChartCard
          title="Planned workload pattern"
          subtitle="Estimated minutes for currently active tasks scheduled in each bucket."
          labels={summary.buckets.map((bucket) => bucket.label)}
          series={[{ label: 'Estimated minutes', color: '#8b5cf6', values: summary.buckets.map((bucket) => bucket.workloadMinutes) }]}
        />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <DistributionCard title="Tasks by priority" items={priorityItems} />
        <DistributionCard title="Tasks by status" items={statusItems} />
        <DistributionCard title="Category completion" items={summary.categoryDistribution} />
        <DistributionCard title="Project completion" items={summary.projectDistribution} />
        <CountDistributionCard title="Workload distribution by day" items={summary.workloadDistribution} />
      </section>

      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Productivity report</h3>
              <p className="text-xs text-slate-500">The selected range&apos;s ending date anchors the report.</p>
            </div>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5">
            {(['week', 'month'] as const).map((kind) => (
              <button key={kind} type="button" onClick={() => setReportKind(kind)} className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize cursor-pointer ${reportKind === kind ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                {kind} report
              </button>
            ))}
          </div>
        </div>
        <div className="text-xs text-slate-500">
          {formatRelativeDate(report.startDate)} – {formatRelativeDate(report.endDate)} · Previous period: {report.previousCompleted} completed, {report.previousCreated} created, {report.previousOverdue} overdue · rate {report.previousCompletionRate}%
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
          {[
            ['Created', report.created],
            ['Completed', report.completed],
            ['Pending', report.pending],
            ['Overdue', report.overdue],
            ['Completion rate', `${report.completionRate}%`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3">
              <div className="text-[11px] text-slate-500">{label}</div>
              <div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{value}</div>
            </div>
          ))}
        </div>
        {report.categories.length === 0 && report.projects.length === 0 ? (
          <p className="text-xs text-slate-400">No task records were created in this reporting period.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div>
              <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Category distribution</div>
              {report.categories.length === 0 ? <p className="text-slate-400">No category data.</p> : report.categories.slice(0, 5).map((item) => <p key={item.id} className="text-slate-500 py-0.5">{item.label}: {item.completed} complete, {item.pending} pending</p>)}
            </div>
            <div>
              <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Project progress</div>
              {report.projects.length === 0 ? <p className="text-slate-400">No project data.</p> : report.projects.slice(0, 5).map((item) => <p key={item.id} className="text-slate-500 py-0.5">{item.label}: {item.completed} complete, {item.pending} pending</p>)}
            </div>
            <div>
              <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1">Planned workload</div>
              <p className="text-slate-500 py-0.5">{formatDuration(report.workloadMinutes)} of estimated active task time in this period.</p>
              <p className="mt-2 text-[11px] text-slate-400">Focus: {focusInRange.length} sessions · {focusInRange.reduce((total, session) => total + session.durationMinutes, 0)} min.</p>
            </div>
          </div>
        )}
      </section>

      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-indigo-500" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Project analytics</h3>
              <p className="text-xs text-slate-500">Task totals use current project records created in the selected range; trends use completion events.</p>
            </div>
          </div>
          <select value={projectAnalysisId} onChange={(event) => setProjectAnalysisId(event.target.value)} className="max-w-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-200">
            <option value="">Select a project</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </div>
        {!selectedProject ? (
          <p className="py-5 text-center text-xs text-slate-400">{projects.length === 0 ? 'Create a project to see project analytics.' : 'Choose a project to inspect its progress.'}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
              {[
                ['Total tasks', projectTasks.length],
                ['Completed', projectCompleted],
                ['Remaining', projectTasks.length - projectCompleted],
                ['Completion', `${projectTasks.length ? Math.round((projectCompleted / projectTasks.length) * 100) : 0}%`],
                ['Overdue', projectTasks.filter((task) => isTaskOverdue(task)).length],
              ].map(([label, value]) => <div key={label} className="rounded-lg bg-slate-50 dark:bg-slate-800/50 p-3"><div className="text-[11px] text-slate-500">{label}</div><div className="mt-1 font-semibold text-slate-900 dark:text-slate-100">{value}</div></div>)}
            </div>
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-slate-600 dark:text-slate-300">Deadline: {selectedProject.deadline ? formatRelativeDate(selectedProject.deadline) : 'Not set'}</span>
              <span className="text-slate-500">{projectFocusSessions.length} focus sessions · {projectFocusSessions.reduce((total, session) => total + session.durationMinutes, 0)} min</span>
              <button type="button" onClick={() => { setSelectedProjectId(selectedProject.id); setActivePage('projects'); }} className="text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer">Open project</button>
            </div>
            {projectProgress.length > 0 ? (
              <ChartCard title={`${selectedProject.name} completion events`} labels={projectProgressLabels} series={[{ label: 'Tasks completed', color: '#10b981', values: projectProgress.map((point) => point.completed) }]} />
            ) : (
              <p className="text-xs text-slate-400">No recorded project task completion events in this range.</p>
            )}
          </>
        )}
      </section>

      <p className="text-[11px] text-slate-400 px-1">
        Created/completed activity uses stored task history events with task timestamp fallbacks for legacy records. Current status, overdue counts, category, and project totals reflect present task records. Deleted tasks remain in activity counts when history is retained; event history is capped by the app&apos;s existing storage policy.
      </p>
    </div>
  );
};
