import { describe, expect, it } from 'vitest';

import type { AppStatusResponse } from '@stockkart/attendance-protocol';

import type { PunchResult } from './PunchFlow';
import {
  biometricChipFor,
  clockText,
  formatDuration,
  locationCheckOf,
  locationChipFor,
  punchTone,
  statusLineFor,
  todaySessionsOf,
  todayWorkedOf,
} from './punchScreen';

/** 2025-04-03 09:12:07 IST = 03:42:07 UTC. */
const NOW = Date.UTC(2025, 3, 3, 3, 42, 7);

const ME: AppStatusResponse = {
  employeeName: 'Ravi Kumar',
  shopName: 'Sharma Stores',
  today: '2025-04-03',
  biometricApp: true,
  canPunch: true,
  reason: null,
  nextDirection: 'IN',
  todayIn: null,
  todayOut: null,
  location: { locationCheck: false },
  consent: { latestVersion: 1, reconsentRequired: false, agreedVersion: 1 },
};

const NO_QUEUE = { waiting: 0 };

/** After the first check-out (two counted punches): the next punch is a check-in again. */
const FIRST_SESSION_CLOSED: Partial<AppStatusResponse> = {
  todayIn: '09:02',
  todayOut: '13:01',
  todaySessions: [{ in: '09:02', out: '13:01' }],
  todayWorkedMinutes: 239,
  nextDirection: 'IN',
};

/** Back from lunch (three counted punches): checked in again, the next punch is a check-out. */
const SECOND_SESSION_OPEN: Partial<AppStatusResponse> = {
  todayIn: '09:02',
  todayOut: '13:01',
  todaySessions: [
    { in: '09:02', out: '13:01' },
    { in: '13:48', out: null },
  ],
  todayWorkedMinutes: 239,
  nextDirection: 'OUT',
};

describe('statusLineFor (R7.11, team-app-fixes R13.1)', () => {
  it('"Not checked in yet" without a session, without a status, or for another day', () => {
    expect(statusLineFor(ME, NO_QUEUE, NOW)).toBe('Not checked in yet');
    expect(statusLineFor({ ...ME, todaySessions: [] }, NO_QUEUE, NOW)).toBe('Not checked in yet');
    expect(statusLineFor(null, NO_QUEUE, NOW)).toBe('Not checked in yet');
    expect(
      statusLineFor(
        {
          ...ME,
          today: '2025-04-02',
          todayIn: '09:12',
          todaySessions: [{ in: '09:12', out: null }],
          nextDirection: 'OUT',
        },
        NO_QUEUE,
        NOW,
      ),
    ).toBe('Not checked in yet');
  });

  it('"In since …" while checked in (next is OUT): the newest session\u2019s check-in', () => {
    expect(
      statusLineFor(
        {
          ...ME,
          todayIn: '09:02',
          todaySessions: [{ in: '09:02', out: null }],
          nextDirection: 'OUT',
        },
        NO_QUEUE,
        NOW,
      ),
    ).toBe('In since 09:02');
    expect(statusLineFor({ ...ME, ...SECOND_SESSION_OPEN }, NO_QUEUE, NOW)).toBe('In since 13:48');
  });

  it('"Out since 13:01 · worked 3 h 59 m" after a check-out (next is IN again): the server\u2019s total', () => {
    expect(statusLineFor({ ...ME, ...FIRST_SESSION_CLOSED }, NO_QUEUE, NOW)).toBe(
      'Out since 13:01 · worked 3 h 59 m',
    );
    // The server's worked minutes win (the break rule may have taken some off).
    expect(
      statusLineFor(
        {
          ...ME,
          todayIn: '09:00',
          todayOut: '18:00',
          todaySessions: [{ in: '09:00', out: '18:00' }],
          todayWorkedMinutes: 495,
          nextDirection: 'IN',
        },
        NO_QUEUE,
        NOW,
      ),
    ).toBe('Out since 18:00 · worked 8 h 15 m');
  });

  it('follows nextDirection, not the times: an old server\u2019s OUT after a check-out still reads "In since"', () => {
    expect(
      statusLineFor(
        { ...ME, todayIn: '09:12', todayOut: '17:17', nextDirection: 'OUT' },
        NO_QUEUE,
        NOW,
      ),
    ).toBe('In since 09:12');
    expect(
      statusLineFor(
        { ...ME, todayIn: '09:12', todayOut: '17:17', nextDirection: 'IN' },
        NO_QUEUE,
        NOW,
      ),
    ).toBe('Out since 17:17 · worked 8 h 05 m');
  });

  it('the waiting count takes the line while punches wait (HR-module R6.16 text)', () => {
    expect(statusLineFor({ ...ME, todayIn: '09:12' }, { waiting: 1 }, NOW)).toBe(
      '1 punch waiting to be sent',
    );
    expect(statusLineFor(null, { waiting: 2 }, NOW)).toBe('2 punches waiting to be sent');
  });
});

