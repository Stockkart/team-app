import { describe, expect, it } from 'vitest';

import { sessionsFromPunches, sessionsWorkedMinutes, type SessionPunch } from './sessions.js';
import type { AppPunchResponse, AppStatusResponse } from './types.js';
import type { WorkerToday } from './worker.types.js';

function punch(time: string, counted = true): SessionPunch {
  return { at: `2026-12-26T${time}:00+05:30`, time, counted };
}

describe('sessionsFromPunches (team-app-fixes R13.7, wave-3 contract 2.4)', () => {
  it('pairs the counted punches oldest first and leaves a trailing punch open', () => {
    const newestFirst = [punch('13:48'), punch('13:01'), punch('09:02')];
    expect(sessionsFromPunches(newestFirst)).toEqual([
      { in: '09:02', out: '13:01' },
      { in: '13:48', out: null },
    ]);
  });

  it('skips duplicates (counted: false) and punches without a time', () => {
    const punches: SessionPunch[] = [
      punch('09:02'),
      punch('09:04', false),
      { at: '2026-12-26T05:00:00Z', time: null, counted: true },
      punch('18:10'),
    ];
    expect(sessionsFromPunches(punches)).toEqual([{ in: '09:02', out: '18:10' }]);
  });

  it('reads a missing counted flag as counted', () => {
    expect(sessionsFromPunches([{ at: '2026-12-26T03:30:00Z', time: '09:00' }])).toEqual([
      { in: '09:00', out: null },
    ]);
  });

  it('answers [] for no punches', () => {
    expect(sessionsFromPunches([])).toEqual([]);
  });
});

describe('sessionsWorkedMinutes', () => {
  it('sums complete sessions only; an open session adds 0', () => {
    expect(
      sessionsWorkedMinutes([
        { in: '09:02', out: '13:01' },
        { in: '13:48', out: null },
      ]),
    ).toBe(239);
    expect(
      sessionsWorkedMinutes([
        { in: '09:00', out: '13:00' },
        { in: '13:45', out: '18:00' },
      ]),
    ).toBe(495);
  });

  it('is null when no session is complete', () => {
    expect(sessionsWorkedMinutes([])).toBeNull();
    expect(sessionsWorkedMinutes(null)).toBeNull();
    expect(sessionsWorkedMinutes([{ in: '09:00' }])).toBeNull();
    expect(sessionsWorkedMinutes([{ in: '10:00', out: '09:00' }])).toBeNull();
  });
});

describe('today shapes carry sessions (wave-3 contract 2.1–2.3)', () => {
  it('status, punch and worker today answers accept the contract examples', () => {
    const status: Pick<
      AppStatusResponse,
      'nextDirection' | 'todaySessions' | 'todayWorkedMinutes'
    > = {
      nextDirection: 'IN',
      todaySessions: [{ in: '09:02', out: '13:01' }],
      todayWorkedMinutes: 239,
    };
    const punched: Pick<AppPunchResponse, 'direction' | 'nextDirection' | 'todaySessions'> = {
      direction: 'IN',
      nextDirection: 'OUT',
      todaySessions: [
        { in: '09:02', out: '13:01' },
        { in: '13:48', out: null },
      ],
    };
    const today: WorkerToday = {
      date: '2026-12-26',
      in: '09:02',
      out: '13:01',
      nextDirection: 'OUT',
      sessions: punched.todaySessions,
      workedMinutes: 239,
    };
    expect(sessionsWorkedMinutes(status.todaySessions)).toBe(status.todayWorkedMinutes);
    expect(sessionsWorkedMinutes(today.sessions)).toBe(today.workedMinutes);
  });
});
