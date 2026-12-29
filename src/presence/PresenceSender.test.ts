/**
 * Sending saved geofence events: batches until empty, keeps them when the server is out of reach,
 * drops a refused batch, empties the queue when the pairing is gone.
 *
 * **Validates: Requirements away-alerts L3.3**
 */
import { describe, expect, it, vi } from 'vitest';

import type { PresenceEventsRequest } from '@stockkart/attendance-protocol';

import { NotReachable, ServerRefusal } from '../api/transport';
import { MemoryDatabase } from '../queue/memoryDb';
import { PresenceQueue } from './PresenceQueue';
import { sendPresenceEvents } from './PresenceSender';

async function filled(n: number) {
  let clock = 0;
  const queue = new PresenceQueue(new MemoryDatabase(), () => clock++);
  for (let i = 0; i < n; i++) {
    await queue.add({ eventId: `e-${i}`, kind: 'LEFT', phoneTime: '2026-12-29T09:00:00Z' });
  }
  return queue;
}

describe('sendPresenceEvents', () => {
  it('sends in batches of 20 until nothing waits', async () => {
    const queue = await filled(45);
    const client = {
      postPresenceEvents: vi.fn(async (_request: PresenceEventsRequest) => ({
        stored: 1,
        duplicates: 0,
        ignored: 0,
      })),
    };
    expect(await sendPresenceEvents(queue, client)).toEqual({ sent: 45, waiting: 0 });
    expect(client.postPresenceEvents.mock.calls.map(([r]) => r.events.length)).toEqual([20, 20, 5]);
  });

  it('keeps everything when the server cannot be reached', async () => {
    const queue = await filled(3);
    const client = {
      postPresenceEvents: vi.fn(async () => Promise.reject(new NotReachable('TIMEOUT'))),
    };
    expect(await sendPresenceEvents(queue, client)).toEqual({ sent: 0, waiting: 3 });
  });

  it('drops a refused batch so it cannot block the rest', async () => {
    const queue = await filled(25);
    const client = {
      postPresenceEvents: vi
        .fn()
        .mockRejectedValueOnce(new ServerRefusal(400, 'The events sent are not valid'))
        .mockResolvedValue({ stored: 5, duplicates: 0, ignored: 0 }),
    };
    expect(await sendPresenceEvents(queue, client)).toEqual({ sent: 5, waiting: 0 });
  });

  it('empties the queue when the phone is no longer paired', async () => {
    const queue = await filled(4);
    const client = {
      postPresenceEvents: vi.fn(async () =>
        Promise.reject(new ServerRefusal(403, 'This phone is no longer paired. Ask your manager.')),
      ),
    };
    expect(await sendPresenceEvents(queue, client)).toEqual({ sent: 0, waiting: 0 });
  });
});
