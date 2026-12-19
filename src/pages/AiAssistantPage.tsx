import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bot,
  CalendarClock,
  CheckCircle2,
  Clock,
  RefreshCw,
  Send,
  Sparkles,
  User,
  Zap,
} from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { Task } from '../types/domain';
import {
  addDaysToDateString,
  formatDuration,
  formatRelativeDate,
  getTodayDateString,
  isTaskOverdue,
} from '../utils/date';
import { PRIORITY_WEIGHT } from '../utils/metrics';
import { PriorityBadge } from '../components/common/Badges';

interface ScheduleBlock {
  timeSlot: string;
  task: Task;
  rationale: string;
}

interface AssistantMessage {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  timestamp: string;
  scheduleCards?: ScheduleBlock[];
  studyDays?: { dayLabel: string; dateStr: string; items: Task[] }[];
  actionLabel?: string;
}

const SUGGESTED_PROMPTS = [
  'Plan my day',
  'Reschedule my pending tasks',
  'What should I prioritize?',
  'Create a study plan for this week',
];

function buildTimeSlots(tasks: Task[], startHour = 9): ScheduleBlock[] {
  let cursorMinutes = startHour * 60;
  return tasks.map((task) => {
    const dur = task.estimatedDurationMinutes ?? 45;
    const fmt = (mins: number) => {
      const h = Math.floor(mins / 60) % 24;
      const m = mins % 60;
      const period = h >= 12 ? 'PM' : 'AM';
      const displayH = h % 12 === 0 ? 12 : h % 12;
      return `${displayH}:${String(m).padStart(2, '0')} ${period}`;
    };
    const startLabel = fmt(cursorMinutes);
    const endLabel = fmt(cursorMinutes + dur);
    cursorMinutes += dur + 15; // 15m cognitive buffer

    const rationale = isTaskOverdue(task)
      ? 'Overdue — scheduled first for immediate recovery'
      : task.priority === 'Critical'
        ? 'Critical priority — peak morning focus block'
        : task.isTodaysFocus
          ? "Today's Focus — locked into execution window"
          : 'Balanced against daily workload capacity';

    return {
      timeSlot: `${startLabel} – ${endLabel}`,
      task,
      rationale,
    };
  });
}

