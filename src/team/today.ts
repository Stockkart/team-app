/**
 * Team today's grouping (team-app-manager R3.1, R3.2): what each employee-day of the daily register
 * shows, and the summary pills. Pure.
 */
import type { AttendanceSession } from '@stockkart/attendance-protocol';

import type { TeamDayRow } from './types';

export type TodayFilter = 'ALL' | 'IN' | 'NOT_IN' | 'LEAVE' | 'MISSING';

/** The day's sessions: the stored mark's, else the app punches paired into sessions. */
export function sessionsOf(row: TeamDayRow): AttendanceSession[] {
  if (row.sessions && row.sessions.length > 0) {
    return row.sessions;
  }
  if (row.punchSessions && row.punchSessions.length > 0) {
    return row.punchSessions;
  }
  if (row.inTime) {
    return [{ in: row.inTime, out: row.outTime ?? null }];
  }
  return [];
}

/** Checked in right now: the last session has no check-out and the day is not a missing check-out. */
export function isIn(row: TeamDayRow): boolean {
  const sessions = sessionsOf(row);
  const last = sessions[sessions.length - 1];
  return !!last && !last.out && !row.missingCheckOut;
}

/** Nobody marked the day and there is no punch: "Not in yet" today, "Not marked" on a past day. */
export function isNotIn(row: TeamDayRow): boolean {
  return row.status === 'UNMARKED' && sessionsOf(row).length === 0;
}

export function matches(row: TeamDayRow, filter: TodayFilter): boolean {
  switch (filter) {
    case 'ALL':
      return true;
    case 'IN':
      return isIn(row);
    case 'NOT_IN':
      return isNotIn(row);
    case 'LEAVE':
      return row.status === 'LEAVE' || row.halfDayLeave;
    case 'MISSING':
      return !!row.missingCheckOut;
  }
}

export function todayCounts(rows: readonly TeamDayRow[]): Record<TodayFilter, number> {
  const counts: Record<TodayFilter, number> = {
    ALL: rows.length,
    IN: 0,
    NOT_IN: 0,
    LEAVE: 0,
    MISSING: 0,
  };
  for (const row of rows) {
    for (const f of ['IN', 'NOT_IN', 'LEAVE', 'MISSING'] as const) {
      if (matches(row, f)) {
        counts[f] += 1;
      }
    }
  }
  return counts;
}

/** "09:00–13:05, 14:00–" for a list of sessions; empty for none. */
export function sessionsText(sessions: readonly AttendanceSession[]): string {
  return sessions.map((s) => `${s.in}–${s.out ?? ''}`).join(', ');
}

/** "14:05–14:30, 16:10–" for the away stretches; empty for none. */
export function awayText(row: TeamDayRow): string {
  return (row.awaySessions ?? []).map((a) => `${a.from}–${a.to ?? ''}`).join(', ');
}

/** "6 h 10 m", "45 m"; null for none. */
export function workedText(minutes: number | null | undefined): string | null {
  if (minutes == null || minutes <= 0) {
    return null;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? (m > 0 ? `${h} h ${m} m` : `${h} h`) : `${m} m`;
}

/** HH:mm, 00:00–23:59. */
export function isClockTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * The sessions of a hand mark are usable: each in and out a time, in order, only the last may be
 * open. Returns the cleaned list or null.
 */
export function cleanSessions(
  rows: readonly { in: string; out: string }[],
): AttendanceSession[] | null {
  const out: AttendanceSession[] = [];
  let previous = '';
  for (let i = 0; i < rows.length; i++) {
    const inT = rows[i].in.trim();
    const outT = rows[i].out.trim();
    if (!inT && !outT) {
      continue;
    }
    if (!isClockTime(inT) || (outT && !isClockTime(outT))) {
      return null;
    }
    if (inT < previous || (outT && outT <= inT)) {
      return null;
    }
    if (
      !outT &&
      i < rows.length - 1 &&
      rows.slice(i + 1).some((r) => r.in.trim() || r.out.trim())
    ) {
      return null;
    }
    out.push(outT ? { in: inT, out: outT } : { in: inT });
    previous = outT || inT;
  }
  return out;
}
