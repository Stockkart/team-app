/**
 * Team today's grouping: sessions, In now / Not in / On leave / Check-out missing, the totals,
 * and the hand-mark session check.
 *
 * **Validates: Requirements team-app-manager R3.1, R3.2, R4.1**
 */
import { describe, expect, it } from 'vitest';

import {
  awayText,
  cleanSessions,
  isClockTime,
  isIn,
  isNotIn,
  matches,
  sessionsOf,
  sessionsText,
  todayCounts,
  workedText,
} from './today';
import type { TeamDayRow } from './types';

function row(extra: Partial<TeamDayRow>): TeamDayRow {
  return {
    employeeId: 'e1',
    code: 'EMP-001',
    name: 'Ravi',
    date: '2026-12-27',
    status: 'UNMARKED',
    halfDayLeave: false,
    late: false,
    locked: false,
    ...extra,
  };
}

const inNow = row({
  employeeId: 'a',
  status: 'PRESENT',
  sessions: [{ in: '09:00', out: '13:05' }, { in: '14:00' }],
});
const out = row({ employeeId: 'b', status: 'PRESENT', sessions: [{ in: '09:00', out: '18:00' }] });
const notIn = row({ employeeId: 'c' });
const onLeave = row({ employeeId: 'd', status: 'LEAVE' });
const missing = row({
  employeeId: 'e',
  status: 'PRESENT',
  sessions: [{ in: '18:30' }],
  missingCheckOut: true,
});

describe('sessionsOf', () => {
  it('reads the mark, else the app punches, else the one in/out pair', () => {
    expect(sessionsOf(inNow)).toHaveLength(2);
    expect(sessionsOf(row({ punchSessions: [{ in: '10:00', out: '11:00' }] }))).toEqual([
      { in: '10:00', out: '11:00' },
    ]);
    expect(sessionsOf(row({ inTime: '09:00', outTime: '17:00' }))).toEqual([
      { in: '09:00', out: '17:00' },
    ]);
    expect(sessionsOf(notIn)).toEqual([]);
  });
});

describe('groups', () => {
  it('In now is an open last session that is not a missing check-out', () => {
    expect(isIn(inNow)).toBe(true);
    expect(isIn(out)).toBe(false);
    expect(isIn(missing)).toBe(false);
  });

  it('Not in is an unmarked day with no punch', () => {
    expect(isNotIn(notIn)).toBe(true);
    expect(isNotIn(row({ punchSessions: [{ in: '09:00' }] }))).toBe(false);
    expect(isNotIn(onLeave)).toBe(false);
  });

  it('counts each pill', () => {
    expect(todayCounts([inNow, out, notIn, onLeave, missing])).toEqual({
      ALL: 5,
      IN: 1,
      NOT_IN: 1,
      LEAVE: 1,
      MISSING: 1,
    });
    expect(matches(row({ halfDayLeave: true, status: 'PRESENT' }), 'LEAVE')).toBe(true);
  });
});

describe('text', () => {
  it('writes sessions and hours', () => {
    expect(sessionsText(inNow.sessions ?? [])).toBe('09:00–13:05, 14:00–');
    expect(workedText(370)).toBe('6 h 10 m');
    expect(workedText(480)).toBe('8 h');
    expect(workedText(45)).toBe('45 m');
    expect(workedText(0)).toBeNull();
    expect(workedText(null)).toBeNull();
  });
});

describe('cleanSessions', () => {
  it('keeps times in order with only the last open', () => {
    expect(
      cleanSessions([
        { in: '09:00', out: '13:00' },
        { in: '14:00', out: '' },
      ]),
    ).toEqual([{ in: '09:00', out: '13:00' }, { in: '14:00' }]);
    expect(cleanSessions([{ in: '', out: '' }])).toEqual([]);
  });

  it('refuses bad times, out before in, overlaps and an open session in the middle', () => {
    expect(cleanSessions([{ in: '9:00', out: '' }])).toBeNull();
    expect(cleanSessions([{ in: '10:00', out: '09:00' }])).toBeNull();
    expect(
      cleanSessions([
        { in: '09:00', out: '13:00' },
        { in: '12:00', out: '14:00' },
      ]),
    ).toBeNull();
    expect(
      cleanSessions([
        { in: '09:00', out: '' },
        { in: '14:00', out: '15:00' },
      ]),
    ).toBeNull();
  });

  it('isClockTime accepts 00:00–23:59 only', () => {
    expect(isClockTime('00:00')).toBe(true);
    expect(isClockTime('23:59')).toBe(true);
    expect(isClockTime('24:00')).toBe(false);
    expect(isClockTime('7:30')).toBe(false);
  });
});

describe('awayText', () => {
  it('lists the counted away stretches; an open one has no end', () => {
    expect(
      awayText(row({ awaySessions: [{ from: '14:05', to: '14:30' }, { from: '16:10' }] })),
    ).toBe('14:05–14:30, 16:10–');
    expect(awayText(row({}))).toBe('');
  });
});