export const AiAssistantPage: React.FC = () => {
  const {
    tasks,
    radarEntries,
    settings,
    addTaskToDailyPlan,
    openTaskDetail,
    openRescheduleModal,
    setActivePage,
    setSelectedPlannerDate,
  } = useApp();

  const todayStr = getTodayDateString();
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [appliedMsgIds, setAppliedMsgIds] = useState<Set<string>>(() => new Set());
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
      content: `Hello Alex. I have analyzed your workspace: you currently have ${activeTasks.length} active task${activeTasks.length === 1 ? '' : 's'} (${overdueCount} overdue) and a daily focus capacity of ${formatDuration(settings.workload.dailyCapacityMinutes)}. Choose a prompt below or ask me how to organize your schedule.`,
      scheduleCards: buildTimeSlots(activeTasks.slice(0, 3)),
      actionLabel: 'Apply Suggested Schedule to Today',
    },
  ]);

  const generateResponse = (promptText: string): AssistantMessage => {
    const q = promptText.toLowerCase();
    const nowTime = new Date().toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });

    if (q.includes('reschedule') || q.includes('pending')) {
      const pending = activeTasks.slice(0, 4);
      const tomorrow = addDaysToDateString(todayStr, 1);
      return {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        timestamp: nowTime,
        content:
          pending.length === 0
            ? 'All tasks are already completed! Nothing pending needs rescheduling.'
            : `I found ${pending.length} pending tasks to balance across Today and ${formatRelativeDate(tomorrow)} without exceeding your ${formatDuration(settings.workload.dailyCapacityMinutes)} capacity. Click any card below to inspect destination workload and confirm rescheduling.`,
        scheduleCards: buildTimeSlots(pending, 10),
      };
    }

    if (q.includes('study') || q.includes('week')) {
      const studyBuckets = [0, 1, 2, 3].map((offset) => {
        const dateStr = addDaysToDateString(todayStr, offset);
        const daySlice = activeTasks.filter((_, idx) => idx % 4 === offset).slice(0, 3);
        return {
          dayLabel: offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : formatRelativeDate(dateStr),
          dateStr,
          items: daySlice,
        };
      });
      return {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        timestamp: nowTime,
        content: `Here is a balanced 4-day study & execution roadmap distributing your ${activeTasks.length} open tasks with built-in review intervals:`,
        studyDays: studyBuckets,
      };
    }

    if (q.includes('priorit')) {
      const top = activeTasks.slice(0, 3);
      return {
        id: `ai-${Date.now()}`,
        role: 'assistant',
        timestamp: nowTime,
        content:
          top.length === 0
            ? 'You have zero active tasks right now. Create a new task to let me rank your priorities.'
            : `Based on deadline proximity, overdue risk, and priority weight, these top ${top.length} tasks yield the highest impact right now:`,
        scheduleCards: buildTimeSlots(top, 9),
        actionLabel: 'Lock Top Priorities into Today',
      };
    }

    // Default / "Plan my day"
    const daySlots = buildTimeSlots(activeTasks.slice(0, 4), 9);
    const totalMins = daySlots.reduce(
      (sum, b) => sum + (b.task.estimatedDurationMinutes ?? 45),
      0
    );
    return {
      id: `ai-${Date.now()}`,
      role: 'assistant',
      timestamp: nowTime,
      content:
        daySlots.length === 0
          ? 'Your task list is clear today! Add tasks in My Tasks or Quick Add to build a schedule.'
          : `I built an optimized ${formatDuration(totalMins)} time-blocked schedule for today with 15-minute buffers between deep-work blocks:`,
      scheduleCards: daySlots,
      actionLabel: 'Apply Schedule to Today’s Plan',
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

    await new Promise((r) => setTimeout(r, 650));
    const reply = generateResponse(trimmed);
    setMessages((prev) => [...prev, reply]);
    setThinking(false);

    setTimeout(() => {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 80);
  };

  const handleApplySchedule = async (msg: AssistantMessage) => {
    if (!msg.scheduleCards) return;
    for (const block of msg.scheduleCards) {
      await addTaskToDailyPlan(todayStr, block.task.id);
    }
    setAppliedMsgIds((prev) => new Set(prev).add(msg.id));
  };

  return (
    <div className="max-w-4xl mx-auto flex flex-col h-[calc(100vh-8.5rem)] min-h-[540px] rounded-2xl bg-white dark:bg-[#151827] border border-slate-200 dark:border-violet-500/20 overflow-hidden shadow-[0_20px_50px_rgba(0,0,0,0.35)]">
      {/* Neural Agent Header */}
      <div className="nt-neural-surface px-6 py-4 border-b border-violet-500/20 flex flex-wrap items-center justify-between gap-3">
        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500 to-cyan-400 p-[1.5px] shadow-[0_0_20px_rgba(139,92,246,0.4)]">
            <div className="w-full h-full rounded-[10px] bg-[#101321] flex items-center justify-center">
              <Bot className="w-5 h-5 text-cyan-300" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-[#F8FAFC]">NeuroTask AI Agent</h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-400/30">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                Live Context
              </span>
            </div>
            <p className="text-xs text-[#94A3B8]">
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
          className="relative z-10 px-3 py-1.5 rounded-xl border border-violet-500/30 bg-[#101321]/70 text-xs font-medium text-[#F8FAFC] hover:border-cyan-400/50 cursor-pointer"
        >
          Open AI Planner →
        </button>
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5 bg-slate-50/40 dark:bg-[#0B0D17]/60">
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
                      : 'bg-white dark:bg-[#151827] border border-slate-200 dark:border-violet-500/20 text-slate-800 dark:text-[#F8FAFC] rounded-tl-sm shadow-sm'
                  }`}
                >
                  <p>{msg.content}</p>
                  <div
                    className={`mt-1.5 text-[10px] ${
                      isUser ? 'text-violet-100/80 text-right' : 'text-[#94A3B8]'
                    }`}
                  >
                    {msg.timestamp}
                  </div>
                </div>

                {/* AI-Generated Schedule Cards */}
                {msg.scheduleCards && msg.scheduleCards.length > 0 && (
                  <div className="w-full rounded-2xl bg-white dark:bg-[#101321] border border-violet-500/25 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-cyan-400 uppercase tracking-wider">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="w-3.5 h-3.5" />
                        AI Generated Schedule
                      </span>
                      {msg.actionLabel && (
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
                      {msg.scheduleCards.map((block) => (
                        <div
                          key={`${msg.id}-${block.task.id}`}
                          className="rounded-xl border border-slate-200 dark:border-violet-500/15 bg-slate-50/70 dark:bg-[#151827] p-3 flex flex-wrap items-center justify-between gap-3 hover:border-violet-400/40 transition-colors"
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
                              className="text-left text-xs font-semibold text-slate-900 dark:text-[#F8FAFC] hover:text-cyan-400 cursor-pointer block truncate"
                            >
                              {block.task.title}
                            </button>
                            <div className="text-[11px] text-[#94A3B8]">{block.rationale}</div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8]">
                              <Clock className="w-3 h-3" />
                              {formatDuration(block.task.estimatedDurationMinutes ?? 45)}
                            </span>
                            <button
                              type="button"
                              onClick={() => openRescheduleModal(block.task)}
                              title="Reschedule task"
                              className="p-1.5 rounded-lg border border-violet-500/20 text-[#94A3B8] hover:text-cyan-300 cursor-pointer"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Study Plan Cards */}
                {msg.studyDays && (
                  <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {msg.studyDays.map((day) => (
                      <div
                        key={day.dateStr}
                        className="rounded-xl bg-white dark:bg-[#101321] border border-violet-500/20 p-3.5 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs font-semibold text-cyan-400">
                          <span>{day.dayLabel}</span>
                          <span className="text-[#94A3B8]">{day.items.length} blocks</span>
                        </div>
                        {day.items.length === 0 ? (
                          <p className="text-[11px] text-[#94A3B8]">Light buffer &amp; review day</p>
                        ) : (
                          <ul className="space-y-1.5">
                            {day.items.map((t) => (
                              <li key={t.id}>
                                <button
                                  type="button"
                                  onClick={() => openTaskDetail(t.id)}
                                  className="text-left text-xs text-slate-800 dark:text-[#F8FAFC] hover:text-cyan-400 truncate block w-full cursor-pointer"
                                >
                                  • {t.title}
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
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

        {thinking && (
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-violet-500/20 border border-violet-400/30 text-cyan-300 flex items-center justify-center">
              <Sparkles className="w-4 h-4 animate-spin" />
            </div>
            <div className="px-4 py-2.5 rounded-2xl bg-[#151827] border border-violet-500/20 text-xs text-[#94A3B8] flex items-center gap-2">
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
      <div className="p-4 border-t border-slate-200 dark:border-violet-500/20 bg-white dark:bg-[#101321] space-y-3">
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => void handleSend(prompt)}
              className="px-3 py-1.5 rounded-full text-xs font-medium border border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-200 hover:border-cyan-400/50 hover:bg-violet-500/20 transition-colors cursor-pointer"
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
            className="flex-1 px-4 py-2.5 text-sm rounded-xl border border-slate-200 dark:border-violet-500/25 bg-slate-50 dark:bg-[#151827] text-slate-900 dark:text-[#F8FAFC] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-violet-500/40"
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
