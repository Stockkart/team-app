/**
 * The unread-notice count Home's Notices badge reads and the Notices screen lowers.
 *
 * **Validates: Requirements team-app-fixes R3**
 */
import { describe, expect, it, vi } from 'vitest';

import { UnreadNotices, unreadNoticeCount } from './UnreadNotices';

describe('UnreadNotices', () => {
  it('is null until counted, counts the unread notices and tells its listeners', () => {
    const store = new UnreadNotices();
    const listener = vi.fn();
    const stop = store.subscribe(listener);
    expect(store.get()).toBeNull();

    store.setFrom([{ read: false }, { read: true }, { read: false }]);
    expect(store.get()).toBe(2);
    store.set(-3);
    expect(store.get()).toBe(0);
    expect(listener.mock.calls.map(([n]) => n)).toEqual([2, 0]);

    stop();
    store.set(5);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('forgets the count on log out', () => {
    const store = new UnreadNotices();
    const listener = vi.fn();
    store.subscribe(listener);
    store.set(4);
    store.reset();
    expect(store.get()).toBeNull();
    expect(listener).toHaveBeenLastCalledWith(null);
  });

  it('unreadNoticeCount counts read === false only', () => {
    expect(unreadNoticeCount([])).toBe(0);
    expect(unreadNoticeCount([{ read: true }, { read: false }])).toBe(1);
  });
});
