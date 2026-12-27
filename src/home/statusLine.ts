/**
 * The Attendance tile's status line (R6.5; Property 15), from the `today` section of the worker
 * state (`WorkerStateResponse.today`): "Not checked in" without a first punch, "Checked in 09:12"
 * with one, "Checked in 09:12 · out 18:05" with both. Checked in again after a check-out (the
 * server's `sessions` end in an open one and `nextDirection` is OUT, team-app-fixes R13), it reads
 * like the check-in screen: "In since 13:48". An older server sends no `sessions` and keeps the
 * first three lines. The times are the server's `HH:mm` in Asia/Kolkata, shown as sent. Pure; the
 * texts come from the strings file.
 */
import type { WorkerToday } from '@stockkart/attendance-protocol';

import { t } from '../i18n';

/** The part of `today` the line needs; `null` and `undefined` both mean "no time". */
export type TodayTimes = Pick<WorkerToday, 'in' | 'out'> &
  Partial<Pick<WorkerToday, 'nextDirection' | 'sessions'>>;

export function statusLine(today: TodayTimes | null | undefined): string {
  const checkedIn = today?.in ?? null;
  if (checkedIn == null || checkedIn.length === 0) {
    return t('home.notCheckedIn');
  }
  const reopened = reopenedAt(today);
  if (reopened !== null) {
    return t('home.inSince', { in: reopened });
  }
  const checkedOut = today?.out ?? null;
  if (checkedOut == null || checkedOut.length === 0) {
    return t('home.checkedIn', { in: checkedIn });
  }
  return t('home.checkedInOut', { in: checkedIn, out: checkedOut });
}

/** The check-in time of an open session that follows an earlier one; null otherwise. */
function reopenedAt(today: TodayTimes | null | undefined): string | null {
  if (today?.nextDirection !== 'OUT') {
    return null;
  }
  const sessions = (today.sessions ?? []).filter((s) => s.in.length > 0);
  const newest = sessions[sessions.length - 1];
  if (sessions.length < 2 || (newest.out != null && newest.out.length > 0)) {
    return null;
  }
  return newest.in;
}