// employee-shifts S6.3, S6.7: a night shift's day is the server's work date, not the phone's date
describe('statusLineFor and todayWorkedOf on a night shift', () => {
  /** Checked in 22:05 on 2 Apr; the server's work date at 02:00 on 3 Apr is still the 2nd. */
  const NIGHT: AppStatusResponse = {
    ...ME,
    today: '2025-04-02',
    nextDirection: 'OUT',
    todayIn: '22:05',
    todaySessions: [{ in: '22:05', out: null }],
    nextMorningBefore: '14:00',
  };
  const at = (time: string) => Date.parse(`2025-04-03T${time}:00+05:30`);

  it('shows the work date\u2019s line on the next morning until the cutoff', () => {
    expect(statusLineFor(NIGHT, NO_QUEUE, at('02:00'))).toBe('In since 22:05');
    expect(statusLineFor(NIGHT, NO_QUEUE, at('14:00'))).toBe('Not checked in yet');
    // an older server: no cutoff, the phone's date decides as before
    expect(statusLineFor({ ...NIGHT, nextMorningBefore: undefined }, NO_QUEUE, at('02:00'))).toBe(
      'Not checked in yet',
    );
  });

  it('counts a check-out on the next morning: the server\u2019s minutes, else across midnight', () => {
    const done: AppStatusResponse = {
      ...NIGHT,
      nextDirection: 'IN',
      todayOut: '06:10',
      todaySessions: [{ in: '22:05', out: '06:10' }],
      todayWorkedMinutes: 485,
    };
    expect(statusLineFor(done, NO_QUEUE, at('06:15'))).toBe(
      'Out since 06:10 \u00b7 worked 8 h 05 m',
    );
    expect(todayWorkedOf({ ...done, todayWorkedMinutes: undefined })).toBe(485);
    // without a cutoff (an older server) an out earlier than the in is not counted, as before
    expect(
      todayWorkedOf({ ...done, todayWorkedMinutes: undefined, nextMorningBefore: undefined }),
    ).toBeNull();
  });
});

describe('todaySessionsOf and todayWorkedOf (team-app-fixes R13.7)', () => {
  it('reads the server\u2019s sessions, every one of them, oldest first', () => {
    expect(todaySessionsOf(null)).toEqual([]);
    expect(todaySessionsOf(ME)).toEqual([]);
    expect(todaySessionsOf({ ...ME, ...SECOND_SESSION_OPEN })).toEqual([
      { in: '09:02', out: '13:01' },
      { in: '13:48', out: null },
    ]);
  });

  it('reads an older server without todaySessions as one session [todayIn, todayOut]', () => {
    expect(todaySessionsOf({ ...ME, todayIn: '09:12', nextDirection: 'OUT' })).toEqual([
      { in: '09:12', out: null },
    ]);
    expect(todaySessionsOf({ ...ME, todayIn: '09:12', todayOut: '18:05' })).toEqual([
      { in: '09:12', out: '18:05' },
    ]);
  });

  it('worked: the server\u2019s minutes, else Σ complete sessions, null without one', () => {
    expect(todayWorkedOf({ ...ME, ...SECOND_SESSION_OPEN })).toBe(239);
    expect(todayWorkedOf({ ...ME, ...SECOND_SESSION_OPEN, todayWorkedMinutes: undefined })).toBe(
      239,
    );
    expect(todayWorkedOf({ ...ME, todayIn: '09:12', todayOut: '17:17' })).toBe(485);
    expect(todayWorkedOf({ ...ME, todaySessions: [{ in: '09:02', out: null }] })).toBeNull();
    expect(todayWorkedOf(null)).toBeNull();
  });

  it('formats a duration as "{h} h {mm} m"', () => {
    expect(formatDuration(485)).toBe('8 h 05 m');
    expect(formatDuration(0)).toBe('0 h 00 m');
    expect(formatDuration(61.9)).toBe('1 h 01 m');
    expect(formatDuration(-5)).toBe('0 h 00 m');
  });
});

