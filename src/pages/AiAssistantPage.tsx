import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bot,
  CalendarClock,
  CheckCircle2,
  Clock,
  FilePlus2,
  RefreshCw,
  Send,
  Sparkles,
  User,
  Zap,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import { useAuth } from '../auth/AuthContext';
import type { Task } from '../types/domain';
import {
  formatDuration,
  formatRelativeDate,
  getTodayDateString,
  isTaskOverdue,
} from '../utils/date';
import { PRIORITY_WEIGHT } from '../utils/metrics';
import { PriorityBadge } from '../components/common/Badges';
import {
  processAssistantRequest,
  type SchedulePreview,
  type TaskSuggestion,
} from '../services/aiWorkflowService';

interface ScheduleBlock {
  timeSlot: string;
  task: Task;
  rationale: string;
  date: string;
  isExisting: boolean;
}

interface AssistantMessage {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  timestamp: string;
  scheduleCards?: ScheduleBlock[];
  schedule?: SchedulePreview;
  suggestions?: TaskSuggestion[];
  priorityTasks?: Task[];
  workload?: {
    activeCount: number;
    estimatedMinutes: number;
    capacityMinutes: number;
    overdueCount: number;
  };
  actionLabel?: string;
}

const SUGGESTED_PROMPTS = [
  'I have a physics assignment tomorrow and a maths test in three days',
  'Generate a daily plan',
  'Create a weekly study schedule',
  'Reschedule my pending tasks',
  'Analyze my workload',
  'What should I prioritize?',
];

