// Task 20.2 — the check-in screen's pure rules (design "Check-in screen", R7.11, R7.12), reworked
// for team-app-fixes Wave 3 (R13.1, R13.7: punches alternate IN, OUT, IN, OUT):
//
// - `statusLineFor` yields exactly one of its texts for any answer, and the waiting count wins;
// - on a day as the server sends it (sessions, `nextDirection` by the count), the line follows
//   `nextDirection`: checked in → "In since" the newest check-in; checked out → "Out since" the
//   last check-out with the day's worked time;
// - `todaySessionsOf` / `todayWorkedOf` give every session and Σ (out − in) over complete ones.
//
// The expected texts are literal templates here, not `t()`, so the strings file cannot vouch for
// itself. The reference day is built the plain way (sorted minutes paired two by two).
//
// **Validates: Requirements 7.11, 7.12, team-app-fixes R13.1, R13.7**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { AttendanceSession } from '@stockkart/attendance-protocol';

import { kolkataDate } from '../history/kolkataDates';
import { statusLineFor, todaySessionsOf, todayWorkedOf, type TodayStatus } from './punchScreen';

const NUM_RUNS = 300;

// ---------------------------------------------------------------------------------------------
// Generators
// ---------------------------------------------------------------------------------------------

function hhmm(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(
    2,
    '0',
  )}`;
}

/** A server `HH:mm`, any minute of the day. */
const clockTime: fc.Arbitrary<string> = fc.integer({ min: 0, max: 1439 }).map(hhmm);

/** The counted punches of one day as minutes, strictly increasing. */
const dayMinutes: fc.Arbitrary<number[]> = fc
  .uniqueArray(fc.integer({ min: 0, max: 1439 }), { maxLength: 9 })
  .map((xs) => [...xs].sort((a, b) => a - b));

/** An instant in 2025 in whole seconds. */
const instant: fc.Arbitrary<number> = fc
  .integer({ min: Date.UTC(2025, 0, 1), max: Date.UTC(2025, 11, 31, 23, 59, 59) })
  .map((ms) => ms - (ms % 1000));

interface ServerDay {
  status: TodayStatus;
  sessions: AttendanceSession[];
  worked: number | null;
}

/** The day as the Wave 3 server answers it: alternating directions, sessions, the count rule. */
function serverDay(today: string, minutes: readonly number[], sendWorked: boolean): ServerDay {
  const sessions: AttendanceSession[] = [];
  let worked: number | null = null;
  for (let i = 0; i < minutes.length; i += 2) {
    const out = i + 1 < minutes.length ? minutes[i + 1] : null;
    sessions.push({ in: hhmm(minutes[i]), out: out === null ? null : hhmm(out) });
    if (out !== null) {
      worked = (worked ?? 0) + (out - minutes[i]);
    }
  }
  const lastEven =
    minutes.length >= 2 ? minutes[minutes.length - (minutes.length % 2 === 0 ? 1 : 2)] : null;
  return {
    status: {
      today,
      todayIn: minutes.length > 0 ? hhmm(minutes[0]) : null,
      todayOut: lastEven === null ? null : hhmm(lastEven),
      todaySessions: sessions,
      ...(sendWorked ? { todayWorkedMinutes: worked } : {}),
      nextDirection: minutes.length % 2 === 0 ? 'IN' : 'OUT',
    },
    sessions,
    worked,
  };
}

/** Any answer, including shapes no server would send (old server, empty strings, other day). */
function anyStatus(nowMs: number): fc.Arbitrary<TodayStatus | null> {
  const sameDay = kolkataDate(nowMs);
  const otherDay = fc.constantFrom('2024-12-31', '2026-01-01', '1999-01-01');
  const session = fc.record({
    in: clockTime,
    out: fc.oneof(fc.constant(null), fc.constant(undefined), clockTime),
  });
  return fc.oneof(
    fc.constant(null),
    fc.record({
      today: fc.oneof({ weight: 3, arbitrary: fc.constant(sameDay) }, otherDay),
      todayIn: fc.oneof(fc.constant(null), fc.constant(undefined), fc.constant(''), clockTime),
      todayOut: fc.oneof(fc.constant(null), fc.constant(undefined), fc.constant(''), clockTime),
      todaySessions: fc.oneof(
        fc.constant(undefined),
        fc.constant(null),
        fc.array(session, { maxLength: 4 }),
      ),
      todayWorkedMinutes: fc.oneof(fc.constant(undefined), fc.constant(null), fc.nat(900)),
      nextDirection: fc.constantFrom<'IN' | 'OUT'>('IN', 'OUT'),
    }),
  );
}

const queue: fc.Arbitrary<{ waiting: number }> = fc.record({
  waiting: fc.oneof({ weight: 2, arbitrary: fc.constant(0) }, fc.integer({ min: 0, max: 50 })),
});

// ---------------------------------------------------------------------------------------------
// Reference texts
// ---------------------------------------------------------------------------------------------

const NOT_CHECKED_IN = /^Not checked in yet$/;
const IN_SINCE = /^In since (\d{2}:\d{2})$/;
const OUT_SINCE = /^Out since (\d{2}:\d{2})$/;
const OUT_SINCE_WORKED = /^Out since (\d{2}:\d{2}) · worked (\d+) h (\d{2}) m$/;
const WAITING = /^(\d+) punch(es)? waiting to be sent$/;
const ALL = [NOT_CHECKED_IN, IN_SINCE, OUT_SINCE, OUT_SINCE_WORKED, WAITING];

// ---------------------------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------------------------

describe('Property: statusLineFor is exactly one of its texts and the waiting count wins (R7.11)', () => {
  it('matches exactly one template for any status, queue and instant', () => {
    fc.assert(
      fc.property(
        instant.chain((nowMs) => fc.tuple(fc.constant(nowMs), anyStatus(nowMs), queue)),
        ([nowMs, status, q]) => {
          const line = statusLineFor(status, q, nowMs);
          const matches = ALL.filter((re) => re.test(line));
          expect(matches, line).toHaveLength(1);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('with punches waiting the line is the waiting count, whatever /me says', () => {
    fc.assert(
      fc.property(
        instant.chain((nowMs) => fc.tuple(fc.constant(nowMs), anyStatus(nowMs))),
        fc.integer({ min: 1, max: 50 }),
        ([nowMs, status], waiting) => {
          const line = statusLineFor(status, { waiting }, nowMs);
          const match = WAITING.exec(line);
          expect(match, line).not.toBeNull();
          expect(Number(match?.[1])).toBe(waiting);
          expect(match?.[2] ?? '').toBe(waiting === 1 ? '' : 'es');
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('Property: on a server day the line follows nextDirection (team-app-fixes R13.1)', () => {
  it('none → not checked in; odd → in since the newest check-in; even → out since the last check-out with Σ sessions', () => {
    fc.assert(
      fc.property(instant, dayMinutes, fc.boolean(), (nowMs, minutes, sendWorked) => {
        const day = serverDay(kolkataDate(nowMs), minutes, sendWorked);
        const line = statusLineFor(day.status, { waiting: 0 }, nowMs);
        if (minutes.length === 0) {
          expect(line).toMatch(NOT_CHECKED_IN);
        } else if (minutes.length % 2 === 1) {
          expect(line).toBe(`In since ${hhmm(minutes[minutes.length - 1])}`);
        } else {
          const match = OUT_SINCE_WORKED.exec(line);
          expect(match, line).not.toBeNull();
          expect(match?.[1]).toBe(hhmm(minutes[minutes.length - 1]));
          expect(Number(match?.[2]) * 60 + Number(match?.[3])).toBe(day.worked);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('Property: todaySessionsOf and todayWorkedOf (team-app-fixes R13.7)', () => {
  it('every session as sent, oldest first; worked = Σ complete sessions when the server leaves it out', () => {
    fc.assert(
      fc.property(dayMinutes, fc.boolean(), (minutes, sendWorked) => {
        const day = serverDay('2025-04-03', minutes, sendWorked);
        expect(todaySessionsOf(day.status)).toEqual(day.sessions);
        expect(todaySessionsOf(day.status)).toHaveLength(Math.ceil(minutes.length / 2));
        expect(todayWorkedOf(day.status)).toBe(day.worked);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('the server\u2019s worked minutes win over the sum (the break rule may take some off)', () => {
    fc.assert(
      fc.property(dayMinutes, fc.nat(900), (minutes, serverWorked) => {
        const day = serverDay('2025-04-03', minutes, false);
        expect(todayWorkedOf({ ...day.status, todayWorkedMinutes: serverWorked })).toBe(
          serverWorked,
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
