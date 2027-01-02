/**
 * Where tapping a notification goes (R10.1; team-app-fixes R2.2), for Home's banners and the
 * Notifications screen alike. Pure.
 *
 * - a profile request → Profile (R8.7);
 * - a notice → Notices (team-app-requests-notices R3.3);
 * - a leave decision, a decision on a cancellation request, or "ask for leave before …" → Leave
 *   (payroll-cycle P3.1, team-app-fixes R8.4);
 * - a decision on a name/phone change → Profile (team-app-fixes R10.3);
 * - "your attendance moved to a new phone" → Attendance, which shows whether this phone is still
 *   paired (team-app-fixes R7.3);
 * - an attendance request decision → Mark request;
 * - "your attendance was marked" → Timesheet, on that day ({@link attendanceDayOf});
 * - "your payslip is ready" / "your salary was paid" → My pay (team-app-pay A3.3);
 * - anything else (a join approval, a row for approvers, a type this version does not know) →
 *   `null`: the caller
 *   re-reads the state, which decides the screen.
 */
import type { ModuleKey, TeamModuleKey } from '@stockkart/attendance-protocol';

import { kolkataDate, parseInstant } from '../history/kolkataDates';

export type NotificationTarget = ModuleKey | TeamModuleKey | 'MARK_REQUEST';

const TARGETS: Readonly<Record<string, NotificationTarget>> = {
  PROFILE_REQUESTED: 'PROFILE',
  NOTICE: 'NOTICES',
  LEAVE_APPROVED: 'LEAVE',
  LEAVE_REJECTED: 'LEAVE',
  LEAVE_DEADLINE_SOON: 'LEAVE',
  LEAVE_CANCEL_APPROVED: 'LEAVE',
  LEAVE_CANCEL_KEPT: 'LEAVE',
  PROFILE_CHANGE_APPROVED: 'PROFILE',
  PROFILE_CHANGE_REJECTED: 'PROFILE',
  DEVICE_REPLACED: 'ATTENDANCE',
  ATTENDANCE_REQUEST_APPROVED: 'MARK_REQUEST',
  ATTENDANCE_REQUEST_REJECTED: 'MARK_REQUEST',
  ATTENDANCE_MARKED: 'HISTORY',
  PAYSLIP_READY: 'PAY',
  SALARY_PAID: 'PAY',
  // A manager's rows: something waits for a decision (team-app-manager R6.3)
  LEAVE_REQUESTED: 'APPROVALS',
  LEAVE_CANCEL_REQUESTED: 'APPROVALS',
  ATTENDANCE_REQUESTED: 'APPROVALS',
  PROFILE_CHANGE_REQUESTED: 'APPROVALS',
  JOIN_REQUEST_RECEIVED: 'APPROVALS',
  PAY_QUERY: 'PAYROLL',
  // Away alerts (away-alerts L5.2): managers see the day, the worker their own attendance
  PRESENCE_AWAY: 'TEAM_TODAY',
  PRESENCE_AWAY_SELF: 'ATTENDANCE',
};

export function notificationTarget(type: string | null | undefined): NotificationTarget | null {
  if (!type || !Object.prototype.hasOwnProperty.call(TARGETS, type)) {
    return null;
  }
  return TARGETS[type];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * The first day an "attendance marked" line names ("Your attendance for Tue, 8 Apr was marked"),
 * as `yyyy-MM-dd`. The line has no year: it is the newest such day not after the message. Null for
 * any other notification, or when the line names no day (the Timesheet then opens on today).
 */
export function attendanceDayOf(item: {
  type: string;
  text: string;
  createdAt: string;
}): string | null {
  const named = new RegExp(`\\b(\\d{1,2}) (${MONTHS.join('|')})\\b`).exec(item.text);
  const sentAt = parseInstant(item.createdAt);
  if (item.type !== 'ATTENDANCE_MARKED' || !named || sentAt === null) {
    return null;
  }
  const sentOn = kolkataDate(sentAt);
  const month = String(MONTHS.indexOf(named[2]) + 1).padStart(2, '0');
  const monthDay = `${month}-${named[1].padStart(2, '0')}`;
  const year = Number(sentOn.slice(0, 4));
  return `${monthDay <= sentOn.slice(5) ? year : year - 1}-${monthDay}`;
}

/** Opens what a notification is about through the screen's navigation callbacks. */
export function openTarget(
  target: NotificationTarget,
  onOpenModule: (key: ModuleKey | TeamModuleKey) => void,
  onOpenMarkRequest: () => void,
): void {
  if (target === 'MARK_REQUEST') {
    onOpenMarkRequest();
  } else {
    onOpenModule(target);
  }
}
