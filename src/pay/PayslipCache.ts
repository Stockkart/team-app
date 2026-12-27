/**
 * The payslips the worker last opened (team-app-fixes R4.2, D11), in the app's SQLite file
 * (`payslip_cache`, next to the notifications cache), so a payslip opens at once from the phone
 * and is then refreshed from `GET /hr/worker/payslips/{lineId}`. Never a source of truth: every
 * open reads the server and replaces the row ({@link put}).
 *
 * A row is one `WorkerPayslipResponse` as JSON, keyed by its line id, with the phone time it was
 * stored. At most {@link MAX_CACHED_PAYSLIPS} rows are kept (the most recently opened); log out
 * empties the table (`AuthStore.clearForLogout` → `clearCaches`), and `PairingStore.wipe()`
 * removes it with the file. Pure apart from the injected {@link SqlDatabase}; tests pass
 * `MemoryDatabase`.
 */
import type { WorkerPayslipResponse } from '@stockkart/attendance-protocol';

import type { SqlDatabase } from '../queue/db';

export const PAYSLIP_CACHE_TABLE = 'payslip_cache';

/** A year of payslips. */
export const MAX_CACHED_PAYSLIPS = 12;

/** The schema, idempotent; run once per opened connection. */
export const PAYSLIP_CACHE_SCHEMA = `
CREATE TABLE IF NOT EXISTS ${PAYSLIP_CACHE_TABLE} (
  line_id TEXT PRIMARY KEY NOT NULL,
  body TEXT NOT NULL,
  saved_at INTEGER NOT NULL
);
`;

interface PayslipCacheRow {
  line_id: string;
  body: string;
  saved_at: number;
}

export interface PayslipCacheOptions {
  /** Phone clock in epoch ms; `Date.now` on the phone. */
  now?: () => number;
}

export class PayslipCache {
  private schemaReady: Promise<void> | undefined;
  private readonly now: () => number;

  constructor(private readonly db: SqlDatabase, options: PayslipCacheOptions = {}) {
    this.now = options.now ?? Date.now;
  }

  /** The stored payslip for a line, or null when none is stored (or the row is unreadable). */
  async get(lineId: string): Promise<WorkerPayslipResponse | null> {
    await this.ready();
    const row = await this.db.getFirstAsync<PayslipCacheRow>(
      `SELECT * FROM ${PAYSLIP_CACHE_TABLE} WHERE line_id = ?`,
      [lineId],
    );
    if (!row) {
      return null;
    }
    try {
      const slip = JSON.parse(row.body) as WorkerPayslipResponse;
      return slip && slip.lineId === lineId ? slip : null;
    } catch {
      return null;
    }
  }

  /** Stores (or replaces) a payslip and drops the oldest rows past the limit. */
  async put(slip: WorkerPayslipResponse): Promise<void> {
    await this.ready();
    await this.db.withTransactionAsync(async () => {
      await this.db.runAsync(`DELETE FROM ${PAYSLIP_CACHE_TABLE} WHERE line_id = ?`, [slip.lineId]);
      await this.db.runAsync(
        `INSERT INTO ${PAYSLIP_CACHE_TABLE} (line_id, body, saved_at) VALUES (?, ?, ?)`,
        [slip.lineId, JSON.stringify(slip), this.now()],
      );
      const rows = await this.db.getAllAsync<Pick<PayslipCacheRow, 'line_id'>>(
        `SELECT line_id FROM ${PAYSLIP_CACHE_TABLE} ORDER BY saved_at DESC`,
        [],
      );
      for (const old of rows.slice(MAX_CACHED_PAYSLIPS)) {
        await this.db.runAsync(`DELETE FROM ${PAYSLIP_CACHE_TABLE} WHERE line_id = ?`, [
          old.line_id,
        ]);
      }
    });
  }

  /** Deletes every row: a `clearCaches` step of log out. */
  async clear(): Promise<void> {
    await this.ready();
    await this.db.runAsync(`DELETE FROM ${PAYSLIP_CACHE_TABLE}`, []);
  }

  private ready(): Promise<void> {
    if (!this.schemaReady) {
      this.schemaReady = this.db.execAsync(PAYSLIP_CACHE_SCHEMA).catch((error: unknown) => {
        this.schemaReady = undefined;
        throw error;
      });
    }
    return this.schemaReady;
  }
}
