/**
 * Properties of the range picker's arithmetic: whatever days are tapped, in any order, the range
 * keeps `from <= to`, and every month grid holds each of its days exactly once, in order, in
 * weeks of seven.
 *
 * **Validates: Requirements team-app-ux U3.2, U3.3**
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { monthGrid, tapDay, type RangePick } from './calendarGrid';

const day = fc
  .date({ min: new Date(Date.UTC(2020, 0, 1)), max: new Date(Date.UTC(2035, 11, 31)) })
  .filter((d) => !Number.isNaN(d.getTime()))
  .map((d) => d.toISOString().slice(0, 10));

describe('calendarGrid properties', () => {
  it('any sequence of taps keeps from <= to, and the last tap is an end of the range', () => {
    fc.assert(
      fc.property(day, fc.array(day, { minLength: 1, maxLength: 20 }), (start, taps) => {
        let pick: RangePick = { from: start, to: start, next: 'from' };
        for (const tapped of taps) {
          pick = tapDay(pick, tapped);
          expect(pick.from <= pick.to).toBe(true);
          expect([pick.from, pick.to]).toContain(tapped);
        }
      }),
    );
  });

  it('a month grid lists each day of the month once, in order, in full weeks', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2000, max: 2100 }), fc.integer({ min: 1, max: 12 }), (y, m) => {
        const month = `${y}-${String(m).padStart(2, '0')}`;
        const weeks = monthGrid(month);
        expect(weeks.length).toBeGreaterThanOrEqual(4);
        expect(weeks.length).toBeLessThanOrEqual(6);
        expect(weeks.every((w) => w.length === 7)).toBe(true);
        const days = weeks.flat().filter((d): d is string => d != null);
        const length = new Date(Date.UTC(y, m, 0)).getUTCDate();
        expect(days).toEqual(
          Array.from({ length }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
        );
        // Monday first: the first day sits in the column of its weekday.
        const column = weeks[0].indexOf(days[0]);
        expect(column).toBe((new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7);
      }),
    );
  });
});
