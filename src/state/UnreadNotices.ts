/**
 * How many of the worker's notices are unread (team-app-fixes R3), as last counted from
 * `GET /hr/worker/notices` (the notices have a `read` flag; the server sends no count yet). The
 * Notices screen sets it from the list it loads and lowers it the moment a notice is opened; Home
 * reads it for the Notices tile's badge and refreshes it on focus. Kept in memory for the life of
 * the app process: `null` until the first count, and again after log out ({@link reset}). Pure.
 */
import type { WorkerNoticeResponse } from '@stockkart/attendance-protocol';

export type UnreadNoticesListener = (count: number | null) => void;

export class UnreadNotices {
  private count: number | null = null;
  private readonly listeners = new Set<UnreadNoticesListener>();

  /** The last count, or null before the first one. */
  get(): number | null {
    return this.count;
  }

  /** Stores a new count (negative reads as 0) and tells every listener. */
  set(count: number): void {
    this.count = Math.max(0, Math.floor(count));
    for (const listener of this.listeners) {
      listener(this.count);
    }
  }

  /** Forgets the count (log out): back to null, and every listener is told. */
  reset(): void {
    this.count = null;
    for (const listener of this.listeners) {
      listener(null);
    }
  }

  /** Counts the unread notices of a list and stores the count. */
  setFrom(items: readonly Pick<WorkerNoticeResponse, 'read'>[]): void {
    this.set(unreadNoticeCount(items));
  }

  subscribe(listener: UnreadNoticesListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

/** The notices not read yet. Pure. */
export function unreadNoticeCount(items: readonly Pick<WorkerNoticeResponse, 'read'>[]): number {
  return items.filter((n) => !n.read).length;
}
