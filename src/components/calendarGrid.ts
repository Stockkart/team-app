/**
 * The pure date arithmetic behind `CalendarSheet` (team-app-ux U3): months as `yyyy-MM`, days as
 * `yyyy-MM-dd`, weeks starting on Monday (as Indian wall calendars do). No `Date` time zone is
 * involved: everything is calendar arithmetic in UTC, so the phone's zone cannot shift a day.
 *
 * Picking a range is two taps: the first sets both ends (a one-day range) and waits for the last
 * day; the second sets the last day, or, when it is before the first, starts over from it. So
 * `from <= to` always holds (`calendarGrid.property.test.ts`).
 */

/** `yyyy-MM` of a `yyyy-MM-dd` day. */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** The month `n` months after `month` (negative: before). */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + n;
  const year = Math.floor(index / 12);
  const mon = index - year * 12 + 1;
  return `${String(year).padStart(4, '0')}-${String(mon).padStart(2, '0')}`;
}

/** The month's number 1–12. */
export function monthNumber(month: string): number {
  return Number(month.slice(5, 7));
}

/** The month's year. */
export function yearOf(month: string): number {
  return Number(month.slice(0, 4));
}

/**
 * The month as weeks of seven cells, Monday first; a cell outside the month is `null`. Four to six
 * weeks, each exactly seven cells.
 */
export function monthGrid(month: string): (string | null)[][] {
  const year = yearOf(month);
  const mon = monthNumber(month);
  const first = new Date(Date.UTC(year, mon - 1, 1));
  const length = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  /** Monday = 0 … Sunday = 6. */
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= length; d++) {
    cells.push(`${month}-${String(d).padStart(2, '0')}`);
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

/** Calendar days from `from` to `to`, both counted (`from <= to`). */
export function daysInRange(from: string, to: string): number {
  const ms = (day: string) => {
    const [y, m, d] = day.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000) + 1;
}

/** A range being picked: its ends, and which end the next tap sets. */
export interface RangePick {
  from: string;
  to: string;
  next: 'from' | 'to';
}

/** The range after tapping `day`. */
export function tapDay(pick: RangePick, day: string): RangePick {
  if (pick.next === 'from' || day < pick.from) {
    return { from: day, to: day, next: 'to' };
  }
  return { from: pick.from, to: day, next: 'from' };
}

/** Where `day` sits in the range, for drawing. */
export type DayPlace = 'single' | 'start' | 'end' | 'inside' | 'outside';

export function placeOf(day: string, from: string, to: string): DayPlace {
  if (day < from || day > to) {
    return 'outside';
  }
  if (from === to) {
    return 'single';
  }
  if (day === from) {
    return 'start';
  }
  return day === to ? 'end' : 'inside';
}
