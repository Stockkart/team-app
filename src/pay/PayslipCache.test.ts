/**
 * The payslips kept on the phone: one row per line id, replaced on every open, the oldest dropped
 * past the limit, emptied on log out.
 *
 * **Validates: Requirements team-app-fixes R4.2**
 */
import { describe, expect, it } from 'vitest';

import type { WorkerPayslipResponse } from '@stockkart/attendance-protocol';

import { MemoryDatabase } from '../queue/memoryDb';
import { MAX_CACHED_PAYSLIPS, PAYSLIP_CACHE_TABLE, PayslipCache } from './PayslipCache';

function slip(lineId: string, net = 1000): WorkerPayslipResponse {
  return {
    lineId,
    period: '2026-11',
    fromDate: '2026-11-01',
    toDate: '2026-11-30',
    earnings: [{ kind: 'BASIC', label: 'Basic', amount: net }],
    deductions: [],
    gross: net,
    totalDeductions: 0,
    rounding: 0,
    net,
    paymentStatus: 'PENDING',
  };
}

function cache() {
  const db = new MemoryDatabase();
  let now = 1_000;
  const payslips = new PayslipCache(db, { now: () => (now += 1) });
  return { db, payslips };
}

describe('PayslipCache', () => {
  it('gives back what was stored for a line, and null for another', async () => {
    const { payslips } = cache();
    expect(await payslips.get('l1')).toBeNull();
    await payslips.put(slip('l1', 16243));
    expect(await payslips.get('l1')).toEqual(slip('l1', 16243));
    expect(await payslips.get('l2')).toBeNull();
  });

  it('replaces the row of the same line', async () => {
    const { db, payslips } = cache();
    await payslips.put(slip('l1', 1));
    await payslips.put(slip('l1', 2));
    expect((await payslips.get('l1'))?.net).toBe(2);
    expect(db.dump(PAYSLIP_CACHE_TABLE)).toHaveLength(1);
  });

  it(`keeps the ${MAX_CACHED_PAYSLIPS} most recently opened`, async () => {
    const { db, payslips } = cache();
    for (let i = 0; i <= MAX_CACHED_PAYSLIPS; i += 1) {
      await payslips.put(slip(`l${i}`));
    }
    expect(db.dump(PAYSLIP_CACHE_TABLE)).toHaveLength(MAX_CACHED_PAYSLIPS);
    expect(await payslips.get('l0')).toBeNull();
    expect(await payslips.get(`l${MAX_CACHED_PAYSLIPS}`)).not.toBeNull();
  });

  it('reads an unreadable row as nothing, and clear empties the table', async () => {
    const { db, payslips } = cache();
    await payslips.put(slip('l1'));
    await db.runAsync(`UPDATE ${PAYSLIP_CACHE_TABLE} SET body = ? WHERE line_id = ?`, [
      '{not json',
      'l1',
    ]);
    expect(await payslips.get('l1')).toBeNull();
    await payslips.put(slip('l2'));
    await payslips.clear();
    expect(db.dump(PAYSLIP_CACHE_TABLE)).toEqual([]);
  });
});
