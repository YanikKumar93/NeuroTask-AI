import { addDaysToDateString, getTodayDateString } from './date';

export interface CalendarCellDate {
  dateStr: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function parseDateStrLocal(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatMonthYearLabel(year: number, monthIndex0: number): string {
  const d = new Date(year, monthIndex0, 1);
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function getMonthGridDates(
  year: number,
  monthIndex0: number,
  weekStartDay = 1
): CalendarCellDate[] {
  const firstOfMonth = new Date(year, monthIndex0, 1);
  const startOffset = (firstOfMonth.getDay() - weekStartDay + 7) % 7;
  const startDate = new Date(year, monthIndex0, 1 - startOffset);

  const cells: CalendarCellDate[] = [];
  for (let i = 0; i < 42; i++) {
    const cellDate = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + i
    );
    cells.push({
      dateStr: getTodayDateString(cellDate),
      dayNumber: cellDate.getDate(),
      inCurrentMonth: cellDate.getMonth() === monthIndex0,
    });
  }
  return cells;
}

export function getWeekDates(anchorDateStr: string, weekStartDay = 1): CalendarCellDate[] {
  const anchor = parseDateStrLocal(anchorDateStr);
  const startOffset = (anchor.getDay() - weekStartDay + 7) % 7;
  const firstDayStr = addDaysToDateString(anchorDateStr, -startOffset);

  const week: CalendarCellDate[] = [];
  for (let i = 0; i < 7; i++) {
    const dateStr = addDaysToDateString(firstDayStr, i);
    const d = parseDateStrLocal(dateStr);
    week.push({
      dateStr,
      dayNumber: d.getDate(),
      inCurrentMonth: true,
    });
  }
  return week;
}

export function shiftMonthAnchor(anchorDateStr: string, deltaMonths: number): string {
  const d = parseDateStrLocal(anchorDateStr);
  const next = new Date(d.getFullYear(), d.getMonth() + deltaMonths, 1);
  return getTodayDateString(next);
}
