// Properties of the client session pairing (team-app-fixes R13.1, R13.3, R13.4, R13.7).
// **Validates: Requirements R13.1, R13.3, R13.4, R13.7**
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { sessionsFromPunches, sessionsWorkedMinutes, type SessionPunch } from './sessions.js';

const NUM_RUNS = 100;

function hhmm(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${h < 10 ? '0' : ''}${h}:${m < 10 ? '0' : ''}${m}`;
}

/** Strictly increasing minutes of one day, as counted punches. */
const dayMinutes = fc
  .uniqueArray(fc.integer({ min: 0, max: 24 * 60 - 1 }), { maxLength: 12 })
  .map((xs) => [...xs].sort((a, b) => a - b));

function punchesOf(minutes: readonly number[]): SessionPunch[] {
  return minutes.map((m) => ({
    at: new Date(Date.UTC(2026, 11, 26, 0, m) - 330 * 60_000).toISOString(),
    time: hhmm(m),
    counted: true,
  }));
}

describe('sessionsFromPunches properties', () => {
  it('makes ceil(n/2) sessions, only the last may be open, and every time is kept in order', () => {
    fc.assert(
      fc.property(dayMinutes, fc.boolean(), (minutes, reversed) => {
        const punches = punchesOf(minutes);
        const sessions = sessionsFromPunches(reversed ? [...punches].reverse() : punches);
        expect(sessions).toHaveLength(Math.ceil(minutes.length / 2));
        sessions.slice(0, -1).forEach((s) => expect(s.out).not.toBeNull());
        const flat = sessions.flatMap((s) => (s.out == null ? [s.in] : [s.in, s.out]));
        expect(flat).toEqual(minutes.map(hhmm));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('worked minutes = Σ out − in over pairs, never above last − first, null without a pair', () => {
    fc.assert(
      fc.property(dayMinutes, (minutes) => {
        const worked = sessionsWorkedMinutes(sessionsFromPunches(punchesOf(minutes)));
        if (minutes.length < 2) {
          expect(worked).toBeNull();
          return;
        }
        let expected = 0;
        for (let i = 0; i + 1 < minutes.length; i += 2) {
          expected += minutes[i + 1] - minutes[i];
        }
        expect(worked).toBe(expected);
        expect(worked).toBeLessThanOrEqual(minutes[minutes.length - 1] - minutes[0]);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
