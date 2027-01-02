/**
 * Where a notification opens, for Home's banners and the Notifications list.
 *
 * **Validates: Requirements R10.1; team-app-fixes R2.2; team-app-manager R6.3**
 */
import { describe, expect, it, vi } from 'vitest';

import { attendanceDayOf, notificationTarget, openTarget } from './notificationTarget';

describe('attendanceDayOf', () => {
  const marked = (text: string, createdAt: string) =>
    attendanceDayOf({ type: 'ATTENDANCE_MARKED', text, createdAt });

  it('is the first day the line names, in the year before the message when it is later', () => {
    const line = 'Your attendance for Thu, 1 Jan was marked: Present, 09:00–18:00';
    expect(marked(line, '2027-01-02T04:00:00Z')).toBe('2027-01-01');
    expect(
      marked(
        'Your attendance for 2 days from 30 Dec to 31 Dec was updated',
        '2027-01-02T04:00:00Z',
      ),
    ).toBe('2026-12-30');
    // 31 Dec, 23:30 UTC is already 1 January in the shop.
    expect(marked(line, '2026-12-31T23:30:00Z')).toBe('2027-01-01');
  });

  it('is null for a line without a day and for any other notification', () => {
    expect(marked('Your attendance was updated', '2027-01-02T04:00:00Z')).toBeNull();
    expect(
      attendanceDayOf({
        type: 'LEAVE_APPROVED',
        text: 'Your leave for 17 Dec was approved',
        createdAt: '2027-01-02T04:00:00Z',
      }),
    ).toBeNull();
  });
});

describe('notificationTarget', () => {
  it('opens the screen each type is about', () => {
    expect(notificationTarget('PROFILE_REQUESTED')).toBe('PROFILE');
    expect(notificationTarget('NOTICE')).toBe('NOTICES');
    expect(notificationTarget('LEAVE_APPROVED')).toBe('LEAVE');
    expect(notificationTarget('LEAVE_REJECTED')).toBe('LEAVE');
    expect(notificationTarget('LEAVE_DEADLINE_SOON')).toBe('LEAVE');
    expect(notificationTarget('ATTENDANCE_REQUEST_APPROVED')).toBe('MARK_REQUEST');
    expect(notificationTarget('ATTENDANCE_REQUEST_REJECTED')).toBe('MARK_REQUEST');
    expect(notificationTarget('ATTENDANCE_MARKED')).toBe('HISTORY');
    expect(notificationTarget('PAYSLIP_READY')).toBe('PAY');
    expect(notificationTarget('SALARY_PAID')).toBe('PAY');
    expect(notificationTarget('LEAVE_CANCEL_APPROVED')).toBe('LEAVE');
    expect(notificationTarget('LEAVE_CANCEL_KEPT')).toBe('LEAVE');
    expect(notificationTarget('PROFILE_CHANGE_APPROVED')).toBe('PROFILE');
    expect(notificationTarget('PROFILE_CHANGE_REJECTED')).toBe('PROFILE');
    expect(notificationTarget('DEVICE_REPLACED')).toBe('ATTENDANCE');
  });

  it("opens Approvals for a manager's rows (team-app-manager R6.3)", () => {
    for (const type of [
      'LEAVE_REQUESTED',
      'LEAVE_CANCEL_REQUESTED',
      'ATTENDANCE_REQUESTED',
      'PROFILE_CHANGE_REQUESTED',
      'JOIN_REQUEST_RECEIVED',
    ]) {
      expect(notificationTarget(type)).toBe('APPROVALS');
    }
    expect(notificationTarget('PAY_QUERY')).toBe('PAYROLL');
    // Away alerts (away-alerts L5.2)
    expect(notificationTarget('PRESENCE_AWAY')).toBe('TEAM_TODAY');
    expect(notificationTarget('PRESENCE_AWAY_SELF')).toBe('ATTENDANCE');
  });

  it('is null for a join decision, a type this version does not know, or none', () => {
    expect(notificationTarget('JOIN_REQUEST_APPROVED')).toBeNull();
    expect(notificationTarget('SOMETHING_NEW')).toBeNull();
    expect(notificationTarget('toString')).toBeNull();
    expect(notificationTarget(undefined)).toBeNull();
  });

  it('openTarget calls the module opener or the Mark request opener', () => {
    const onOpenModule = vi.fn();
    const onOpenMarkRequest = vi.fn();
    openTarget('LEAVE', onOpenModule, onOpenMarkRequest);
    openTarget('MARK_REQUEST', onOpenModule, onOpenMarkRequest);
    expect(onOpenModule).toHaveBeenCalledWith('LEAVE');
    expect(onOpenMarkRequest).toHaveBeenCalledTimes(1);
  });
});
