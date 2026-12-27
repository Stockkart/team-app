import { describe, expect, it } from 'vitest';

import {
  cancelNeedsApproval,
  isCancellable,
  isCancelWithdrawable,
  type LeaveRequestStatus,
} from './leave.types.js';

const ALL: LeaveRequestStatus[] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'CANCEL_REQUESTED',
];

describe('isCancellable (LeaveService LIVE statuses)', () => {
  it('lets the employee cancel a pending or approved request only', () => {
    expect(ALL.filter(isCancellable)).toEqual(['PENDING', 'APPROVED']);
  });
});

describe('approved leave cancellation (team-app-fixes R8)', () => {
  it('only an approved request needs an approver to cancel', () => {
    expect(ALL.filter(cancelNeedsApproval)).toEqual(['APPROVED']);
  });

  it('only a cancellation request can be withdrawn', () => {
    expect(ALL.filter(isCancelWithdrawable)).toEqual(['CANCEL_REQUESTED']);
  });
});