export const AiAssistantPage: React.FC = () => {
  const {
    tasks,
    categories,
    dailyPlans,
    radarEntries,
    settings,
    createTask,
    updateTask,
    openTaskDetail,
    openRescheduleModal,
    setActivePage,
    setSelectedPlannerDate,
  } = useApp();
  const { session } = useAuth();

  const todayStr = getTodayDateString();
  const assistantName = session?.user.email?.split('@')[0] || 'Yanik';
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [appliedMsgIds, setAppliedMsgIds] = useState<Set<string>>(() => new Set());
  const [createdSuggestionIds, setCreatedSuggestionIds] = useState<Set<string>>(() => new Set());
  const [actionError, setActionError] = useState('');
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const activeTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.status !== 'Completed')
        .sort((a, b) => {
          const aOver = isTaskOverdue(a) ? 1 : 0;
          const bOver = isTaskOverdue(b) ? 1 : 0;
          if (aOver !== bOver) return bOver - aOver;
          if (PRIORITY_WEIGHT[b.priority] !== PRIORITY_WEIGHT[a.priority]) {
            return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
          }
          return (a.deadlineDate ?? '9999-99-99').localeCompare(b.deadlineDate ?? '9999-99-99');
        }),
    [tasks]
  );

  const overdueCount = useMemo(
    () => radarEntries.filter((e) => e.classification === 'Overdue').length,
    [radarEntries]
  );

  const [messages, setMessages] = useState<AssistantMessage[]>(() => [
    {
      id: 'welcome-ai',
      role: 'assistant',
      timestamp: 'Now',
      content: `Hello ${assistantName}. I have analyzed your workspace: you currently have ${activeTasks.length} active task${activeTasks.length === 1 ? '' : 's'} (${overdueCount} overdue) and a daily focus capacity of ${formatDuration(settings.workload.dailyCapacityMinutes)}. Choose a prompt below or ask me how to organize your schedule.`,
    },
  ]);

  const generateResponse = async (promptText: string): Promise<AssistantMessage> => {
    const nowTime = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
    const result = await processAssistantRequest(
      promptText,
      tasks,
      dailyPlans,
      settings.workload,
      todayStr
    );
    const base = {
      id: `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      role: 'assistant' as const,
      timestamp: nowTime,
      content: result.responseText,
    };

    if (result.action === 'create_tasks') {
      return { ...base, suggestions: result.suggestions };
    }
    if (result.action === 'priorities') {
      return {
        ...base,
        priorityTasks: result.taskIds
          .map((taskId) => tasks.find((task) => task.id === taskId))
          .filter((task): task is Task => Boolean(task)),
      };
    }
    if (result.action === 'workload') {
      return { ...base, workload: result };
    }
    if (result.action === 'schedule') {
      const scheduleCards = result.schedule.blocks.flatMap((block) => {
        const task = tasks.find((candidate) => candidate.id === block.taskId);
        if (!task) return [];
        return [{
          timeSlot: `${formatRelativeDate(block.date)} · ${block.startTime}–${block.endTime}`,
          task,
          rationale: block.rationale,
          date: block.date,
          isExisting: block.isExisting,
        }];
      });
      return {
        ...base,
        schedule: result.schedule,
        scheduleCards,
        actionLabel: 'Review and Apply Schedule',
      };
    }

    return {
      ...base,
    };
  };

  const handleSend = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || thinking) return;

    const nowTime = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });

    const userMsg: AssistantMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: nowTime,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setThinking(true);

    setTimeout(() => {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 50);

    try {
      await new Promise((resolve) => setTimeout(resolve, 350));
      const reply = await generateResponse(trimmed);
      setMessages((prev) => [...prev, reply]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          id: `ai-error-${Date.now()}`,
          role: 'assistant',
          timestamp: new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }),
          content: error instanceof Error
            ? `I couldn't complete that workflow action: ${error.message}`
            : 'I could not complete that workflow action. Please try again.',
        },
      ]);
    } finally {
      setThinking(false);
    }

    setTimeout(() => {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  const handleApplySchedule = async (msg: AssistantMessage) => {
    if (!msg.scheduleCards) return;
    setActionError('');
    try {
      for (const block of msg.scheduleCards) {
        const currentTask = tasks.find((task) => task.id === block.task.id);
        if (!currentTask) throw new Error(`${block.task.title} no longer exists.`);
        if (currentTask.status === 'Completed') {
          throw new Error(`${block.task.title} was completed after this schedule was generated.`);
        }
      }
      for (const block of msg.scheduleCards) {
        const currentTask = tasks.find((task) => task.id === block.task.id);
        if (!currentTask || block.isExisting || currentTask.plannedDate === block.date) continue;
        await updateTask(block.task.id, { plannedDate: block.date });
      }
      setAppliedMsgIds((prev) => new Set(prev).add(msg.id));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to apply this schedule.');
    }
  };

  const handleCreateSuggestedTasks = async (msg: AssistantMessage) => {
    if (!msg.suggestions?.length) return;
    setActionError('');
    try {
      for (const suggestion of msg.suggestions.filter((entry) => !createdSuggestionIds.has(entry.id))) {
        const category = categories.find(
          (candidate) => candidate.name.toLowerCase() === suggestion.categoryName?.toLowerCase()
        );
        await createTask({
          title: suggestion.title,
          description: suggestion.description,
          categoryId: category?.id ?? null,
          projectId: null,
          priority: suggestion.priority,
          status: 'Not Started',
          startDate: null,
          deadlineDate: suggestion.deadlineDate,
          deadlineTime: null,
          estimatedDurationMinutes: suggestion.estimatedDurationMinutes,
          actualDurationMinutes: null,
          reminders: [],
          notes: '',
          tags: [],
          isTodaysFocus: false,
        });
        setCreatedSuggestionIds((previous) => new Set(previous).add(suggestion.id));
      }
      setAppliedMsgIds((prev) => new Set(prev).add(msg.id));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to create the suggested tasks.');
    }
  };

  return (
    <div className="max-w-4xl mx-auto flex flex-col h-[calc(100vh-8.5rem)] min-h-[540px] rounded-2xl bg-white dark:bg-[#1A2823] border border-slate-200 dark:border-violet-500/20 overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.35)]">
      {/* Neural Agent Header */}
      <div className="nt-neural-surface px-6 py-4 border-b border-violet-500/20 flex flex-wrap items-center justify-between gap-3">
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-cyan-400 p-[1.5px] shadow-[0_0_20px_rgba(109,40,217,0.3)]">
            <div className="w-full h-full rounded-[10px] bg-[#121C19] flex items-center justify-center">
              <Bot className="w-5 h-5 text-cyan-300" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#F1F5F2]">NeuroTask AI Agent</h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                {import.meta.env.VITE_AI_BACKEND_URL ? 'Secure Backend' : 'Mock AI'}
              </span>
            </div>
            <p className="text-xs text-[#A7B0AC]">
              Analyzing {activeTasks.length} active tasks · {overdueCount} overdue ·{' '}
              {formatDuration(settings.workload.dailyCapacityMinutes)} daily capacity
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setSelectedPlannerDate(todayStr);
            setActivePage('planner');
          }}
          className="relative z-10 px-3 py-1.5 rounded-xl border border-violet-500/30 bg-[#121C19]/70 text-xs font-medium text-[#F1F5F2] hover:border-cyan-400/50 cursor-pointer"
        >
          Open AI Planner →
        </button>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5 bg-slate-50/40 dark:bg-[#0B1210]/60">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const isApplied = appliedMsgIds.has(msg.id);

          return (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22 }}
              className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
            >
              {!isUser && (
                <div className="w-8 h-8 rounded-xl bg-violet-500/20 border border-violet-400/30 text-cyan-300 flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-[88%] sm:max-w-[80%] space-y-3 ${
                  isUser ? 'items-end flex flex-col' : ''
                }`}
              >
                <div
                  className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    isUser
                      ? 'nt-btn-glow rounded-tr-sm'
                      : 'bg-white dark:bg-[#1A2823] border border-slate-200 dark:border-violet-500/20 text-slate-800 dark:text-[#F1F5F2] rounded-tl-sm shadow-sm'
                  }`}
                >
                  <p>{msg.content}</p>
                  <div
                    className={`mt-1.5 text-[10px] ${
                      isUser ? 'text-violet-100/80 text-right' : 'text-[#A7B0AC]'
                    }`}
                  >
                    {msg.timestamp}
                  </div>
                </div>

                {msg.suggestions && msg.suggestions.length > 0 && (
                  <div className="w-full rounded-2xl border border-violet-500/25 bg-white p-4 dark:bg-[#121C19]">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-cyan-500 dark:text-cyan-300">
                        <FilePlus2 className="h-3.5 w-3.5" />
                        Review task suggestions
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCreateSuggestedTasks(msg)}
                        disabled={isApplied}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          isApplied
                            ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'nt-btn-glow'
                        } disabled:opacity-70`}
                      >
                        {isApplied ? <CheckCircle2 className="h-3 w-3" /> : <FilePlus2 className="h-3 w-3" />}
                        {isApplied ? 'Tasks created' : `Confirm ${msg.suggestions.length} task${msg.suggestions.length === 1 ? '' : 's'}`}
                      </button>
                    </div>
                    <div className="space-y-2">
                      {msg.suggestions.map((suggestion) => (
                        <div key={suggestion.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-violet-500/15 dark:bg-[#1A2823]">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F2]">{suggestion.title}</div>
                              <p className="mt-1 text-xs text-slate-500 dark:text-[#A7B0AC]">{suggestion.description}</p>
                            </div>
                            <PriorityBadge priority={suggestion.priority} />
                          </div>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-[#A7B0AC]">
                            <span>Category: {suggestion.categoryName ?? 'Uncategorized'}</span>
                            <span>Due: {suggestion.deadlineDate ? formatRelativeDate(suggestion.deadlineDate) : 'Not specified'}</span>
                            <span>Estimate: {formatDuration(suggestion.estimatedDurationMinutes)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {msg.priorityTasks && msg.priorityTasks.length > 0 && (
                  <div className="w-full rounded-2xl border border-violet-500/25 bg-white p-4 dark:bg-[#121C19]">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-cyan-500 dark:text-cyan-300">
                      Priority suggestions
                    </div>
                    <div className="space-y-2">
                      {msg.priorityTasks.map((task, index) => (
                        <button key={task.id} type="button" onClick={() => openTaskDetail(task.id)} className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-left dark:border-violet-500/15 dark:bg-[#1A2823]">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="text-[11px] font-bold text-violet-500">{index + 1}</span>
                            <span className="truncate text-xs font-semibold text-slate-800 dark:text-[#F1F5F2]">{task.title}</span>
                          </span>
                          <PriorityBadge priority={task.priority} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {msg.workload && (
                  <div className="w-full rounded-2xl border border-violet-500/25 bg-white p-4 dark:bg-[#121C19]">
                    <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-cyan-500 dark:text-cyan-300">
                      Workload analysis
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#1A2823]"><div className="text-[10px] text-slate-500 dark:text-[#A7B0AC]">Open tasks</div><div className="mt-1 text-sm font-bold text-slate-900 dark:text-[#F1F5F2]">{msg.workload.activeCount}</div></div>
                      <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#1A2823]"><div className="text-[10px] text-slate-500 dark:text-[#A7B0AC]">Estimated</div><div className="mt-1 text-sm font-bold text-slate-900 dark:text-[#F1F5F2]">{formatDuration(msg.workload.estimatedMinutes)}</div></div>
                      <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#1A2823]"><div className="text-[10px] text-slate-500 dark:text-[#A7B0AC]">Daily capacity</div><div className="mt-1 text-sm font-bold text-slate-900 dark:text-[#F1F5F2]">{formatDuration(msg.workload.capacityMinutes)}</div></div>
                      <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-[#1A2823]"><div className="text-[10px] text-slate-500 dark:text-[#A7B0AC]">Overdue</div><div className="mt-1 text-sm font-bold text-rose-500 dark:text-rose-300">{msg.workload.overdueCount}</div></div>
                    </div>
                  </div>
                )}

                {/* AI-Generated Schedule Cards */}
                {msg.schedule && (
                  <div className="w-full rounded-2xl bg-white dark:bg-[#121C19] border border-violet-500/25 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-cyan-400 uppercase tracking-wider">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="w-3.5 h-3.5" />
                        {msg.schedule.days === 1 ? 'Daily schedule preview' : 'Weekly schedule preview'}
                      </span>
                      {msg.actionLabel && msg.scheduleCards && msg.scheduleCards.length > 0 && (
                        <button
                          type="button"
                          onClick={() => void handleApplySchedule(msg)}
                          disabled={isApplied}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                            isApplied
                              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              : 'nt-btn-glow'
                          }`}
                        >
                          {isApplied ? (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              Applied to Today
                            </>
                          ) : (
                            <>
                              <Zap className="w-3 h-3" />
                              {msg.actionLabel}
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {(msg.scheduleCards ?? []).map((block) => (
                        <div
                          key={`${msg.id}-${block.task.id}`}
                          className="rounded-xl border border-slate-200 dark:border-violet-500/15 bg-slate-50/70 dark:bg-[#1A2823] p-3 flex flex-wrap items-center justify-between gap-3 hover:border-violet-400/40 transition-colors"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-mono font-semibold text-cyan-500 dark:text-cyan-300">
                                {block.timeSlot}
                              </span>
                              <PriorityBadge priority={block.task.priority} />
                            </div>
                            <button
                              type="button"
                              onClick={() => openTaskDetail(block.task.id)}
                              className="text-left text-xs font-semibold text-slate-900 dark:text-[#F1F5F2] hover:text-cyan-400 cursor-pointer block truncate"
                            >
                              {block.task.title}
                            </button>
                            <div className="text-[11px] text-[#A7B0AC]">{block.rationale}</div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#A7B0AC]">
                              <Clock className="w-3 h-3" />
                              {formatDuration(block.task.estimatedDurationMinutes ?? 45)}
                            </span>
                            <button
                              type="button"
                              onClick={() => openRescheduleModal(block.task)}
                              title="Reschedule task"
                              className="p-1.5 rounded-lg border border-violet-500/20 text-[#A7B0AC] hover:text-cyan-300 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    {msg.schedule.unscheduled.length > 0 && (
                      <div className="space-y-1.5 border-t border-amber-500/20 pt-2">
                        {msg.schedule.unscheduled.map((entry) => (
                          <p key={entry.taskId} className="text-[11px] text-amber-600 dark:text-amber-300">
                            {tasks.find((task) => task.id === entry.taskId)?.title ?? 'Task'}: {entry.reason}
                          </p>
                        ))}
                      </div>
                    )}
                    {msg.schedule.warnings.map((warning) => (
                      <p key={warning} className="text-[11px] text-amber-600 dark:text-amber-300">{warning}</p>
                    ))}
                    {msg.scheduleCards?.length === 0 && msg.schedule.unscheduled.length === 0 && (
                      <p className="text-xs text-slate-500 dark:text-[#A7B0AC]">No tasks fit this schedule window.</p>
                    )}
                    <p className="border-t border-violet-500/15 pt-2 text-[11px] text-[#A7B0AC]">
                      {msg.schedule.explanation}
                    </p>
                  </div>
                )}

              </div>

              {isUser && (
                <div className="w-8 h-8 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </motion.div>
          );
        })}

        {actionError && <p role="alert" className="mx-auto max-w-[80%] rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">{actionError}</p>}

        {thinking && (
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-violet-500/20 border border-violet-400/30 text-cyan-300 flex items-center justify-center">
              <Sparkles className="w-4 h-4 animate-spin" />
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-[#1A2823] border border-violet-500/20 text-xs text-[#A7B0AC] flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-violet-400 animate-bounce" />
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce [animation-delay:120ms]" />
              <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-bounce [animation-delay:240ms]" />
              <span className="ml-1">NeuroTask AI is optimizing your workflow...</span>
            </div>
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Suggested Prompts + Input Bar */}
      <div className="p-4 border-t border-slate-200 dark:border-violet-500/20 bg-white dark:bg-[#121C19] space-y-3">
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void handleSend(prompt)}
              className="px-3 py-1.5 rounded-full text-xs font-medium border border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-[#D1D5DB] hover:border-cyan-400/50 hover:bg-violet-500/20 dark:hover:text-white transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend(input);
          }}
          className="flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask NeuroTask AI to plan your day, reprioritize, or rebalance deadlines..."
            aria-label="Message NeuroTask AI"
            className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-violet-500/25 bg-slate-50 dark:bg-[#1A2823] text-slate-900 dark:text-[#F1F5F2] placeholder:text-[#A7B0AC] focus:outline-none focus:ring-2 focus:ring-violet-500/40"
          />
          <button
            type="submit"
            disabled={!input.trim() || thinking}
            aria-label="Send message"
            className="nt-btn-glow px-4 py-2.5 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
};
