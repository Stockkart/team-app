/**
 * The notification banner stack's data for Waiting and Home (R10.1, R10.4, R11.8): the unread
 * rows of the inbox (`useInbox`), as `Banner` items, newest first. `sync()` refreshes from the
 * server; `markRead(id)` mirrors a tap to the server and the cache so the banner disappears at
 * once. Every step is best effort and a 401 goes to `shell.handleError` (see `useInbox`).
 *
 * React only; no React Native import.
 */
import type { ShellActions } from '../app/useAppState';
import type { BannerItem } from '../components';
import type { CachedNotification } from '../state/NotificationsCache';
import { useInbox, type Inbox, type InboxDeps } from './useInbox';

export type BannerDeps = InboxDeps;

export interface Banners {
  items: BannerItem[];
  /** Fetches the server list and redraws. Resolves when done; never rejects. */
  sync(): Promise<void>;
  /** Marks one notification read on the server and in the cache, then redraws. Never rejects. */
  markRead(id: string): Promise<void>;
}

/** The unread rows of an inbox as banner items, newest first. Pure. */
export function bannerItemsOf(items: readonly CachedNotification[]): BannerItem[] {
  return items
    .filter((row) => !row.read)
    .map((row) => ({ id: row.id, text: row.text, createdAt: row.createdAt, type: row.type }));
}

/** Banners over an inbox a screen already holds (Home also draws the bell from it). */
export function bannersOf(inbox: Inbox): Banners {
  return { items: bannerItemsOf(inbox.items), sync: inbox.sync, markRead: inbox.markRead };
}

export function useBanners(deps: BannerDeps, shell: Pick<ShellActions, 'handleError'>): Banners {
  return bannersOf(useInbox(deps, shell));
}
