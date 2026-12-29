/**
 * Sends the waiting geofence events (away-alerts L3.3), oldest first, one request of up to 20 at a
 * time, until none is left or the server cannot be reached. A batch the server answered is
 * removed (stored, duplicate and ignored alike). A refusal of the batch itself (a bad request)
 * removes it too, so one bad event cannot block the rest; "not paired" empties the queue, because
 * the events belong to a pairing that no longer exists. Not reachable keeps everything for the
 * next try. Never throws.
 */
import type { PresenceEventsRequest, PresenceEventsResponse } from '@stockkart/attendance-protocol';

import { isNotReachable, isServerRefusal, NoPairing } from '../api/appClient';
import type { PresenceQueue } from './PresenceQueue';

export interface PresenceClient {
  postPresenceEvents(request: PresenceEventsRequest): Promise<PresenceEventsResponse>;
}

export interface SendResult {
  sent: number;
  /** Events still on the phone. */
  waiting: number;
}

/** At most this many requests per run, so a long backlog never keeps the phone busy. */
export const MAX_BATCHES_PER_RUN = 10;

export async function sendPresenceEvents(
  queue: Pick<PresenceQueue, 'oldest' | 'remove' | 'clear' | 'count'>,
  client: PresenceClient,
): Promise<SendResult> {
  let sent = 0;
  try {
    for (let batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
      const events = await queue.oldest();
      if (events.length === 0) {
        break;
      }
      try {
        await client.postPresenceEvents({ events });
        sent += events.length;
      } catch (error) {
        if (error instanceof NoPairing || (isServerRefusal(error) && error.notPaired)) {
          await queue.clear();
          break;
        }
        if (isNotReachable(error) || !isServerRefusal(error) || error.status === 429) {
          break;
        }
        // any other refusal is about this batch; drop it rather than retry it forever
      }
      await queue.remove(events.map((e) => e.eventId));
    }
    return { sent, waiting: await queue.count() };
  } catch {
    return { sent, waiting: -1 };
  }
}
