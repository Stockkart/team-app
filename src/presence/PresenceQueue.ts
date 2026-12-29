/**
 * Geofence events waiting to be sent (away-alerts L3.3). The OS may report a crossing while the
 * app is closed and the network is down, so each event is written to the phone's SQLite file
 * first and sent afterwards, oldest first, at most {@link MAX_PRESENCE_EVENTS} at a time. The
 * event id is made here, so a resend after a lost answer is harmless (the server stores each id
 * once). Only the kind, the phone time and a distance are kept: never coordinates (L6.1).
 *
 * Pure over {@link SqlDatabase}: tests run it on `queue/memoryDb`.
 */
import {
  MAX_PRESENCE_EVENTS,
  type PresenceEvent,
  type PresenceEventKind,
} from '@stockkart/attendance-protocol';

import type { SqlDatabase } from '../queue/db';

export const PRESENCE_QUEUE_TABLE = 'presence_queue';

export const PRESENCE_QUEUE_SCHEMA = `
CREATE TABLE IF NOT EXISTS ${PRESENCE_QUEUE_TABLE} (
  event_id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('LEFT', 'RETURNED')),
  phone_time TEXT NOT NULL,
  distance_metres INTEGER,
  accuracy_metres INTEGER,
  mock INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
)`;

/** Oldest events beyond this many are dropped: a phone offline for weeks must not grow without end. */
export const MAX_KEPT_EVENTS = 500;

interface Row {
  event_id: string;
  kind: PresenceEventKind;
  phone_time: string;
  distance_metres: number | null;
  accuracy_metres: number | null;
  mock: number;
  created_at: number;
}

export class PresenceQueue {
  private ready: Promise<void> | null = null;

  constructor(private readonly db: SqlDatabase, private readonly now: () => number = Date.now) {}

  /** Saves one event and returns it as it will be sent. */
  async add(event: PresenceEvent): Promise<PresenceEvent> {
    await this.schema();
    await this.db.runAsync(
      `INSERT INTO ${PRESENCE_QUEUE_TABLE} (event_id, kind, phone_time, distance_metres, accuracy_metres, mock, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        event.eventId,
        event.kind,
        event.phoneTime,
        event.distanceMetres ?? null,
        event.accuracyMetres ?? null,
        event.mock ? 1 : 0,
        this.now(),
      ],
    );
    await this.trim();
    return event;
  }

  /** The oldest waiting events, at most one request's worth. */
  async oldest(limit: number = MAX_PRESENCE_EVENTS): Promise<PresenceEvent[]> {
    await this.schema();
    const rows = await this.db.getAllAsync<Row>(
      `SELECT * FROM ${PRESENCE_QUEUE_TABLE} ORDER BY created_at ASC LIMIT ${Math.max(
        1,
        Math.floor(limit),
      )}`,
      [],
    );
    return rows.map(toEvent);
  }

  async remove(eventIds: readonly string[]): Promise<void> {
    await this.schema();
    for (const id of eventIds) {
      await this.db.runAsync(`DELETE FROM ${PRESENCE_QUEUE_TABLE} WHERE event_id = ?`, [id]);
    }
  }

  async count(): Promise<number> {
    await this.schema();
    const row = await this.db.getFirstAsync<{ n: number }>(
      `SELECT COUNT(*) AS n FROM ${PRESENCE_QUEUE_TABLE}`,
      [],
    );
    return row?.n ?? 0;
  }

  /** Everything goes: the pairing ended or the person signed out. */
  async clear(): Promise<void> {
    await this.schema();
    await this.db.runAsync(`DELETE FROM ${PRESENCE_QUEUE_TABLE}`, []);
  }

  private async trim(): Promise<void> {
    const total = await this.count();
    if (total <= MAX_KEPT_EVENTS) {
      return;
    }
    const extra = await this.db.getAllAsync<Row>(
      `SELECT * FROM ${PRESENCE_QUEUE_TABLE} ORDER BY created_at ASC LIMIT ${
        total - MAX_KEPT_EVENTS
      }`,
      [],
    );
    await this.remove(extra.map((r) => r.event_id));
  }

  private schema(): Promise<void> {
    this.ready ??= this.db.execAsync(PRESENCE_QUEUE_SCHEMA);
    return this.ready;
  }
}

function toEvent(row: Row): PresenceEvent {
  return {
    eventId: row.event_id,
    kind: row.kind,
    phoneTime: row.phone_time,
    distanceMetres: row.distance_metres,
    accuracyMetres: row.accuracy_metres,
    mock: row.mock === 1,
  };
}
