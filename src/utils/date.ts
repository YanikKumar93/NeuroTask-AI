import type { Task } from '../types/domain';

/**
 * Returns local calendar date in YYYY-MM-DD format (avoiding UTC day drift).
 */
export function getTodayDateString(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentTimeString(now: Date = new Date()): string {
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function addDaysToDateString(baseDateStr: string, offsetDays: number): string {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + offsetDays);
  return getTodayDateString(date);
}

/**
 * Parses a local YYYY-MM-DD and optional HH:mm (defaulting to 23:59) into a local Date.
 */
export function parseLocalDateTime(dateStr: string | null, timeStr: string | null = null): Date | null {
  if (!dateStr) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [year, month, day] = parts;
  let hours = 23;
  let minutes = 59;
  if (timeStr) {
    const tParts = timeStr.split(':').map(Number);
    if (tParts.length >= 2 && !tParts.some(Number.isNaN)) {
      hours = tParts[0];
      minutes = tParts[1];
    }
  }
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

export function getTaskDeadlineDateObj(task: Pick<Task, 'deadlineDate' | 'deadlineTime'>): Date | null {
  return parseLocalDateTime(task.deadlineDate, task.deadlineTime);
}

export function getRemainingMinutes(deadline: Date | null, now: Date = new Date()): number | null {
  if (!deadline) return null;
  return Math.round((deadline.getTime() - now.getTime()) / 60000);
}

export function formatCountdown(remainingMinutes: number | null): string {
  if (remainingMinutes === null) return 'No deadline';
  const absMins = Math.abs(remainingMinutes);
  const days = Math.floor(absMins / 1440);
  const hours = Math.floor((absMins % 1440) / 60);
  const mins = absMins % 60;

  let span = '';
  if (days > 0) {
    span = hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  } else if (hours > 0) {
    span = mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  } else {
    span = `${Math.max(1, mins)}m`;
  }

  return remainingMinutes < 0 ? `Overdue by ${span}` : `${span} left`;
}

export function isTimeWithinQuietHours(
  now: Date,
  startHHMM: string,
  endHHMM: string
): boolean {
  const toMinutes = (hhmm: string): number | null => {
    const [h, m] = hhmm.split(':').map(Number);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  };
  const start = toMinutes(startHHMM);
  const end = toMinutes(endHHMM);
  if (start === null || end === null || start === end) return false;

  const current = now.getHours() * 60 + now.getMinutes();
  if (start < end) {
    // Same-day window, e.g. 13:00 to 16:00
    return current >= start && current < end;
  }
  // Overnight wrap-around window, e.g. 22:00 to 07:00
  return current >= start || current < end;
}

export function isTaskOverdue(
  task: Pick<Task, 'status' | 'deadlineDate' | 'deadlineTime'>,
  now: Date = new Date()
): boolean {
  if (task.status === 'Completed' || !task.deadlineDate) {
    return false;
  }
  const todayStr = getTodayDateString(now);
  if (task.deadlineDate < todayStr) {
    return true;
  }
  if (task.deadlineDate === todayStr && task.deadlineTime) {
    return task.deadlineTime < getCurrentTimeString(now);
  }
  return false;
}

export function isTaskDueToday(
  task: Pick<Task, 'deadlineDate' | 'startDate'>,
  now: Date = new Date()
): boolean {
  const todayStr = getTodayDateString(now);
  return task.deadlineDate === todayStr;
}

export function formatRelativeDate(dateStr: string | null, now: Date = new Date()): string {
  if (!dateStr) return 'No date';
  const todayStr = getTodayDateString(now);
  const tomorrowStr = addDaysToDateString(todayStr, 1);
  const yesterdayStr = addDaysToDateString(todayStr, -1);

  if (dateStr === todayStr) return 'Today';
  if (dateStr === tomorrowStr) return 'Tomorrow';
  if (dateStr === yesterdayStr) return 'Yesterday';

  const [y, m, d] = dateStr.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatTimeDisplay(timeStr: string | null): string {
  if (!timeStr) return '';
  const [hStr, mStr] = timeStr.split(':');
  const hours = Number(hStr);
  const minutes = Number(mStr);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return timeStr;
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHour = hours % 12 === 0 ? 12 : hours % 12;
  return `${displayHour}:${String(minutes).padStart(2, '0')} ${period}`;
}

export function formatDateTimeIso(isoStr: string | null): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatDuration(minutes: number | null): string {
  if (minutes === null || minutes === undefined || minutes <= 0) return '—';
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hrs === 0) return `${mins}m`;
  if (mins === 0) return `${hrs}h`;
  return `${hrs}h ${mins}m`;
}
