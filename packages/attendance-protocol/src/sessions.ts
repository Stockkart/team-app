/**
 * Check-in sessions of a day (team-app-fixes R13), the client half of the backend `DaySessions`
 * rule: counted punches alternate IN, OUT, IN, OUT, so a day's counted punches, oldest first, pair
 * into sessions `[1st, 2nd], [3rd, 4th], …`; a trailing single punch is an open session. The worked
 * total here is Σ (out − in) over complete sessions, without the break rule (the punch history has
 * no break settings; the registers and the today answers apply it on the server).
 */
import type { AttendanceSession, PunchResponse } from './types.js';

/** The fields of a stored punch the pairing reads. */
export type SessionPunch = Pick<PunchResponse, 'at' | 'time' | 'counted'>;

/**
 * One day's punches → its sessions, oldest first. Punches with `counted: false` (duplicates) and
 * punches without a `time` are left out; the order is by `at`, whatever order the list came in.
 */
export function sessionsFromPunches(punches: readonly SessionPunch[]): AttendanceSession[] {
  const times = punches
    .filter((p) => p.counted !== false && p.time != null && p.time.length > 0)
    .map((p, index) => ({ time: p.time as string, at: Date.parse(p.at), index }))
    .sort((a, b) => a.at - b.at || a.index - b.index)
    .map((p) => p.time);
  const sessions: AttendanceSession[] = [];
  for (let i = 0; i < times.length; i += 2) {
    sessions.push({ in: times[i], out: i + 1 < times.length ? times[i + 1] : null });
  }
  return sessions;
}

/**
 * Σ (out − in) in whole minutes over the complete sessions (both times, out after in); `null` when
 * no session is complete, like the server's `workedMinutes`.
 */
export function sessionsWorkedMinutes(
  sessions: readonly AttendanceSession[] | null | undefined,
): number | null {
  let total: number | null = null;
  for (const session of sessions ?? []) {
    const start = clockMinutes(session.in);
    const end = session.out == null ? null : clockMinutes(session.out);
    if (start !== null && end !== null && end > start) {
      total = (total ?? 0) + (end - start);
    }
  }
  return total;
}

function clockMinutes(time: string): number | null {
  const match = /^(\d{2}):(\d{2})/.exec(time);
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}
