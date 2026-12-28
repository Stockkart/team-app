/**
 * The Approvals inbox's rows (team-app-manager R2.1, R2.2): everything this login may decide, from
 * up to five web lists, as one list oldest first. Pure: the screen loads, this shapes.
 */
import type {
  AttendanceRequestResponse,
  JoinRequestRow,
  ProfileChangeRequestResponse,
} from '@stockkart/attendance-protocol';

import type { TeamLeaveRequest } from './types';

export type ApprovalKind = 'leave' | 'leaveCancel' | 'attendance' | 'profile' | 'join';

/** The filter pills: All, then one per group (leave and leave-cancel are one group). */
export type ApprovalFilter = 'ALL' | 'LEAVE' | 'ATTENDANCE' | 'PROFILE' | 'JOIN';

export type ApprovalItem =
  | {
      kind: 'leave' | 'leaveCancel';
      id: string;
      name: string;
      askedAt: string;
      leave: TeamLeaveRequest;
    }
  | {
      kind: 'attendance';
      id: string;
      name: string;
      askedAt: string;
      request: AttendanceRequestResponse;
    }
  | {
      kind: 'profile';
      id: string;
      name: string;
      askedAt: string;
      change: ProfileChangeRequestResponse;
    }
  | { kind: 'join'; id: string; name: string; askedAt: string; join: JoinRequestRow };

/** What was loaded; a list this login may not read, or that failed, is null. */
export interface ApprovalLists {
  leave: TeamLeaveRequest[] | null;
  leaveCancel: TeamLeaveRequest[] | null;
  attendance: AttendanceRequestResponse[] | null;
  profile: ProfileChangeRequestResponse[] | null;
  join: JoinRequestRow[] | null;
}

/** Which lists a login may read, from its permissions (the same rule as the server's count). */
export function approvalKindsFor(permissions: readonly string[]): ApprovalKind[] {
  const kinds: ApprovalKind[] = [];
  if (permissions.includes('APPROVE_LEAVE')) {
    kinds.push('leave', 'leaveCancel');
  }
  if (permissions.includes('MARK_ATTENDANCE')) {
    kinds.push('attendance');
  }
  if (permissions.includes('ADD_EDIT_EMPLOYEES')) {
    kinds.push('profile', 'join');
  }
  return kinds;
}

/** The lists as rows, oldest asked first; a row without a time goes last. */
export function approvalItems(lists: ApprovalLists): ApprovalItem[] {
  const items: ApprovalItem[] = [];
  for (const l of lists.leave ?? []) {
    items.push({
      kind: 'leave',
      id: l.id,
      name: nameOf(l.employeeName, l.employeeCode),
      askedAt: l.createdAt ?? '',
      leave: l,
    });
  }
  for (const l of lists.leaveCancel ?? []) {
    items.push({
      kind: 'leaveCancel',
      id: l.id,
      name: nameOf(l.employeeName, l.employeeCode),
      askedAt: l.cancelRequestedAt ?? l.createdAt ?? '',
      leave: l,
    });
  }
  for (const r of lists.attendance ?? []) {
    items.push({
      kind: 'attendance',
      id: r.id,
      name: nameOf(r.employeeName, r.employeeCode),
      askedAt: r.createdAt ?? '',
      request: r,
    });
  }
  for (const c of lists.profile ?? []) {
    items.push({
      kind: 'profile',
      id: c.id,
      name: nameOf(c.employeeName, c.employeeCode),
      askedAt: c.createdAt,
      change: c,
    });
  }
  for (const j of lists.join ?? []) {
    items.push({ kind: 'join', id: j.id, name: j.name, askedAt: j.requestedAt, join: j });
  }
  return items.sort((a, b) => {
    if (!a.askedAt || !b.askedAt) {
      return a.askedAt ? -1 : b.askedAt ? 1 : 0;
    }
    return a.askedAt < b.askedAt ? -1 : a.askedAt > b.askedAt ? 1 : 0;
  });
}

export function filterOf(kind: ApprovalKind): Exclude<ApprovalFilter, 'ALL'> {
  switch (kind) {
    case 'leave':
    case 'leaveCancel':
      return 'LEAVE';
    case 'attendance':
      return 'ATTENDANCE';
    case 'profile':
      return 'PROFILE';
    case 'join':
      return 'JOIN';
  }
}

/** Rows per pill. */
export function approvalCounts(items: readonly ApprovalItem[]): Record<ApprovalFilter, number> {
  const counts: Record<ApprovalFilter, number> = {
    ALL: items.length,
    LEAVE: 0,
    ATTENDANCE: 0,
    PROFILE: 0,
    JOIN: 0,
  };
  for (const item of items) {
    counts[filterOf(item.kind)] += 1;
  }
  return counts;
}

export function filtered(items: readonly ApprovalItem[], filter: ApprovalFilter): ApprovalItem[] {
  return filter === 'ALL' ? [...items] : items.filter((i) => filterOf(i.kind) === filter);
}

/** The pills this login sees: All plus the groups it may decide. */
export function filtersFor(kinds: readonly ApprovalKind[]): ApprovalFilter[] {
  const groups = new Set(kinds.map(filterOf));
  return (['ALL', 'LEAVE', 'ATTENDANCE', 'PROFILE', 'JOIN'] as const).filter(
    (f) => f === 'ALL' || groups.has(f),
  );
}

function nameOf(name: string | null | undefined, code: string | null | undefined): string {
  return name?.trim() || code?.trim() || '—';
}
