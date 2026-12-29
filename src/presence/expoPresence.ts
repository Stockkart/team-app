/**
 * Away alerts on the phone (away-alerts L3): the OS geofence around the shop while the person is
 * checked in, bound to `expo-location` and `expo-task-manager`. Import from app code only; tests
 * drive the pure parts (`presenceWatch.ts`, `PresenceQueue.ts`, `PresenceSender.ts`).
 *
 * The task is defined at **module scope**, like the sync task in `queue/expoTriggers.ts`: when the
 * OS wakes the app headlessly to report a crossing, only module-level code has run, so the task
 * builds what it needs here (the queue on the same SQLite file, a device client with the stored
 * pairing) instead of reading the React tree's deps. It writes the event first, then sends what
 * is waiting; a failed send leaves it for the next crossing, the next sync or the next app open.
 *
 * Only the crossing, the phone time and a distance from the shop are sent, never coordinates
 * (L6.1). The device signature needs no fingerprint, so this works with the screen off.
 */
import { formatPhoneTime, type PresenceEvent } from '@stockkart/attendance-protocol';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Linking, Platform } from 'react-native';

import { AppClient } from '../api/appClient';
import { expoRandomUUID, expoSha256 } from '../api/expoCrypto';
import { API_URL } from '../config';
import { haversineMetres } from '../location/LocationReader';
import { lazyQueueDatabase } from '../queue/expoDb';
import { biometricSigner } from '../signer/nativeSigner';
import { PairingStore } from '../state/pairingStore';
import { PresenceQueue } from './PresenceQueue';
import { sendPresenceEvents } from './PresenceSender';
import { watchDecision, type ShopCircle, type WatchInput } from './presenceWatch';

/** The geofence task's name; one per app. */
export const PRESENCE_TASK = 'skat-away-alerts';

/** A position at most this old is used for the event's distance. */
const LAST_POSITION_MAX_AGE_MS = 2 * 60 * 1000;

let runtime: { queue: PresenceQueue; client: AppClient } | null = null;

/** The queue and a device client, built on first use (also in a headless run). */
function presenceRuntime(): { queue: PresenceQueue; client: AppClient } {
  if (!runtime) {
    const pairingStore = new PairingStore();
    runtime = {
      queue: new PresenceQueue(lazyQueueDatabase()),
      client: new AppClient({
        baseUrl: API_URL,
        signer: biometricSigner,
        pairingId: async () => (await pairingStore.load())?.pairingId ?? null,
        sha256: expoSha256,
        randomUUID: expoRandomUUID,
      }),
    };
  }
  return runtime;
}

interface GeofenceTaskData {
  eventType?: Location.GeofencingEventType;
  region?: Location.LocationRegion;
}

// Module scope on purpose: see the file comment.
TaskManager.defineTask<GeofenceTaskData>(PRESENCE_TASK, async ({ data, error }) => {
  if (error || !data?.eventType || !data.region) {
    return;
  }
  const kind = data.eventType === Location.GeofencingEventType.Exit ? 'LEFT' : 'RETURNED';
  try {
    const event = await eventFor(kind, data.region);
    const { queue, client } = presenceRuntime();
    await queue.add(event);
    await sendPresenceEvents(queue, client);
  } catch {
    // best effort: the event is on the phone or the next crossing reports the state
  }
});

async function eventFor(
  kind: PresenceEvent['kind'],
  region: Location.LocationRegion,
): Promise<PresenceEvent> {
  let distanceMetres: number | null = null;
  let accuracyMetres: number | null = null;
  let mock = false;
  try {
    const last = await Location.getLastKnownPositionAsync({ maxAge: LAST_POSITION_MAX_AGE_MS });
    if (last) {
      distanceMetres = Math.round(
        haversineMetres(
          region.latitude,
          region.longitude,
          last.coords.latitude,
          last.coords.longitude,
        ),
      );
      accuracyMetres =
        typeof last.coords.accuracy === 'number' ? Math.ceil(last.coords.accuracy) : null;
      mock = last.mocked === true;
    }
  } catch {
    // no position: the crossing alone is sent
  }
  return {
    eventId: expoRandomUUID().toLowerCase(),
    kind,
    phoneTime: formatPhoneTime(new Date()),
    distanceMetres,
    accuracyMetres,
    mock,
  };
}

/** What screens use; `deps.presence` in the app, a fake in tests. */
export interface PresenceControl {
  /** "Allow all the time" location is granted. */
  backgroundGranted(): Promise<boolean>;
  /** Asks for "Allow all the time" (after the foreground permission); true when granted. */
  requestBackground(): Promise<boolean>;
  /** Starts or stops the geofence to match `input`; never throws. */
  sync(input: Omit<WatchInput, 'backgroundGranted'>): Promise<void>;
  /** Stops watching and drops unsent events (sign-out, unpair). Never throws. */
  stop(): Promise<void>;
  /** Sends what is waiting (an app open, a sync). Never throws. */
  flush(): Promise<void>;
  /** The phone's location settings page (L1.2). */
  openLocationSettings(): Promise<void>;
}

export const expoPresence: PresenceControl = {
  async backgroundGranted() {
    try {
      return (await Location.getBackgroundPermissionsAsync()).granted;
    } catch {
      return false;
    }
  },

  async requestBackground() {
    try {
      const foreground = await Location.requestForegroundPermissionsAsync();
      if (!foreground.granted) {
        return false;
      }
      return (await Location.requestBackgroundPermissionsAsync()).granted;
    } catch {
      return false;
    }
  },

  async sync(input) {
    try {
      const decision = watchDecision({
        ...input,
        backgroundGranted: await this.backgroundGranted(),
      });
      if (decision.watch) {
        await start(decision.circle);
      } else {
        await stop();
      }
    } catch {
      // the next screen focus tries again
    }
  },

  async stop() {
    try {
      await stop();
      await presenceRuntime().queue.clear();
    } catch {
      // nothing to stop
    }
  },

  async flush() {
    try {
      const { queue, client } = presenceRuntime();
      await sendPresenceEvents(queue, client);
    } catch {
      // next time
    }
  },

  async openLocationSettings() {
    try {
      if (Platform.OS === 'android') {
        await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      } else {
        await Linking.openSettings();
      }
    } catch {
      await Linking.openSettings();
    }
  },
};

async function start(circle: ShopCircle): Promise<void> {
  // Calling it again with the same region replaces the running one, so a re-sync is harmless.
  await Location.startGeofencingAsync(PRESENCE_TASK, [
    {
      identifier: 'shop',
      latitude: circle.latitude,
      longitude: circle.longitude,
      radius: circle.radiusMetres,
      notifyOnEnter: true,
      notifyOnExit: true,
    },
  ]);
}

async function stop(): Promise<void> {
  if (await Location.hasStartedGeofencingAsync(PRESENCE_TASK)) {
    await Location.stopGeofencingAsync(PRESENCE_TASK);
  }
}
