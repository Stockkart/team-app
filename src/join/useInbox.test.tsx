/**
 * The inbox the bell, the banners and the Notifications list share: the phone's copy first, then
 * the server's; the unread count (with the rows the server counted but did not list); one read
 * call per row for Mark all read; a 401 stops and goes to the shell.
 *
 * **Validates: Requirements R10.1, R10.4; team-app-fixes R2.1–R2.4**
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { HrNotificationType } from '@stockkart/attendance-protocol';

import { harness } from '../../test-support/join-harness';
import { NotAuthenticated, NotReachable } from '../api/transport';
import type { CachedNotification } from '../state/NotificationsCache';
import { useInbox } from './useInbox';

function row(
  id: string,
  createdAt: string,
  read = false,
): CachedNotification & { type: HrNotificationType } {
  return { id, text: `Text ${id}`, type: 'NOTICE', createdAt, read };
}

const ROWS = [
  row('n3', '2025-05-12T10:00:00Z'),
  row('n2', '2025-05-12T09:00:00Z', true),
  row('n1', '2025-05-12T08:00:00Z'),
];

describe('useInbox', () => {
  it('lists every row newest first and counts the unread ones, plus those the server did not list', async () => {
    const h = harness({ unread: ROWS });
    h.account.notifications.mockResolvedValue({ items: [...ROWS].reverse(), unread: 25 });
    const { result } = renderHook(() => useInbox(h.deps, h.shell));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await waitFor(() => expect(h.notificationsCache.replaceAll).toHaveBeenCalled());
    expect(result.current.items.map((i) => i.id)).toEqual(['n3', 'n2', 'n1']);
    // 2 unread on the phone and 23 more the server counted.
    await waitFor(() => expect(result.current.unread).toBe(25));
  });

  it('is loaded only after the server answered (or failed) when the phone has no rows', async () => {
    const h = harness();
    let fail: (error: unknown) => void = () => undefined;
    h.account.notifications.mockImplementation(
      () => new Promise((_resolve, reject) => (fail = reject)),
    );
    const { result } = renderHook(() => useInbox(h.deps, h.shell));
    await waitFor(() => expect(h.account.notifications).toHaveBeenCalled());
    expect(result.current.loaded).toBe(false);
    await act(async () => fail(new NotReachable('CONNECTION')));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.items).toEqual([]);
    expect(result.current.unread).toBe(0);
  });

  it('marks one row read on the server and in the cache, at once', async () => {
    const h = harness({ unread: ROWS });
    h.account.notifications.mockResolvedValue({ items: ROWS, unread: 2 });
    const { result } = renderHook(() => useInbox(h.deps, h.shell));
    await waitFor(() => expect(result.current.unread).toBe(2));
    await act(() => result.current.markRead('n3'));
    expect(h.account.markRead).toHaveBeenCalledWith('n3');
    expect(h.notificationsCache.markRead).toHaveBeenCalledWith('n3');
    expect(result.current.unread).toBe(1);
    expect(result.current.items.find((i) => i.id === 'n3')?.read).toBe(true);
  });

  it('Mark all read sends one read-all call, then reads the list again (team-app-fixes R12.1)', async () => {
    const h = harness({ unread: ROWS });
    h.account.notifications.mockResolvedValue({ items: ROWS, unread: 2 });
    const { result } = renderHook(() => useInbox(h.deps, h.shell));
    await waitFor(() => expect(result.current.unread).toBe(2));
    const reads = h.account.notifications.mock.calls.length;
    h.account.notifications.mockResolvedValue({
      items: ROWS.map((r) => ({ ...r, read: true })),
      unread: 0,
    });

    await act(() => result.current.markAllRead());
    expect(h.account.markAllRead).toHaveBeenCalledTimes(1);
    expect(h.account.markRead).not.toHaveBeenCalled();
    expect(h.account.notifications.mock.calls.length).toBe(reads + 1);
    expect(result.current.unread).toBe(0);
  });

  it('Mark all read turns the rows read on the phone even when the list cannot be read again', async () => {
    const h = harness({ unread: ROWS });
    h.account.notifications.mockResolvedValue({ items: ROWS, unread: 3 });
    const { result } = renderHook(() => useInbox(h.deps, h.shell));
    await waitFor(() => expect(result.current.unread).toBe(3));
    h.account.notifications.mockRejectedValue(new NotReachable('CONNECTION'));

    await act(() => result.current.markAllRead());
    expect(h.notificationsCache.markRead).toHaveBeenCalledWith('n1');
    expect(h.notificationsCache.markRead).toHaveBeenCalledWith('n3');
    // The unlisted unread row the server counted is read too.
    expect(result.current.unread).toBe(0);
  });

  it('Mark all read changes nothing when the server could not be told', async () => {
    const h = harness({ unread: ROWS });
    h.account.notifications.mockResolvedValue({ items: ROWS, unread: 2 });
    const { result } = renderHook(() => useInbox(h.deps, h.shell));
    await waitFor(() => expect(result.current.unread).toBe(2));
    h.account.markAllRead.mockRejectedValueOnce(new NotReachable('CONNECTION'));

    await act(() => result.current.markAllRead());
    expect(h.notificationsCache.markRead).not.toHaveBeenCalled();
    expect(result.current.items.find((i) => i.id === 'n3')?.read).toBe(false);
    expect(result.current.unread).toBe(2);
  });

  it('a 401 during Mark all read goes to the shell and changes nothing', async () => {
    const h = harness({ unread: ROWS });
    h.account.notifications.mockResolvedValue({ items: ROWS, unread: 2 });
    h.shell.handleError = (error: unknown) => error instanceof NotAuthenticated;
    const { result } = renderHook(() => useInbox(h.deps, h.shell));
    await waitFor(() => expect(result.current.unread).toBe(2));
    h.account.markAllRead.mockRejectedValueOnce(new NotAuthenticated('expired'));

    await act(() => result.current.markAllRead());
    expect(h.notificationsCache.markRead).not.toHaveBeenCalled();
    expect(result.current.unread).toBe(2);
  });
});
