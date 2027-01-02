/**
 * How the Timesheet draws each day status (letter, name, tint and text colour) and the order of the
 * six totals. Every number comes from the server; nothing is worked out here. Pure.
 */
import type { TimesheetDayStatus, TimesheetTotals } from '@stockkart/attendance-protocol';

import type { StringId } from '../i18n';
import type { ColorToken } from '../theme';

export type MarkedStatus = Exclude<TimesheetDayStatus, 'UNMARKED'>;

export interface DayStatusLook {
  letter: StringId;
  label: StringId;
  fill: ColorToken;
  text: ColorToken;
  /** The tone of the day card's chip. */
  tone: 'neutral' | 'success' | 'warning' | 'danger' | 'accent';
  total: keyof TimesheetTotals;
}

export const DAY_STATUS: Readonly<Record<MarkedStatus, DayStatusLook>> = {
  PRESENT: {
    letter: 'timesheet.letterPresent',
    label: 'teamStatus.present',
    fill: 'successSoft',
    text: 'textPrimary',
    tone: 'success',
    total: 'present',
  },
  ABSENT: {
    letter: 'timesheet.letterAbsent',
    label: 'teamStatus.absent',
    fill: 'dangerSoft',
    text: 'textPrimary',
    tone: 'danger',
    total: 'absent',
  },
  LEAVE: {
    letter: 'timesheet.letterLeave',
    label: 'module.leave',
    fill: 'brandSoft',
    text: 'textPrimary',
    tone: 'neutral',
    total: 'leave',
  },
  HALF_DAY: {
    letter: 'timesheet.letterHalfDay',
    label: 'teamStatus.halfDay',
    fill: 'warningSoft',
    text: 'textPrimary',
    tone: 'warning',
    total: 'halfDays',
  },
  WEEK_OFF: {
    letter: 'timesheet.letterWeekOff',
    label: 'teamStatus.weekOff',
    fill: 'bgSurface',
    text: 'textPrimary',
    tone: 'neutral',
    total: 'weekOff',
  },
  HOLIDAY: {
    letter: 'timesheet.letterHoliday',
    label: 'teamStatus.holiday',
    fill: 'accent',
    text: 'textOnAccent',
    tone: 'accent',
    total: 'holiday',
  },
};

/** The totals' order on the screen, three to a row. */
export const TOTALS_ORDER: readonly MarkedStatus[] = [
  'PRESENT',
  'ABSENT',
  'LEAVE',
  'HALF_DAY',
  'WEEK_OFF',
  'HOLIDAY',
];

/** The look of a status; null for a day nobody marked, and for a status newer than this app. */
export function lookOf(status: TimesheetDayStatus | null | undefined): DayStatusLook | null {
  return status && Object.prototype.hasOwnProperty.call(DAY_STATUS, status)
    ? DAY_STATUS[status as MarkedStatus]
    : null;
}
