import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FolderKanban,
  Sparkles,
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
import { buildProgressAnalystReport } from '../utils/progressAnalyst';
import { analyzeProgressWithAi, isAiBackendConfigured, type AiProgressInsights } from '../services/aiWorkflowService';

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
  const chartRows = useMemo(
    () =>
      labels.map((label, idx) => {
        const row: Record<string, string | number> = { label };
        for (const item of series) {
          row[item.label] = item.values[idx] ?? 0;
        }
        return row;
      }),
    [labels, series]
  );

  return (
    <section className="rounded-xl bg-white dark:bg-[#1A2823] border border-slate-200 dark:border-violet-500/15 p-4 space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F2]">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 dark:text-[#A7B0AC] mt-0.5">{subtitle}</p>}
      </div>
      {!hasData ? (
        <div className="h-44 flex items-center justify-center text-xs text-slate-400">{emptyMessage}</div>
      ) : (
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartRows} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(167, 139, 250, 0.12)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: '#9CA3AF', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                interval="preserveStartEnd"
              />
              <YAxis
                domain={percentage ? [0, 100] : [0, 'auto']}
                tickFormatter={(val) => (percentage ? `${val}%` : String(val))}
                tick={{ fill: '#9CA3AF', fontSize: 10 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#10091F',
                  borderColor: 'rgba(167, 139, 250, 0.28)',
                  borderRadius: '10px',
                  color: '#FFFFFF',
                  fontSize: '12px',
                }}
              />
              {series.map((item) => (
                <Line
                  key={item.label}
                  type="monotone"
                  dataKey={item.label}
                  stroke={item.color}
                  strokeWidth={2.2}
                  dot={labels.length <= 25 ? { r: 2.5, fill: item.color } : false}
                  activeDot={{ r: 4 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {series.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-[#A7B0AC]">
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
  const { tasks, projects, categories, historyEvents, focusSessions, dailyPlans, settings, setSelectedProjectId, setActivePage } = useApp();
  const [rangePreset, setRangePreset] = useState<AnalyticsRangePreset>('30d');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState(getTodayDateString());
  const [projectFilter, setProjectFilter] = useState('all');
  const [projectAnalysisId, setProjectAnalysisId] = useState('');
  const [reportKind, setReportKind] = useState<'week' | 'month'>('week');
  const [analystPeriod, setAnalystPeriod] = useState<'day' | 'week'>('day');
  const [aiInsights, setAiInsights] = useState<AiProgressInsights | null>(null);
  const [aiInsightsError, setAiInsightsError] = useState('');
  const [aiInsightsLoading, setAiInsightsLoading] = useState(false);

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
  const progressReport = useMemo(
    () => buildProgressAnalystReport(
      analystPeriod,
      analyticsTasks,
      analyticsHistory,
      focusSessions,
      dailyPlans,
      settings.workload,
      getTodayDateString(),
      settings.planner.weekStartDay
    ),
    [analystPeriod, analyticsTasks, analyticsHistory, focusSessions, dailyPlans, settings.workload, settings.planner.weekStartDay]
  );

  useEffect(() => {
    if (!isAiBackendConfigured()) {
      setAiInsights(null);
      setAiInsightsError('');
      setAiInsightsLoading(false);
      return;
    }
    let active = true;
    setAiInsightsLoading(true);
    setAiInsightsError('');
    void analyzeProgressWithAi(analystPeriod, getTodayDateString())
      .then((insights) => {
        if (active) setAiInsights(insights);
      })
      .catch((error: unknown) => {
        if (active) {
          setAiInsights(null);
          setAiInsightsError(error instanceof Error ? error.message : 'Gemini could not analyze this report.');
        }
      })
      .finally(() => {
        if (active) setAiInsightsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [analystPeriod, tasks, historyEvents, focusSessions, dailyPlans]);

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
      <section className="space-y-4 rounded-2xl border border-emerald-500/20 bg-white p-5 dark:bg-[#1A2823]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-600 dark:text-emerald-300"><Sparkles className="h-5 w-5" /></div>
            <div>
              <h2 className="text-sm font-bold">AI Progress Analyst</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Reports use your task events, current deadlines, planned workload, and recorded focus sessions—no synthetic scores.</p>
              {aiInsights?.summary && <p className="mt-2 text-sm text-slate-700 dark:text-slate-200">{aiInsights.summary}</p>}
              {aiInsightsLoading && <p className="mt-2 text-xs text-slate-500">Gemini is reviewing your saved progress…</p>}
              {aiInsightsError && <p role="alert" className="mt-2 text-xs text-rose-400">Gemini insights unavailable: {aiInsightsError} Showing data-based recommendations instead.</p>}
            </div>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
            {(['day', 'week'] as const).map((period) => (
              <button key={period} type="button" onClick={() => setAnalystPeriod(period)} className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize ${analystPeriod === period ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                {period} report
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Completed', progressReport.completed],
            ['Remaining', progressReport.remaining],
            ['Completion', `${progressReport.completionPercentage}%`],
            ['Focus time', `${progressReport.focusSessions} sessions · ${progressReport.focusMinutes} min`],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
              <div className="text-[11px] text-slate-500">{label}</div>
              <div className="mt-1 text-sm font-semibold">{value}</div>
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Completion trend</h3>
            <p className="text-sm">{progressReport.completed} completed vs {progressReport.previousCompleted} in the prior period
              <span className={`ml-2 text-xs ${progressReport.completionChange > 0 ? 'text-emerald-600' : progressReport.completionChange < 0 ? 'text-amber-600' : 'text-slate-500'}`}>
                {progressReport.completionChange > 0 ? '+' : ''}{progressReport.completionChange}
              </span>
            </p>
            <h3 className="pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Upcoming deadlines</h3>
            {progressReport.upcomingDeadlines.length === 0 ? <p className="text-xs text-slate-500">No open deadlines in the next 7 days.</p> : progressReport.upcomingDeadlines.slice(0, 4).map((task) => (
              <p key={task.id} className="flex justify-between gap-2 text-xs"><span className="truncate">{task.title}</span><span className="shrink-0 text-slate-500">{task.deadlineDate}</span></p>
            ))}
          </div>
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Workload distribution</h3>
            {progressReport.workloadDistribution.map((day) => (
              <div key={day.date} className="space-y-1">
                <div className="flex justify-between gap-2 text-[11px]"><span>{day.date}</span><span className="text-slate-500">{formatDuration(day.estimatedMinutes)} / {formatDuration(day.capacityMinutes)} · {day.classification}</span></div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"><div className={`h-full rounded-full ${day.classification === 'Overloaded' ? 'bg-rose-500' : day.classification === 'Heavy' ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(100, Math.round(day.estimatedMinutes / Math.max(1, day.capacityMinutes) * 100))}%` }} /></div>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Recommendations</h3>
            <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
              {(aiInsights?.recommendations.length ? aiInsights.recommendations : progressReport.recommendations).map((recommendation, index) => (
                <li key={`${recommendation}-${index}`} className="rounded-lg bg-emerald-500/5 p-2.5">• {recommendation}</li>
              ))}
            </ul>
            {aiInsights?.risks.length ? (
              <div className="space-y-1">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-rose-400">Risks to review</h4>
                {aiInsights.risks.map((risk, index) => <p key={`${risk}-${index}`} className="rounded-lg bg-rose-500/5 p-2.5 text-xs text-slate-600 dark:text-slate-300">{risk}</p>)}
              </div>
            ) : null}
          </div>
        </div>
      </section>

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
