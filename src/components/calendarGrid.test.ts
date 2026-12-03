import { describe, expect, it } from 'vitest';

import { addMonths, daysInRange, monthGrid, placeOf, tapDay } from './calendarGrid';

describe('calendarGrid (team-app-ux U3)', () => {
  it('lays a month out in Monday-first weeks of seven, blanks outside the month', () => {
    // 1 Dec 2026 is a Tuesday; 31 Dec a Thursday.
    const weeks = monthGrid('2026-12');
    expect(weeks).toHaveLength(5);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
    expect(weeks[0]).toEqual([
      null,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(weeks[4].slice(0, 4)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
    expect(weeks[4].slice(4)).toEqual([null, null, null]);
    // February: 28 days in 2027, 29 in the leap year 2028.
    expect(monthGrid('2027-02').flat().filter(Boolean)).toHaveLength(28);
    expect(monthGrid('2028-02').flat().filter(Boolean)).toHaveLength(29);
  });

  it('steps months across years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-05', -17)).toBe('2024-12');
  });

  it('counts the days of a range, both ends included', () => {
    expect(daysInRange('2026-12-08', '2026-12-08')).toBe(1);
    expect(daysInRange('2026-12-30', '2027-01-02')).toBe(4);
  });

  it('picks a range in two taps, and starts over when the second is before the first', () => {
    const start = { from: '2026-12-08', to: '2026-12-08', next: 'from' as const };
    const one = tapDay(start, '2026-12-12');
    expect(one).toEqual({ from: '2026-12-12', to: '2026-12-12', next: 'to' });
    expect(tapDay(one, '2026-12-14')).toEqual({
      from: '2026-12-12',
      to: '2026-12-14',
      next: 'from',
    });
    expect(tapDay(one, '2026-12-12')).toEqual({
      from: '2026-12-12',
      to: '2026-12-12',
      next: 'from',
    });
    expect(tapDay(one, '2026-12-10')).toEqual({ from: '2026-12-10', to: '2026-12-10', next: 'to' });
  });

  it('places a day in the range for drawing', () => {
    expect(placeOf('2026-12-08', '2026-12-08', '2026-12-08')).toBe('single');
    expect(placeOf('2026-12-08', '2026-12-08', '2026-12-10')).toBe('start');
    expect(placeOf('2026-12-09', '2026-12-08', '2026-12-10')).toBe('inside');
    expect(placeOf('2026-12-10', '2026-12-08', '2026-12-10')).toBe('end');
    expect(placeOf('2026-12-11', '2026-12-08', '2026-12-10')).toBe('outside');
  });
});
