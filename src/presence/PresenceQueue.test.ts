/**
 * The phone's store of geofence events: oldest first, a request's worth at a time, removed once
 * the server answered, capped so a long offline spell cannot grow without end.
 *
 * **Validates: Requirements away-alerts L3.3, L6.1**
 */
import { describe, expect, it } from 'vitest';

import { MemoryDatabase } from '../queue/memoryDb';
import { MAX_KEPT_EVENTS, PresenceQueue } from './PresenceQueue';

function event(n: number, kind: 'LEFT' | 'RETURNED' = 'LEFT') {
  return {
    eventId: `e-${n}`,
    kind,
    phoneTime: `2026-12-29T09:${String(n % 60).padStart(2, '0')}:00Z`,
  };
}

describe('PresenceQueue', () => {
  it('keeps events oldest first and hands out at most 20', async () => {
    let clock = 1000;
    const queue = new PresenceQueue(new MemoryDatabase(), () => clock++);
    for (let i = 0; i < 25; i++) {
      await queue.add(event(i, i % 2 ? 'RETURNED' : 'LEFT'));
    }
    const first = await queue.oldest();
    expect(first).toHaveLength(20);
    expect(first[0]).toEqual({
      eventId: 'e-0',
      kind: 'LEFT',
      phoneTime: '2026-12-29T09:00:00Z',
      distanceMetres: null,
      accuracyMetres: null,
      mock: false,
    });
    await queue.remove(first.map((e) => e.eventId));
    expect((await queue.oldest()).map((e) => e.eventId)).toEqual([
      'e-20',
      'e-21',
      'e-22',
      'e-23',
      'e-24',
    ]);
  });

  it('keeps a distance and the mock mark, and nothing about where the phone was', async () => {
    const queue = new PresenceQueue(new MemoryDatabase());
    await queue.add({ ...event(1), distanceMetres: 240, accuracyMetres: 18, mock: true });
    const [saved] = await queue.oldest();
    expect(saved).toEqual({ ...event(1), distanceMetres: 240, accuracyMetres: 18, mock: true });
    expect(Object.keys(saved).sort()).toEqual([
      'accuracyMetres',
      'distanceMetres',
      'eventId',
      'kind',
      'mock',
      'phoneTime',
    ]);
  });

  it(`drops the oldest beyond ${MAX_KEPT_EVENTS}`, async () => {
    let clock = 0;
    const queue = new PresenceQueue(new MemoryDatabase(), () => clock++);
    for (let i = 0; i < MAX_KEPT_EVENTS + 3; i++) {
      await queue.add(event(i));
    }
    expect(await queue.count()).toBe(MAX_KEPT_EVENTS);
    expect((await queue.oldest(1))[0].eventId).toBe('e-3');
    await queue.clear();
    expect(await queue.count()).toBe(0);
  });
});
