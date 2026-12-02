import { describe, expect, it } from 'vitest';

import { isCancellable, type LeaveRequestStatus } from './leave.types.js';

describe('isCancellable (LeaveService LIVE statuses)', () => {
  it('lets the employee cancel a pending or approved request only', () => {
    const all: LeaveRequestStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];
    expect(all.filter(isCancellable)).toEqual(['PENDING', 'APPROVED']);
  });
});
