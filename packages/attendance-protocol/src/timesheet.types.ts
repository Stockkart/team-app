/**
 * `GET /api/v1/hr/worker/attendance?period=YYYY-MM` (`WorkerTimesheetResponse`): the signed-in
 * worker's own month as the shop's register has it, hand marks included. Every total and minute is
 * worked out by the server; the app only shows them.
 */
import type { AttendanceSession, PunchFlag } from './types.js';

/** Backend `DayStatus`; `UNMARKED` days are left blank. */
export type TimesheetDayStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'HALF_DAY'
  | 'WEEK_OFF'
  | 'HOLIDAY'
  | 'LEAVE'
  | 'UNMARKED';

/** `WorkerTimesheetResponse.Day`. */
export interface TimesheetDay {
  /** yyyy-MM-dd. */
  date: string;
  status: TimesheetDayStatus;
  /** Half-day leave: `status` is LEAVE and this is the other half; else null. */
  otherHalf?: TimesheetDayStatus | null;
  /** After today (Asia/Kolkata). */
  future: boolean;
  late: boolean;
  missingCheckOut: boolean;
  /** A person marked the day; it is not worked out from check-ins. */
  markedByHand: boolean;
  /** Oldest first; empty without times. */
  sessions: AttendanceSession[];
  /** After the break rule; null without complete times. */
  workedMinutes?: number | null;
  flags: PunchFlag[];
}

/** The register's totals the app shows, in days (halves possible). */
export interface TimesheetTotals {
  present: number;
  halfDays: number;
  absent: number;
  leave: number;
  weekOff: number;
  holiday: number;
}

export interface WorkerTimesheetResponse {
  /** YYYY-MM. */
  period: string;
  totals: TimesheetTotals;
  /** Every day of the month in order; empty when the worker was not employed in it. */
  days: TimesheetDay[];
}
