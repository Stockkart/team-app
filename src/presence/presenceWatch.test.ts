/**
 * When the phone watches the shop circle: Away alerts on for this person, the shop point known,
 * checked in, and "Allow all the time" granted.
 *
 * **Validates: Requirements away-alerts L3.1, L3.2**
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { AppLocationSettings } from '@stockkart/attendance-protocol';

import { DEFAULT_RADIUS_METRES, shopCircle, watchDecision } from './presenceWatch';

const ON: AppLocationSettings = {
  locationCheck: true,
  shopLat: 12.97,
  shopLng: 77.59,
  radiusMetres: 150,
  outsideAction: 'BLOCK',
  awayAlerts: { awayAfterMinutes: 10 },
};

describe('watchDecision', () => {
  it('watches the shop circle while checked in with the permission', () => {
    expect(watchDecision({ location: ON, checkedIn: true, backgroundGranted: true })).toEqual({
      watch: true,
      circle: { latitude: 12.97, longitude: 77.59, radiusMetres: 150 },
    });
  });

  it('says why it does not watch', () => {
    expect(
      watchDecision({
        location: { ...ON, awayAlerts: null },
        checkedIn: true,
        backgroundGranted: true,
      }),
    ).toEqual({ watch: false, reason: 'OFF' });
    expect(watchDecision({ location: ON, checkedIn: false, backgroundGranted: true })).toEqual({
      watch: false,
      reason: 'NOT_CHECKED_IN',
    });
    expect(watchDecision({ location: ON, checkedIn: true, backgroundGranted: false })).toEqual({
      watch: false,
      reason: 'NO_PERMISSION',
    });
    expect(watchDecision({ location: null, checkedIn: true, backgroundGranted: true })).toEqual({
      watch: false,
      reason: 'OFF',
    });
  });

  it('uses the default radius and needs the location check and the shop point', () => {
    expect(shopCircle({ ...ON, radiusMetres: null })?.radiusMetres).toBe(DEFAULT_RADIUS_METRES);
    expect(shopCircle({ ...ON, locationCheck: false })).toBeNull();
    expect(shopCircle({ ...ON, shopLat: null })).toBeNull();
  });

  it('never watches unless all four hold', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        (away, check, inside, granted) => {
          const d = watchDecision({
            location: {
              ...ON,
              locationCheck: check,
              awayAlerts: away ? { awayAfterMinutes: 10 } : null,
            },
            checkedIn: inside,
            backgroundGranted: granted,
          });
          expect(d.watch).toBe(away && check && inside && granted);
        },
      ),
    );
  });
});
