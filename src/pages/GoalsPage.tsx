import React, { useState } from 'react';
import { CalendarDays, CheckCircle2, Circle, Flag, Plus, Target, Trash2 } from 'lucide-react';
import { useApp } from '../state/AppContext';
import type { GoalMilestone } from '../types/domain';
import { formatRelativeDate } from '../utils/date';

function createMilestone(title: string, dueDate: string): GoalMilestone {
  const id = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? `milestone-${crypto.randomUUID()}`
    : `milestone-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return { id, title: title.trim(), dueDate: dueDate || null, completedAt: null };
}

export const GoalsPage: React.FC = () => {
  const { goals, tasks, createGoal, updateGoal, deleteGoal, openTaskDetail } = useApp();
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [milestoneTitle, setMilestoneTitle] = useState('');
  const [milestoneDate, setMilestoneDate] = useState('');
  const [deleteGoalId, setDeleteGoalId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const activeDeleteGoal = goals.find((goal) => goal.id === deleteGoalId);

  const resetForm = () => {
    setEditingGoalId(null);
    setTitle('');
    setDescription('');
    setTargetDate('');
    setMilestoneTitle('');
    setMilestoneDate('');
  };

  const beginEdit = (goalId: string) => {
    const goal = goals.find((item) => item.id === goalId);
    if (!goal) return;
    setEditingGoalId(goal.id);
    setTitle(goal.title);
    setDescription(goal.description);
    setTargetDate(goal.targetDate ?? '');
    setMilestoneTitle('');
    setMilestoneDate('');
    setError('');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const newMilestone = milestoneTitle.trim()
        ? [createMilestone(milestoneTitle, milestoneDate)]
        : [];
      if (editingGoalId) {
        const existing = goals.find((goal) => goal.id === editingGoalId);
        if (!existing) throw new Error('This goal no longer exists.');
        await updateGoal(editingGoalId, {
          title: title.trim(),
          description: description.trim(),
          targetDate: targetDate || null,
          milestones: [...existing.milestones, ...newMilestone],
        });
      } else {
        await createGoal({
          title: title.trim(),
          description: description.trim(),
          targetDate: targetDate || null,
          milestones: newMilestone,
        });
      }
      resetForm();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save this goal.');
    } finally {
      setBusy(false);
    }
  };

  const toggleMilestone = async (goalId: string, milestoneId: string) => {
    const goal = goals.find((item) => item.id === goalId);
    if (!goal) return;
    const now = new Date().toISOString();
    try {
      await updateGoal(goalId, {
        milestones: goal.milestones.map((milestone) =>
          milestone.id === milestoneId
            ? { ...milestone, completedAt: milestone.completedAt ? null : now }
            : milestone
        ),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update milestone.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteGoalId) return;
    setError('');
    try {
      await deleteGoal(deleteGoalId);
      if (editingGoalId === deleteGoalId) resetForm();
      setDeleteGoalId(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to delete this goal.');
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex items-start gap-3">
        <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-600 dark:text-emerald-300"><Target className="h-5 w-5" /></div>
        <div>
          <h1 className="text-xl font-bold">Goals & milestones</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Connect tasks to longer-term outcomes and track progress as work is completed.</p>
        </div>
      </header>

      <section className="rounded-2xl border border-emerald-500/15 bg-white p-5 dark:bg-[#1A2823]">
        <h2 className="text-sm font-semibold">{editingGoalId ? 'Edit goal' : 'Create a goal'}</h2>
        <form onSubmit={(event) => void handleSubmit(event)} className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Goal title
            <input required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Build a strong portfolio" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Target date
            <input type="date" value={targetDate} onChange={(event) => setTargetDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300 md:col-span-2">
            Description
            <textarea rows={2} maxLength={800} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What outcome are you working toward?" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Add a milestone (optional)
            <input maxLength={120} value={milestoneTitle} onChange={(event) => setMilestoneTitle(event.target.value)} placeholder="e.g. Finish first prototype" className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
          </label>
          <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Milestone due date
            <input type="date" value={milestoneDate} onChange={(event) => setMilestoneDate(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800" />
          </label>
          {error && <p role="alert" className="text-sm text-rose-600 md:col-span-2">{error}</p>}
          <div className="flex gap-2 md:col-span-2">
            <button disabled={busy} type="submit" className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60">
              <Plus className="h-4 w-4" />{busy ? 'Saving…' : editingGoalId ? 'Save goal' : 'Create goal'}
            </button>
            {editingGoalId && <button type="button" onClick={resetForm} className="rounded-lg border border-slate-200 px-4 py-2 text-sm dark:border-slate-700">Cancel</button>}
          </div>
        </form>
      </section>

      {goals.length === 0 ? (
        <section className="rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
          <Flag className="mx-auto h-8 w-8 text-emerald-500" />
          <h2 className="mt-3 text-sm font-semibold">No long-term goals yet</h2>
          <p className="mt-1 text-sm text-slate-500">Create a goal, add milestones, then link tasks to it from task details.</p>
        </section>
      ) : (
        <section className="grid gap-4 lg:grid-cols-2">
          {goals.map((goal) => {
            const linkedTasks = tasks.filter((task) => task.goalId === goal.id);
            const completedTasks = linkedTasks.filter((task) => task.status === 'Completed').length;
            const completedMilestones = goal.milestones.filter((milestone) => milestone.completedAt).length;
            const progress = linkedTasks.length
              ? Math.round((completedTasks / linkedTasks.length) * 100)
              : goal.milestones.length
                ? Math.round((completedMilestones / goal.milestones.length) * 100)
                : 0;
            return (
              <article key={goal.id} className="space-y-4 rounded-2xl border border-emerald-500/15 bg-white p-5 dark:bg-[#1A2823]">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold">{goal.title}</h2>
                    <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{goal.description || 'No description'}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button type="button" onClick={() => beginEdit(goal.id)} className="rounded-lg px-2 py-1 text-xs text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-900/20">Edit</button>
                    <button type="button" onClick={() => setDeleteGoalId(goal.id)} aria-label={`Delete ${goal.title}`} className="rounded-lg p-2 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-900/20"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-xs text-slate-500">
                    <span>{linkedTasks.length ? `${completedTasks}/${linkedTasks.length} linked tasks complete` : `${completedMilestones}/${goal.milestones.length} milestones complete`}</span>
                    <span>{progress}%</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400" style={{ width: `${progress}%` }} />
                  </div>
                </div>
                {goal.targetDate && <p className="flex items-center gap-1.5 text-xs text-slate-500"><CalendarDays className="h-3.5 w-3.5" />Target {formatRelativeDate(goal.targetDate)}</p>}
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Milestones</h3>
                  {goal.milestones.length === 0 ? <p className="text-xs text-slate-500">No milestones yet. Edit the goal to add one.</p> : goal.milestones.map((milestone) => (
                    <label key={milestone.id} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={Boolean(milestone.completedAt)} onChange={() => void toggleMilestone(goal.id, milestone.id)} className="accent-emerald-500" />
                      {milestone.completedAt ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <Circle className="h-4 w-4 text-slate-400" />}
                      <span className={milestone.completedAt ? 'text-slate-400 line-through' : ''}>{milestone.title}</span>
                      {milestone.dueDate && <span className="ml-auto text-[11px] text-slate-500">{formatRelativeDate(milestone.dueDate)}</span>}
                    </label>
                  ))}
                </div>
                <div className="space-y-1 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Linked tasks ({linkedTasks.length})</h3>
                  {linkedTasks.length === 0 ? <p className="text-xs text-slate-500">Link tasks to this goal in the task editor.</p> : linkedTasks.slice(0, 5).map((task) => (
                    <button key={task.id} type="button" onClick={() => openTaskDetail(task.id)} className="block w-full truncate text-left text-xs text-emerald-700 hover:underline dark:text-emerald-300">{task.status === 'Completed' ? '✓ ' : '• '}{task.title}</button>
                  ))}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {activeDeleteGoal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-goal-heading">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-[#1A2823]">
            <h2 id="delete-goal-heading" className="text-sm font-semibold">Delete “{activeDeleteGoal.title}”?</h2>
            <p className="mt-2 text-sm text-slate-500">Linked tasks will remain and be unlinked from this goal.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteGoalId(null)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm dark:border-slate-700">Cancel</button>
              <button type="button" onClick={() => void confirmDelete()} className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-semibold text-white">Delete goal</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