describe('clockText (R7.11, R12.7)', () => {
  it('is HH:mm:ss in Asia/Kolkata, HH:mm under reduce motion', () => {
    expect(clockText(NOW, false)).toBe('09:12:07');
    expect(clockText(NOW, true)).toBe('09:12');
    // 18:30 UTC = 00:00 IST the next day: hours wrap and pad.
    expect(clockText(Date.UTC(2025, 3, 3, 18, 30, 0), false)).toBe('00:00:00');
  });
});

describe('punchTone (R7.10)', () => {
  it('is success for IN, danger for OUT, muted when not enabled', () => {
    expect(punchTone('IN', true)).toBe('success');
    expect(punchTone('OUT', true)).toBe('danger');
    expect(punchTone('IN', false)).toBe('muted');
    expect(punchTone('OUT', false)).toBe('muted');
  });
});

describe('the chips (R7.12)', () => {
  it('location: off without a check, else inside / outside / checking', () => {
    expect(locationChipFor(null, null).text).toBe('Location off');
    expect(locationChipFor({ locationCheck: false }, 'inside').text).toBe('Location off');
    expect(locationChipFor({ locationCheck: true }, null)).toMatchObject({
      text: 'Checking…',
      tone: 'neutral',
      accessibilityLabel: 'Location: Checking…',
    });
    expect(locationChipFor({ locationCheck: true }, 'inside')).toMatchObject({
      text: 'Inside shop',
      tone: 'success',
      icon: 'check',
    });
    expect(locationChipFor({ locationCheck: true }, 'outside')).toMatchObject({
      text: 'Outside shop',
      tone: 'warning',
      icon: 'warning',
    });
  });

  it('biometric: ready only with a pairing and a strong biometric enrolled', () => {
    expect(biometricChipFor({ paired: true, capability: 'STRONG_BIOMETRIC_READY' })).toMatchObject({
      text: 'Fingerprint ready',
      tone: 'success',
      icon: 'fingerprint',
      accessibilityLabel: 'Biometric: Fingerprint ready',
    });
    expect(biometricChipFor({ paired: false, capability: 'STRONG_BIOMETRIC_READY' }).text).toBe(
      'Not set up',
    );
    expect(
      biometricChipFor({ paired: true, capability: 'NO_STRONG_BIOMETRIC_ENROLLED' }).text,
    ).toBe('Not set up');
    expect(biometricChipFor({ paired: true, capability: null }).text).toBe('Not set up');
  });

  it('locationCheckOf reads the newest punch result and says nothing when it cannot tell', () => {
    const stored = (flags: Array<'OUTSIDE_SHOP' | 'NO_LOCATION'>): PunchResult => ({
      kind: 'stored',
      lines: ['Checked in at 09:12'],
      response: {
        outcome: 'STORED',
        direction: 'IN',
        at: '2025-04-03T03:42:08Z',
        atLocal: '09:12',
        flags,
        duplicate: false,
        todayIn: '09:12',
        todayOut: null,
        nextDirection: 'OUT',
      },
    });
    expect(locationCheckOf(stored([]), 100)).toBe('inside');
    expect(locationCheckOf(stored(['OUTSIDE_SHOP']), 100)).toBe('outside');
    expect(locationCheckOf(stored(['NO_LOCATION']), 100)).toBeNull();

    const queued = (locationChecked: boolean, distanceMetres: number | null): PunchResult => ({
      kind: 'queued',
      message: 'saved',
      signedOnline: false,
      punch: {
        punchId: 'p',
        request: {
          pairingId: 'a',
          shopId: 's',
          employeeId: 'e',
          punchId: 'p',
          phoneTime: '2025-04-03T03:42:07Z',
          offline: true,
          locationChecked,
          distanceMetres,
          accuracyMetres: distanceMetres === null ? null : 10,
          mock: false,
          signature: 'sig',
        },
        phoneTime: '2025-04-03T03:42:07Z',
        directionGuess: 'IN',
        state: 'WAITING',
        refusalMessage: null,
        attempts: 0,
        nextAttemptAt: 0,
        createdAt: 0,
      },
    });
    expect(locationCheckOf(queued(true, 40), 100)).toBe('inside');
    expect(locationCheckOf(queued(true, 140), 100)).toBe('outside');
    expect(locationCheckOf(queued(true, 40), null)).toBeNull();
    expect(locationCheckOf(queued(false, null), 100)).toBeNull();
    expect(locationCheckOf({ kind: 'refused', message: 'no', code: 'HR_APP_OFF' }, 100)).toBeNull();
  });
});
