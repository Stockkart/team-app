import { describe, expect, it } from 'vitest';

import { statusLine } from './statusLine';

describe('statusLine (R6.5)', () => {
  it('"Not checked in" without a first punch, whatever `out` says', () => {
    expect(statusLine(undefined)).toBe('Not checked in');
    expect(statusLine(null)).toBe('Not checked in');
    expect(statusLine({})).toBe('Not checked in');
    expect(statusLine({ in: null, out: null })).toBe('Not checked in');
    expect(statusLine({ in: '', out: '18:05' })).toBe('Not checked in');
  });

  it('"Checked in HH:mm" with a first punch only', () => {
    expect(statusLine({ in: '09:12' })).toBe('Checked in 09:12');
    expect(statusLine({ in: '09:12', out: null })).toBe('Checked in 09:12');
    expect(statusLine({ in: '09:12', out: '' })).toBe('Checked in 09:12');
  });

  it('"Checked in HH:mm · out HH:mm" with both', () => {
    expect(statusLine({ in: '09:12', out: '18:05' })).toBe('Checked in 09:12 · out 18:05');
  });

  it('"In since HH:mm" when checked in again after a check-out (team-app-fixes R13)', () => {
    const sessions = [
      { in: '09:02', out: '13:01' },
      { in: '13:48', out: null },
    ];
    expect(statusLine({ in: '09:02', out: '13:01', nextDirection: 'OUT', sessions })).toBe(
      'In since 13:48',
    );
  });

  it('keeps the first-session lines and the older server (no `sessions`) as they were', () => {
    expect(
      statusLine({ in: '09:02', nextDirection: 'OUT', sessions: [{ in: '09:02', out: null }] }),
    ).toBe('Checked in 09:02');
    expect(
      statusLine({
        in: '09:02',
        out: '18:00',
        nextDirection: 'IN',
        sessions: [
          { in: '09:02', out: '13:01' },
          { in: '13:48', out: '18:00' },
        ],
      }),
    ).toBe('Checked in 09:02 · out 18:00');
    // An older server: OUT all day after the first punch, no sessions.
    expect(statusLine({ in: '09:02', out: '13:01', nextDirection: 'OUT' })).toBe(
      'Checked in 09:02 · out 13:01',
    );
  });
});
