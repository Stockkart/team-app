/**
 * Where a notification opens, for Home's banners and the Notifications list.
 *
 * **Validates: Requirements R10.1; team-app-fixes R2.2; team-app-manager R6.3**
 */
import { describe, expect, it, vi } from 'vitest';

import { notificationTarget, openTarget } from './notificationTarget';

describe('notificationTarget', () => {
  it('opens the screen each type is about', () => {
    expect(notificationTarget('PROFILE_REQUESTED')).toBe('PROFILE');
    expect(notificationTarget('NOTICE')).toBe('NOTICES');
    expect(notificationTarget('LEAVE_APPROVED')).toBe('LEAVE');
    expect(notificationTarget('LEAVE_REJECTED')).toBe('LEAVE');
    expect(notificationTarget('LEAVE_DEADLINE_SOON')).toBe('LEAVE');
    expect(notificationTarget('ATTENDANCE_REQUEST_APPROVED')).toBe('MARK_REQUEST');
    expect(notificationTarget('ATTENDANCE_REQUEST_REJECTED')).toBe('MARK_REQUEST');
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
