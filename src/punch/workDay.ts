/**
 * Night shifts (employee-shifts S6): the client half of the server's `WorkDates`. A day whose
 * hours cross midnight comes with a morning cutoff from the server (`nextMorningBefore`, `HH:mm`):
 * `AppStatusResponse.nextMorningBefore` for the device answer's `today`, and
 * `WorkerStateResponse.nightDays` for the attendance-request days. Without one (same-day hours,
 * or an older server) every time is on the day itself, exactly as before.
 *
 * - `isCurrentWorkDay(date, cutoff, now)` — the server's work date is still "today": the phone's
 *   date, or the next calendar date before the cutoff (02:00 after a 22:00 check-in).
 * - `workDayMinutes(times, cutoff)` — minutes from the work date's midnight, read like the server:
 *   a time before the cutoff, or earlier than the one before it, is on the next morning (+1440),
 *   and so is every later time.
 * - `workedMinutesOf(sessions, cutoff)` — Σ (out − in) over complete sessions, read that way.
 * - `nightCutoffOf(nightDays, date)` — the cutoff of one day from the worker state.
 *
 * Pure; no Expo or React Native import.
 */
import { sessionsWorkedMinutes } from '@stockkart/attendance-protocol';
import type { AttendanceSession, WorkerNightDay } from '@stockkart/attendance-protocol';

import { addDays, kolkataDate, kolkataTime } from '../history/kolkataDates';

const DAY_MINUTES = 24 * 60;

function minuteOf(time: string | null | undefined): number | null {
  const match = time ? /^(\d{2}):(\d{2})$/.exec(time) : null;
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

/**
 * `date` is still the work day at `nowMs`: it is the phone's date (Asia/Kolkata), or `cutoff` is
 * set, `date` is the day before and the phone's time is before `cutoff` (the same rule the server
 * uses to give a punch its work date). Without a cutoff only the phone's date counts.
 */
export function isCurrentWorkDay(
  date: string | null | undefined,
  cutoff: string | null | undefined,
  nowMs: number,
): boolean {
  if (!date) {
    return false;
  }
  const phoneDate = kolkataDate(nowMs);
  if (date === phoneDate) {
    return true;
  }
  return (
    cutoff != null &&
    minuteOf(cutoff) !== null &&
    addDays(date, 1) === phoneDate &&
    kolkataTime(nowMs) < cutoff
  );
}

/**
 * Minutes from the work date's midnight of a day's times, in order (0–2879); null for a blank or
 * bad time, which also does not move the day on. Mirrors the server's `WorkDates.Reading.minutes`.
 */
export function workDayMinutes(
  times: readonly (string | null | undefined)[],
  cutoff: string | null | undefined,
): (number | null)[] {
  const limit = minuteOf(cutoff);
  let next = false;
  let previous = -1;
  return times.map((time) => {
    const m = minuteOf(time);
    if (m === null) {
      return null;
    }
    if (limit !== null && !next && (m < limit || m < previous)) {
      next = true;
    }
    previous = m;
    return next ? m + DAY_MINUTES : m;
  });
}

/**
 * Σ (out − in) in whole minutes over the complete sessions, read with `cutoff` so a night
 * session (22:00–06:00) counts 8 hours; `null` when no session is complete. Without a cutoff it is
 * the protocol's `sessionsWorkedMinutes`, unchanged.
 */
export function workedMinutesOf(
  sessions: readonly AttendanceSession[] | null | undefined,
  cutoff: string | null | undefined,
): number | null {
  if (minuteOf(cutoff) === null) {
    return sessionsWorkedMinutes(sessions);
  }
  const list = sessions ?? [];
  const minutes = workDayMinutes(
    list.flatMap((s) => [s.in, s.out ?? null]),
    cutoff,
  );
  let total: number | null = null;
  for (let i = 0; i < list.length; i += 1) {
    const start = minutes[2 * i];
    const end = minutes[2 * i + 1];
    if (start !== null && end !== null && end > start) {
      total = (total ?? 0) + (end - start);
    }
  }
  return total;
}

/** The cutoff of `date` among the worker state's `nightDays`; null when that day is same-day. */
export function nightCutoffOf(
  nightDays: readonly WorkerNightDay[] | null | undefined,
  date: string | null | undefined,
): string | null {
  return nightDays?.find((d) => d.date === date)?.nextMorningBefore ?? null;
}
