import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Circle,
  Flame,
  Radar,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { DeadlineClassification, DeadlineRadarEntry } from '../types/domain';
import { formatCountdown, formatDuration, formatRelativeDate, formatTimeDisplay } from '../utils/date';
import { DEFAULT_RADAR_RULES } from '../utils/deadlineRadar';
import { CategoryBadge, PriorityBadge, StatusBadge, UrgencyBadge } from '../components/common/Badges';
import { DailySummaryModal } from '../components/notifications/DailySummaryModal';

const CLASSIFICATIONS: (DeadlineClassification | 'All')[] = [
  'All',
  'Overdue',
  'Critical',
  'At Risk',
  'On Track',
  'Completed',
];

export const DeadlineRadarPage: React.FC = () => {
  const {
    radarEntries,
    deadlineOverview,
    dailySummary,
    categories,
    settings,
    updateSettings,
    openTaskDetail,
    toggleTaskCompletion,
  } = useApp();

  const [selectedClass, setSelectedClass] = useState<DeadlineClassification | 'All'>('All');
  const [selectedOverviewTab, setSelectedOverviewTab] = useState<
    'today' | 'tomorrow' | '3days' | '7days' | 'overdue' | 'critical' | 'approaching'
  >('today');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const counts = useMemo(() => {
    const map: Record<DeadlineClassification, number> = {
      Overdue: 0,
      Critical: 0,
      'At Risk': 0,
      'On Track': 0,
      Completed: 0,
    };
    for (const entry of radarEntries) {
      map[entry.classification] += 1;
    }
    return map;
  }, [radarEntries]);

  const filteredEntries = useMemo(() => {
    if (selectedClass === 'All') return radarEntries;
    return radarEntries.filter((e) => e.classification === selectedClass);
  }, [radarEntries, selectedClass]);

  const overviewBuckets: {
    id: typeof selectedOverviewTab;
    label: string;
    entries: DeadlineRadarEntry[];
  }[] = [
    { id: 'today', label: 'Due Today', entries: deadlineOverview.dueToday },
    { id: 'tomorrow', label: 'Due Tomorrow', entries: deadlineOverview.dueTomorrow },
    { id: '3days', label: 'Within 3 Days', entries: deadlineOverview.dueWithin3Days },
    { id: '7days', label: 'Within 7 Days', entries: deadlineOverview.dueWithin7Days },
    { id: 'overdue', label: 'Overdue', entries: deadlineOverview.overdue },
    { id: 'critical', label: 'Critical', entries: deadlineOverview.critical },
    { id: 'approaching', label: 'Approaching', entries: deadlineOverview.approaching },
  ];

  const activeOverviewBucket =
    overviewBuckets.find((b) => b.id === selectedOverviewTab) ?? overviewBuckets[0];

  const rules = settings.radarRules;

  return (
    <div className="space-y-6">
      {/* Top Hero & Summary Trigger */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400 shrink-0">
            <Radar className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Deadline Radar &amp; Urgency Classification
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Transparent rule-based risk classification using remaining time, priority, status,
              estimated duration, and Today&apos;s Focus.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSummaryModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100/70 cursor-pointer"
          >
            <Sun className="w-3.5 h-3.5" />
            <span>
              Daily Summary ({dailySummary.todaysTasks.length} today •{' '}
              {formatDuration(dailySummary.todaysEstimatedMinutes)})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setRulesOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{rulesOpen ? 'Hide Rules' : 'Configure Rules'}</span>
          </button>
        </div>
      </section>

      {/* Configurable Rules Drawer/Panel */}
      {rulesOpen && (
        <section className="rounded-xl bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Configurable Classification Rules
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Adjust thresholds to control when tasks escalate to Critical or At Risk.
              </p>
            </div>
            <button
              type="button"
              onClick={() => updateSettings({ radarRules: { ...DEFAULT_RADAR_RULES } })}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Critical Window (hours)
              </label>
              <input
                type="number"
                min={1}
                max={168}
                value={rules.criticalHoursThreshold}
                onChange={(e) =>
                  updateSettings({
                    radarRules: {
                      ...rules,
                      criticalHoursThreshold: Math.max(1, Number(e.target.value) || 24),
                    },
                  })
                }
                className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                At-Risk Window (hours)
              </label>
              <input
                type="number"
                min={1}
                max={336}
                value={rules.atRiskHoursThreshold}
                onChange={(e) =>
                  updateSettings({
                    radarRules: {
                      ...rules,
                      atRiskHoursThreshold: Math.max(1, Number(e.target.value) || 72),
                    },
                  })
                }
                className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Critical Priority Window (hours)
              </label>
              <input
                type="number"
                min={1}
                max={336}
                value={rules.criticalPriorityWindowHours}
                onChange={(e) =>
                  updateSettings({
                    radarRules: {
                      ...rules,
                      criticalPriorityWindowHours: Math.max(1, Number(e.target.value) || 72),
                    },
                  })
                }
                className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                High Priority At-Risk (hours)
              </label>
              <input
                type="number"
                min={1}
                max={336}
                value={rules.highPriorityAtRiskHours}
                onChange={(e) =>
                  updateSettings({
                    radarRules: {
                      ...rules,
                      highPriorityAtRiskHours: Math.max(1, Number(e.target.value) || 120),
                    },
                  })
                }
                className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={rules.factorEstimatedDuration}
                onChange={(e) =>
                  updateSettings({
                    radarRules: { ...rules, factorEstimatedDuration: e.target.checked },
                  })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Escalate when estimated duration approaches/exceeds remaining time</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={rules.elevateTodaysFocusRisk}
                onChange={(e) =>
                  updateSettings({
                    radarRules: { ...rules, elevateTodaysFocusRisk: e.target.checked },
                  })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Flag unstarted Today&apos;s Focus tasks within 48h as At Risk</span>
            </label>
          </div>
        </section>
      )}

      {/* Classification Summary Cards */}
      <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {(
          [
            {
              key: 'Overdue' as const,
              icon: AlertCircle,
              tone: 'text-rose-600 bg-rose-50 dark:text-rose-400 dark:bg-rose-950/60',
            },
            {
              key: 'Critical' as const,
              icon: Flame,
              tone: 'text-orange-600 bg-orange-50 dark:text-orange-400 dark:bg-orange-950/60',
            },
            {
              key: 'At Risk' as const,
              icon: ShieldAlert,
              tone: 'text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/60',
            },
            {
              key: 'On Track' as const,
              icon: CalendarClock,
              tone: 'text-sky-600 bg-sky-50 dark:text-sky-400 dark:bg-sky-950/60',
            },
            {
              key: 'Completed' as const,
              icon: CheckCircle2,
              tone: 'text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/60',
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = selectedClass === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setSelectedClass(active ? 'All' : item.key)}
              className={`text-left rounded-xl p-4 border transition-colors cursor-pointer ${
                active
                  ? 'bg-indigo-50/60 border-indigo-400 dark:bg-indigo-950/40 dark:border-indigo-600'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {item.key}
                </span>
                <span className={`p-1.5 rounded-lg ${item.tone}`}>
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
                {counts[item.key]}
              </div>
            </button>
          );
        })}
      </section>

      {/* Deadline Overview Buckets */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Deadline Overview
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Time-horizon buckets for active tasks. Click any task to inspect or update.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {overviewBuckets.map((bucket) => (
              <button
                key={bucket.id}
                type="button"
                onClick={() => setSelectedOverviewTab(bucket.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                  selectedOverviewTab === bucket.id
                    ? 'bg-indigo-600 border-indigo-600 text-white'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {bucket.label} ({bucket.entries.length})
              </button>
            ))}
          </div>
        </div>

        <div className="p-4">
          {activeOverviewBucket.entries.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No tasks in &ldquo;{activeOverviewBucket.label}&rdquo;.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeOverviewBucket.entries.map((entry) => {
                const { task } = entry;
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => openTaskDetail(task.id)}
                    className="text-left p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 flex items-start justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {task.title}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {entry.reasons[0]}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <UrgencyBadge classification={entry.classification} />
                        <PriorityBadge priority={task.priority} />
                        {task.reminders.some((r) => r.enabled) && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400">
                            <Bell className="w-3 h-3" />
                            {task.reminders.filter((r) => r.enabled).length}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        {formatCountdown(entry.remainingMinutes)}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {formatRelativeDate(task.deadlineDate)}
                        {task.deadlineTime && ` • ${formatTimeDisplay(task.deadlineTime)}`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Full Classified List with Rule Explanations */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Classified Task Radar ({filteredEntries.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Every task displays the exact deterministic rule(s) behind its classification.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CLASSIFICATIONS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedClass(c)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border cursor-pointer ${
                  selectedClass === c
                    ? 'bg-indigo-50 border-indigo-300 text-indigo-700 dark:bg-indigo-950/60 dark:border-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-500">
            No tasks in this classification.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredEntries.map((entry) => {
              const { task } = entry;
              const category = task.categoryId ? categoryMap.get(task.categoryId) : undefined;
              const isCompleted = task.status === 'Completed';
              const activeRemindersCount = task.reminders.filter((r) => r.enabled).length;

              return (
                <div
                  key={task.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleTaskCompletion(task.id)}
                      aria-label={isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`}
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

                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openTaskDetail(task.id)}
                          className={`text-left text-sm font-semibold hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer ${
                            isCompleted
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </button>
                        {task.isTodaysFocus && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                            <Sparkles className="w-3 h-3" />
                            Focus
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <UrgencyBadge classification={entry.classification} />
                        <PriorityBadge priority={task.priority} />
                        <StatusBadge status={task.status} />
                        <CategoryBadge category={category} />
                        {activeRemindersCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                            <Bell className="w-3 h-3" />
                            {activeRemindersCount} reminder{activeRemindersCount === 1 ? '' : 's'}
                          </span>
                        )}
                      </div>

                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-medium text-slate-600 dark:text-slate-300">
                          Rule rationale:
                        </span>{' '}
                        {entry.reasons.join(' • ')}
                      </div>
                    </div>
                  </div>

                  <div className="text-left sm:text-right shrink-0 pl-8 sm:pl-0">
                    <div
                      className={`text-xs font-semibold ${
                        entry.classification === 'Overdue'
                          ? 'text-rose-600 dark:text-rose-400'
                          : entry.classification === 'Critical'
                            ? 'text-orange-600 dark:text-orange-400'
                            : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {formatCountdown(entry.remainingMinutes)}
                    </div>
                    {task.deadlineDate && (
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {formatRelativeDate(task.deadlineDate)}
                        {task.deadlineTime && ` • ${formatTimeDisplay(task.deadlineTime)}`}
                      </div>
                    )}
                    {task.estimatedDurationMinutes && (
                      <div className="text-[11px] text-slate-400">
                        Est. {formatDuration(task.estimatedDurationMinutes)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <DailySummaryModal open={summaryModalOpen} onClose={() => setSummaryModalOpen(false)} />
    </div>
  );
};
