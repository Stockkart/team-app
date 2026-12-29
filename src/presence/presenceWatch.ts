/**
 * Whether the phone should be watching the shop circle right now (away-alerts L3.1), and the
 * circle. Pure: the screens and the background task pass what they know and get back one answer;
 * the Expo binding (`expoPresence.ts`) starts or stops the geofence to match.
 *
 * Watch exactly when: the shop's location settings (as last received) carry `awayAlerts`, the shop
 * point and radius are known, the person is checked in, and the phone has background location.
 */
import type { AppLocationSettings } from '@stockkart/attendance-protocol';

export interface ShopCircle {
  latitude: number;
  longitude: number;
  radiusMetres: number;
}

export interface WatchInput {
  location: AppLocationSettings | null | undefined;
  /** The next tap would check out (an open session). */
  checkedIn: boolean;
  backgroundGranted: boolean;
}

export type WatchDecision =
  | { watch: true; circle: ShopCircle }
  | { watch: false; reason: 'OFF' | 'NOT_CHECKED_IN' | 'NO_PERMISSION' };

/** The shop's default radius when the settings do not carry one (server default). */
export const DEFAULT_RADIUS_METRES = 100;

export function watchDecision(input: WatchInput): WatchDecision {
  const circle = shopCircle(input.location);
  if (!circle) {
    return { watch: false, reason: 'OFF' };
  }
  if (!input.checkedIn) {
    return { watch: false, reason: 'NOT_CHECKED_IN' };
  }
  if (!input.backgroundGranted) {
    return { watch: false, reason: 'NO_PERMISSION' };
  }
  return { watch: true, circle };
}

/** The circle to watch, or null when Away alerts are off for this person. */
export function shopCircle(location: AppLocationSettings | null | undefined): ShopCircle | null {
  if (!location?.awayAlerts || !location.locationCheck) {
    return null;
  }
  const { shopLat, shopLng } = location;
  if (typeof shopLat !== 'number' || typeof shopLng !== 'number') {
    return null;
  }
  return {
    latitude: shopLat,
    longitude: shopLng,
    radiusMetres: location.radiusMetres ?? DEFAULT_RADIUS_METRES,
  };
}
