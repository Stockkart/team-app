/**
 * The Team tiles: the server's list, same order, unknown keys as the update tile, and the
 * permission check the screens use.
 *
 * **Validates: Requirements team-app-manager R1.2, R1.6**
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { TEAM_MODULE_KEYS } from '@stockkart/attendance-protocol';

import { TEAM_MODULES, teamCan, teamTilesFor } from './teamRegistry';

describe('teamTilesFor', () => {
  it('maps known keys and keeps unknown ones as the update tile, in server order, once each', () => {
    const tiles = teamTilesFor(['EMPLOYEES', 'LEAVE_CALENDAR', 'APPROVALS', 'EMPLOYEES']);
    expect(tiles.map((t) => `${t.kind}:${t.key}`)).toEqual([
      'module:EMPLOYEES',
      'update:LEAVE_CALENDAR',
      'module:APPROVALS',
    ]);
  });

  it('knows every protocol Team key and opens a Team route', () => {
    for (const key of TEAM_MODULE_KEYS) {
      expect(TEAM_MODULES[key].screen.startsWith('Team')).toBe(true);
    }
  });

  it('for any server list: one tile per distinct key, same order, known exactly when the protocol knows it', () => {
    const key = fc.oneof(
      fc.constantFrom(...TEAM_MODULE_KEYS),
      fc.constantFrom('toString', 'approvals', '', 'PAYROLL'),
      fc.string(),
    );
    fc.assert(
      fc.property(fc.array(key, { maxLength: 8 }), (list) => {
        const distinct = [...new Set(list)];
        const tiles = teamTilesFor(list);
        expect(tiles.map((t) => t.key)).toEqual(distinct);
        for (const tile of tiles) {
          expect(tile.kind === 'module').toBe(
            (TEAM_MODULE_KEYS as readonly string[]).includes(tile.key),
          );
        }
      }),
      { numRuns: 300 },
    );
  });
});

describe('teamCan', () => {
  it('reads the Team section; none means no', () => {
    expect(teamCan({ permissions: ['MARK_ATTENDANCE'] }, 'MARK_ATTENDANCE')).toBe(true);
    expect(teamCan({ permissions: ['VIEW_ATTENDANCE'] }, 'MARK_ATTENDANCE')).toBe(false);
    expect(teamCan(undefined, 'MARK_ATTENDANCE')).toBe(false);
  });
});
