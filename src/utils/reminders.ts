import type {
  ReminderConfig,
  ReminderPresetMinutes,
  Task,
  TaskReminderItem,
} from '../types/domain';
import { getTaskDeadlineDateObj } from './date';

export const REMINDER_PRESETS: { value: ReminderPresetMinutes; label: string }[] = [
  { value: 5, label: '5 minutes before' },
  { value: 15, label: '15 minutes before' },
  { value: 30, label: '30 minutes before' },
  { value: 60, label: '1 hour before' },
  { value: 180, label: '3 hours before' },
  { value: 1440, label: '1 day before' },
];

export function formatOffsetLabel(offsetMinutes: number | null): string {
  if (offsetMinutes === null) return 'Custom time';
  const match = REMINDER_PRESETS.find((p) => p.value === offsetMinutes);
  if (match) return match.label;
  if (offsetMinutes < 60) return `${offsetMinutes} minutes before`;
  if (offsetMinutes % 60 === 0) {
    const hrs = offsetMinutes / 60;
    return `${hrs} hour${hrs === 1 ? '' : 's'} before`;
  }
  return `${offsetMinutes}m before`;
}

/**
 * Normalizes legacy Phase 1 single-reminder config into Phase 2 `reminders[]`.
 */
export function normalizeTaskReminders(
  rawTask: Partial<Task> & { reminder?: ReminderConfig; reminders?: TaskReminderItem[] }
): TaskReminderItem[] {
  if (Array.isArray(rawTask.reminders)) {
    return rawTask.reminders;
  }
  const legacy = rawTask.reminder;
  if (legacy && legacy.enabled) {
    const channel = legacy.channel === 'none' ? 'in-app' : legacy.channel;
    if (legacy.customDateTime) {
      return [
        {
          id: 'rem-migrated-1',
          kind: 'custom',
          offsetMinutes: null,
          customDateTime: legacy.customDateTime,
          channel,
          enabled: true,
        },
      ];
    }
    return [
      {
        id: 'rem-migrated-1',
        kind: 'preset',
        offsetMinutes: legacy.offsetMinutes ?? 30,
        customDateTime: null,
        channel,
        enabled: true,
      },
    ];
  }
  return [];
}

/**
 * Converts a Task's `reminders[]` back to a Phase 1-compatible `reminder` summary.
 */
export function summarizeLegacyReminder(reminders: TaskReminderItem[]): ReminderConfig {
  const firstEnabled = reminders.find((r) => r.enabled);
  if (!firstEnabled) {
    return {
      enabled: false,
      offsetMinutes: null,
      customDateTime: null,
      channel: 'none',
    };
  }
  return {
    enabled: true,
    offsetMinutes: firstEnabled.offsetMinutes,
    customDateTime: firstEnabled.customDateTime,
    channel: firstEnabled.channel === 'both' ? 'desktop' : firstEnabled.channel,
  };
}

/**
 * Computes the exact local Date when a reminder should fire, or null if not schedulable.
 */
export function computeReminderTriggerDate(
  task: Pick<Task, 'deadlineDate' | 'deadlineTime' | 'status'>,
  reminder: TaskReminderItem
): Date | null {
  if (!reminder.enabled || task.status === 'Completed') {
    return null;
  }

  if (reminder.kind === 'custom') {
    if (!reminder.customDateTime) return null;
    // datetime-local format YYYY-MM-DDTHH:mm
    const [datePart, timePart] = reminder.customDateTime.split('T');
    if (!datePart || !timePart) return null;
    const [y, m, d] = datePart.split('-').map(Number);
    const [hh, mm] = timePart.split(':').map(Number);
    if ([y, m, d, hh, mm].some(Number.isNaN)) return null;
    return new Date(y, m - 1, d, hh, mm, 0, 0);
  }

  // Preset offset before deadline
  const deadline = getTaskDeadlineDateObj(task);
  if (!deadline || reminder.offsetMinutes === null) return null;
  return new Date(deadline.getTime() - reminder.offsetMinutes * 60000);
}

export function formatTriggerDisplay(trigger: Date | null): string {
  if (!trigger) return 'Requires deadline or custom time';
  return trigger.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
