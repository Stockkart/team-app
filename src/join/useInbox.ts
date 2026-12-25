/**
 * The worker's notifications as one list (worker-app R10.1, R10.4, R11.8; team-app-fixes R2):
 * every row of `NotificationsCache` (read and unread, newest first), the unread count, and the
 * actions on them. Home's banners and bell, Waiting's banners and the Notifications screen all
 * read it, so they agree.
 *
 * - `sync()` fetches `GET /hr/worker/notifications` with the token and replaces the cache (the
 *   server is the one source of truth; the cache only bridges launches and no-network moments).
 * - `markRead(id)` mirrors a tap to the server and the cache so the row turns read at once.
 * - `markAllRead()` sends `POST /hr/worker/notifications/read-all` (one call, every unread row of
 *   the account, R12.1) and turns the rows read on the phone; when the server could not be told,
 *   nothing changes. Then it syncs, so the server's count is the truth again.
 * - `unread` is the unread rows on the phone plus any the server counted but did not list.
 * - `loaded` turns true once the server answered (or failed to) or the cache had rows, so a
 *   screen shows placeholders until then and the empty line only after.
 *
 * Every step is best effort: a cache that cannot be opened or a server that is not reachable
 * leaves the list as it was, never an error on the screen. A 401 is handed to
 * `shell.handleError` like every other account call (R9.3).
 *
 * `sync()` runs on mount and on the app's foreground event; screens may call it on focus.
 * React only; no React Native import.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import type { AccountClient } from '../api/accountClient';
import type { ForegroundSource, ShellActions } from '../app/useAppState';
import {
  toCachedNotifications,
  type CachedNotification,
  type NotificationsCache,
} from '../state/NotificationsCache';

export interface InboxDeps {
  account: Pick<AccountClient, 'notifications' | 'markRead' | 'markAllRead'>;
  notificationsCache: Pick<NotificationsCache, 'list' | 'replaceAll' | 'markRead'>;
  foreground?: ForegroundSource;
}

export interface Inbox {
  /** Every notification on the phone, newest first. */
  items: CachedNotification[];
  /** How many are unread (what the bell's badge shows). */
  unread: number;
  /** The first server answer (or failure) is in, or the cache had rows. */
  loaded: boolean;
  /** Fetches the server list and redraws. Never rejects. */
  sync(): Promise<void>;
  /** Marks one notification read on the server and in the cache. Never rejects. */
  markRead(id: string): Promise<void>;
  /** Marks every unread notification read in one call, then syncs. Never rejects. */
  markAllRead(): Promise<void>;
}

export function useInbox(deps: InboxDeps, shell: Pick<ShellActions, 'handleError'>): Inbox {
  const [items, setItems] = useState<CachedNotification[]>([]);
  /** Unread rows the server counted but did not list (it lists at most 20). */
  const [unlisted, setUnlisted] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const depsRef = useRef(deps);
  depsRef.current = deps;
  const shellRef = useRef(shell);
  shellRef.current = shell;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const live = useRef(true);

  const redraw = useCallback(async (): Promise<void> => {
    try {
      const rows = await depsRef.current.notificationsCache.list();
      if (live.current) {
        setItems(rows);
        if (rows.length > 0) {
          setLoaded(true);
        }
      }
    } catch {
      // The cache could not be read: keep what is drawn.
    }
  }, []);

  const sync = useCallback(async (): Promise<void> => {
    try {
      const answer = await depsRef.current.account.notifications();
      const rows = toCachedNotifications(answer.items);
      const listedUnread = rows.filter((row) => !row.read).length;
      if (live.current) {
        setUnlisted(Math.max(0, (answer.unread ?? 0) - listedUnread));
      }
      await depsRef.current.notificationsCache.replaceAll(rows);
    } catch (error) {
      if (shellRef.current.handleError(error)) {
        return;
      }
      // Not reachable, or no cache: the list stays as it was.
    }
    await redraw();
    if (live.current) {
      setLoaded(true);
    }
  }, [redraw]);

  /** Tells the server: `ended` when the session ended (the shell has taken over). */
  const tellServer = useCallback(async (id: string): Promise<'told' | 'failed' | 'ended'> => {
    try {
      await depsRef.current.account.markRead(id);
      return 'told';
    } catch (error) {
      return shellRef.current.handleError(error) ? 'ended' : 'failed';
    }
  }, []);

  /** Turns a row read in the cache and on screen. */
  const markLocally = useCallback(async (id: string): Promise<void> => {
    try {
      await depsRef.current.notificationsCache.markRead(id);
    } catch {
      // No cache: nothing to mirror.
    }
    if (live.current) {
      setItems((current) =>
        current.map((item) => (item.id === id ? { ...item, read: true } : item)),
      );
    }
  }, []);

  const markRead = useCallback(
    async (id: string): Promise<void> => {
      // Not reachable: the server is told on the next tap or sync; the row still turns read.
      if ((await tellServer(id)) !== 'ended') {
        await markLocally(id);
      }
    },
    [markLocally, tellServer],
  );

  const markAllRead = useCallback(async (): Promise<void> => {
    try {
      await depsRef.current.account.markAllRead();
    } catch (error) {
      if (shellRef.current.handleError(error)) {
        return;
      }
      // Not reachable: the rows stay unread, so the list never claims more than the server knows.
      return;
    }
    const ids = itemsRef.current.filter((item) => !item.read).map((item) => item.id);
    for (const id of ids) {
      await markLocally(id);
    }
    if (live.current) {
      setUnlisted(0);
    }
    await sync();
  }, [markLocally, sync]);

  // Mount: draw the cache first (instant), then the server's list.
  useEffect(() => {
    live.current = true;
    void redraw().then(() => sync());
    return () => {
      live.current = false;
    };
  }, [redraw, sync]);

  // Foreground: the state re-resolves in the shell; the list follows (R10.4).
  useEffect(() => {
    const source = deps.foreground;
    if (!source) {
      return undefined;
    }
    return source.subscribe(() => {
      void sync();
    });
  }, [deps.foreground, sync]);

  const unread = items.filter((item) => !item.read).length + unlisted;
  return { items, unread, loaded, sync, markRead, markAllRead };
}
