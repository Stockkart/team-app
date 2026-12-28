/**
 * The Approvals inbox's rows: which lists a login reads, one list oldest first, the pills and
 * their counts.
 *
 * **Validates: Requirements team-app-manager R2.1, R2.2**
 */
import { describe, expect, it } from 'vitest';

import type {
  AttendanceRequestResponse,
  JoinRequestRow,
  ProfileChangeRequestResponse,
} from '@stockkart/attendance-protocol';

import {
  approvalCounts,
  approvalItems,
  approvalKindsFor,
  filtered,
  filtersFor,
  type ApprovalLists,
} from './approvals';
import type { TeamLeaveRequest } from './types';

const leave = (
  id: string,
  createdAt: string,
  extra: Partial<TeamLeaveRequest> = {},
): TeamLeaveRequest => ({
  id,
  employeeId: 'e1',
  employeeName: 'Ravi Kumar',
  leaveTypeName: 'Casual',
  fromDate: '2027-01-04',
  toDate: '2027-01-05',
  halfDay: false,
  days: 2,
  status: 'PENDING',
  createdAt,
  ...extra,
});

const attendance: AttendanceRequestResponse = {
  id: 'a1',
  employeeId: 'e2',
  employeeName: 'Asha Devi',
  date: '2026-12-26',
  checkIn: '09:00',
  checkOut: '18:00',
  reason: 'FORGOT',
  status: 'PENDING',
  createdAt: '2026-12-26T12:00:00Z',
};

const change: ProfileChangeRequestResponse = {
  id: 'p1',
  employeeId: 'e2',
  employeeName: 'Asha Devi',
  requested: { name: 'Asha Devi Rao' },
  before: { name: 'Asha Devi', phone: '9876500003' },
  status: 'PENDING',
  createdAt: '2026-12-20T10:00:00Z',
} as ProfileChangeRequestResponse;

const join: JoinRequestRow = {
  id: 'j1',
  name: 'Meena',
  phone: '9876500009',
  email: 'meena@example.in',
  requestedAt: '2026-12-27T08:00:00Z',
  status: 'PENDING',
  hasPossibleMatch: false,
};

const lists: ApprovalLists = {
  leave: [leave('l2', '2026-12-25T09:00:00Z'), leave('l1', '2026-12-24T09:00:00Z')],
  leaveCancel: [
    leave('c1', '2026-12-01T09:00:00Z', {
      status: 'CANCEL_REQUESTED',
      cancelRequestedAt: '2026-12-26T09:00:00Z',
    }),
  ],
  attendance: [attendance],
  profile: [change],
  join: [join],
};

describe('approvalKindsFor', () => {
  it('follows the three deciding permissions and nothing else', () => {
    expect(approvalKindsFor(['APPROVE_LEAVE'])).toEqual(['leave', 'leaveCancel']);
    expect(approvalKindsFor(['MARK_ATTENDANCE'])).toEqual(['attendance']);
    expect(approvalKindsFor(['ADD_EDIT_EMPLOYEES'])).toEqual(['profile', 'join']);
    expect(approvalKindsFor(['VIEW_ATTENDANCE', 'VIEW_EMPLOYEES', 'SELF_CHECK_IN'])).toEqual([]);
  });
});

describe('approvalItems', () => {
  it('is one list, oldest asked first; a cancel request counts from when it was asked', () => {
    const items = approvalItems(lists);
    expect(items.map((i) => `${i.kind}:${i.id}`)).toEqual([
      'profile:p1',
      'leave:l1',
      'leave:l2',
      'leaveCancel:c1',
      'attendance:a1',
      'join:j1',
    ]);
  });

  it('skips lists that were not read', () => {
    expect(
      approvalItems({ ...lists, leave: null, leaveCancel: null, profile: null, join: null }),
    ).toHaveLength(1);
  });

  it('falls back to the code when the name is missing', () => {
    const [item] = approvalItems({
      leave: [leave('l9', '2026-12-25T09:00:00Z', { employeeName: null, employeeCode: 'EMP-009' })],
      leaveCancel: null,
      attendance: null,
      profile: null,
      join: null,
    });
    expect(item.name).toBe('EMP-009');
  });
});

describe('pills', () => {
  it('counts per group, leave and cancel together', () => {
    expect(approvalCounts(approvalItems(lists))).toEqual({
      ALL: 6,
      LEAVE: 3,
      ATTENDANCE: 1,
      PROFILE: 1,
      JOIN: 1,
    });
  });

  it('filters to one group', () => {
    expect(filtered(approvalItems(lists), 'LEAVE').map((i) => i.id)).toEqual(['l1', 'l2', 'c1']);
    expect(filtered(approvalItems(lists), 'ALL')).toHaveLength(6);
  });

  it('shows only the pills a login can use', () => {
    expect(filtersFor(approvalKindsFor(['APPROVE_LEAVE']))).toEqual(['ALL', 'LEAVE']);
    expect(
      filtersFor(approvalKindsFor(['APPROVE_LEAVE', 'MARK_ATTENDANCE', 'ADD_EDIT_EMPLOYEES'])),
    ).toEqual(['ALL', 'LEAVE', 'ATTENDANCE', 'PROFILE', 'JOIN']);
  });
});
