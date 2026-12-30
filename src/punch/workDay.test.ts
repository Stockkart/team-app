// Feature: employee-shifts S6.3, S6.7. The client half of the server's WorkDates: a night shift's
// work date on the next morning, and its times read across midnight.
import { describe, expect, it } from 'vitest';

import { isCurrentWorkDay, nightCutoffOf, workDayMinutes, workedMinutesOf } from './workDay';

const at = (date: string, time: string) => Date.parse(`${date}T${time}:00+05:30`);

describe('isCurrentWorkDay', () => {
  it('the phone date is always the work day', () => {
    expect(isCurrentWorkDay('2026-12-30', null, at('2026-12-30', '09:00'))).toBe(true);
    expect(isCurrentWorkDay('2026-12-30', '14:00', at('2026-12-30', '23:59'))).toBe(true);
  });

  it('the day before counts on the next morning only before the cutoff', () => {
    expect(isCurrentWorkDay('2026-12-30', '14:00', at('2026-12-31', '02:00'))).toBe(true);
    expect(isCurrentWorkDay('2026-12-30', '14:00', at('2026-12-31', '13:59'))).toBe(true);
    expect(isCurrentWorkDay('2026-12-30', '14:00', at('2026-12-31', '14:00'))).toBe(false);
    expect(isCurrentWorkDay('2026-12-30', '14:00', at('2027-01-01', '02:00'))).toBe(false);
  });

  it('without a cutoff (same-day hours, an older server) only the phone date counts', () => {
    expect(isCurrentWorkDay('2026-12-30', null, at('2026-12-31', '02:00'))).toBe(false);
    expect(isCurrentWorkDay('2026-12-30', undefined, at('2026-12-31', '02:00'))).toBe(false);
    expect(isCurrentWorkDay(null, '14:00', at('2026-12-31', '02:00'))).toBe(false);
  });
});

describe('workDayMinutes', () => {
  it('reads every time on the day itself without a cutoff', () => {
    expect(workDayMinutes(['22:00', '06:00'], null)).toEqual([1320, 360]);
  });

  it('moves a time before the cutoff, or earlier than the one before, to the next morning', () => {
    expect(workDayMinutes(['22:00', '06:00'], '14:00')).toEqual([1320, 1800]);
    expect(workDayMinutes(['00:30', '06:00'], '14:00')).toEqual([1470, 1800]);
    expect(workDayMinutes(['22:00', '', '23:50'], '14:00')).toEqual([1320, null, 1430]);
  });
});

describe('workedMinutesOf', () => {
  it('counts a night session across midnight', () => {
    expect(workedMinutesOf([{ in: '22:05', out: '06:10' }], '14:00')).toBe(485);
    expect(
      workedMinutesOf(
        [
          { in: '22:00', out: '23:50' },
          { in: '00:40', out: null },
        ],
        '14:00',
      ),
    ).toBe(110);
  });

  it('is the protocol sum without a cutoff', () => {
    expect(workedMinutesOf([{ in: '09:00', out: '13:00' }], null)).toBe(240);
    expect(workedMinutesOf([{ in: '22:05', out: '06:10' }], null)).toBeNull();
    expect(workedMinutesOf([], '14:00')).toBeNull();
  });
});

describe('nightCutoffOf', () => {
  it('finds the day among the worker state night days', () => {
    const days = [{ date: '2026-12-30', nextMorningBefore: '14:00' }];
    expect(nightCutoffOf(days, '2026-12-30')).toBe('14:00');
    expect(nightCutoffOf(days, '2026-12-29')).toBeNull();
    expect(nightCutoffOf(undefined, '2026-12-30')).toBeNull();
  });
});
