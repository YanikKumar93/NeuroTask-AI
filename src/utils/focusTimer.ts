export type FocusTimerKind = 'focus' | 'break';

export const RESET_FOCUS_MINUTES = 20;

export function getTimerDurationSeconds(
  kind: FocusTimerKind,
  focusMinutes: number,
  breakMinutes: number
): number {
  return (kind === 'focus' ? focusMinutes : breakMinutes) * 60;
}

export function getResetFocusDurationSeconds(): number {
  return RESET_FOCUS_MINUTES * 60;
}

export function getRemainingSeconds(deadlineMs: number, nowMs = Date.now()): number {
  return Math.max(0, Math.ceil((deadlineMs - nowMs) / 1000));
}
