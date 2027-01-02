import { describe, expect, it } from 'vitest';
import type {
  PunchStaffCardRequest,
  ScannedStaffCardResponse,
  TimesheetDay,
  WorkerTimesheetResponse,
} from './index.js';

describe('staff card and timesheet wire types', () => {
  it('a scan stores nothing; a stored punch says which direction it was', () => {
    const scan: ScannedStaffCardResponse = {
      employeeId: 'e1',
      code: 'EMP-007',
      name: 'Mohan Das',
      nextDirection: 'IN',
      sessions: [],
      time: '09:41',
    };
    const body: PunchStaffCardRequest = { card: 'x', direction: scan.nextDirection, punchId: 'p' };
    const stored: ScannedStaffCardResponse = {
      ...scan,
      punched: body.direction,
      nextDirection: 'OUT',
      sessions: [{ in: '09:41', out: null }],
    };
    expect(scan.punched).toBeUndefined();
    expect(stored.punched).toBe('IN');
  });

  it('a timesheet day carries the status, times and hand mark of the register', () => {
    const day: TimesheetDay = {
      date: '2027-01-01',
      status: 'HALF_DAY',
      future: false,
      late: false,
      missingCheckOut: false,
      markedByHand: true,
      sessions: [{ in: '10:33', out: '14:00' }],
      workedMinutes: 207,
      flags: [],
    };
    const sheet: WorkerTimesheetResponse = {
      period: '2027-01',
      totals: { present: 0, halfDays: 1, absent: 0, leave: 0, weekOff: 0, holiday: 0 },
      days: [day],
    };
    expect(sheet.days[0].status).toBe('HALF_DAY');
  });
});
