/**
 * Fakes for the Team tile tests (`src/modules/{Approvals,TeamToday,Employees}Module.test.tsx` and
 * the screen catalogue): the Team half of the account client as `vi.fn` spies with one of each
 * kind of request, a register with every kind of day, two employees, and a `ShellActions` spy.
 */
import { vi } from 'vitest';

import type {
  AttendanceRequestResponse,
  JoinRequestDetail,
  PairingCodeResponse,
  PairingStateResponse,
  ProfileChangeRequestResponse,
} from '@stockkart/attendance-protocol';

import type { AppDeps } from '../src/app/deps';
import type { ShellActions } from '../src/app/useAppState';
import type { StoredWorkerState } from '../src/state/authStore';
import type {
  TeamDailyRegister,
  TeamDayRow,
  TeamEmployee,
  TeamLeaveRequest,
} from '../src/team/types';

export const ALL_PERMISSIONS = [
  'VIEW_ATTENDANCE',
  'MARK_ATTENDANCE',
  'APPROVE_LEAVE',
  'VIEW_EMPLOYEES',
  'ADD_EDIT_EMPLOYEES',
];

export function teamState(permissions: string[] = ALL_PERMISSIONS): StoredWorkerState {
  return {
    state: 'STAFF_NO_EMPLOYEE',
    modules: [],
    team: {
      shopId: 's1',
      shopName: 'Fix Test Store',
      permissions,
      modules: ['APPROVALS', 'TEAM_TODAY', 'EMPLOYEES'],
      counts: { approvals: 5 },
    },
  };
}

export const LEAVE: TeamLeaveRequest = {
  id: 'l1',
  employeeId: 'e1',
  employeeName: 'Ravi Kumar',
  leaveTypeName: 'Casual',
  fromDate: '2027-01-04',
  toDate: '2027-01-05',
  halfDay: false,
  days: 2,
  reason: 'Family function',
  status: 'PENDING',
  createdAt: '2026-12-24T09:00:00Z',
};

export const CANCEL: TeamLeaveRequest = {
  ...LEAVE,
  id: 'c1',
  employeeId: 'e2',
  employeeName: 'Asha Devi',
  fromDate: '2026-12-30',
  toDate: '2026-12-30',
  days: 1,
  status: 'CANCEL_REQUESTED',
  createdAt: '2026-12-20T09:00:00Z',
  cancelRequestedAt: '2026-12-26T09:00:00Z',
};

export const ATTENDANCE: AttendanceRequestResponse = {
  id: 'a1',
  employeeId: 'e2',
  employeeName: 'Asha Devi',
  date: '2026-12-26',
  checkIn: '09:00',
  checkOut: '18:00',
  reason: 'FORGOT',
  note: 'Phone at home',
  status: 'PENDING',
  createdAt: '2026-12-26T12:00:00Z',
};

export const CHANGE: ProfileChangeRequestResponse = {
  id: 'p1',
  employeeId: 'e2',
  employeeName: 'Asha Devi',
  requested: { name: 'Asha Devi Rao' },
  before: { name: 'Asha Devi', phone: '9876500003' },
  status: 'PENDING',
  createdAt: '2026-12-25T10:00:00Z',
} as ProfileChangeRequestResponse;

export const JOIN: JoinRequestDetail = {
  id: 'j1',
  name: 'Meena',
  phone: '9876500009',
  email: 'meena@example.in',
  requestedAt: '2026-12-27T08:00:00Z',
  status: 'PENDING',
  hasPossibleMatch: true,
  possibleMatch: {
    employeeId: 'e3',
    code: 'EMP-003',
    name: 'Meena K',
    status: 'ACTIVE',
    linked: false,
  },
};

function day(extra: Partial<TeamDayRow>): TeamDayRow {
  return {
    employeeId: 'e1',
    code: 'EMP-001',
    name: 'Ravi Kumar',
    date: '2026-12-27',
    status: 'UNMARKED',
    halfDayLeave: false,
    late: false,
    locked: false,
    ...extra,
  };
}

export const REGISTER: TeamDailyRegister = {
  date: '2026-12-27',
  locked: false,
  rows: [
    day({
      status: 'PRESENT',
      sessions: [{ in: '09:00', out: '13:05' }, { in: '14:00' }],
      workedMinutes: 245,
      late: true,
    }),
    day({
      employeeId: 'e2',
      code: 'EMP-002',
      name: 'Asha Devi',
      status: 'PRESENT',
      sessions: [{ in: '18:30' }],
      missingCheckOut: true,
    }),
    day({ employeeId: 'e3', code: 'EMP-003', name: 'Meena K', markReasonRequired: true }),
    day({ employeeId: 'e4', code: 'EMP-004', name: 'Sunil', status: 'LEAVE' }),
  ],
};

export const EMPLOYEES: TeamEmployee[] = [
  {
    id: 'e1',
    code: 'EMP-001',
    name: 'Ravi Kumar',
    phone: '9876500002',
    designation: 'Cashier',
    status: 'ACTIVE',
    appPaired: true,
    joinDate: '2026-01-01',
  },
  { id: 'e2', code: 'EMP-002', name: 'Asha Devi', phone: null, status: 'ACTIVE', appPaired: false },
];

export const PAIRED: PairingStateResponse = {
  state: 'PAIRED',
  phoneModel: 'Redmi Note 12',
  pairedAt: '2026-12-25T10:00:00Z',
};

export const CODE: PairingCodeResponse = {
  code: 'ABCD2345',
  qrPayload: 'https://stockkart.in/attendance/pair#ABCD2345',
  expiresAt: '2026-12-27T10:15:00Z',
};

export function teamHarness() {
  const account = {
    teamLeaveRequests: vi.fn(async (status: string) => ({
      items: status === 'PENDING' ? [LEAVE] : [CANCEL],
      page: { page: 0, size: 100, totalItems: 1, totalPages: 1 },
    })),
    teamDecideLeave: vi.fn(async () => LEAVE),
    teamAttendanceRequests: vi.fn(async () => ({
      items: [ATTENDANCE],
      page: 0,
      size: 100,
      totalItems: 1,
      pending: 1,
    })),
    teamDecideAttendanceRequest: vi.fn(async () => ATTENDANCE),
    teamProfileChanges: vi.fn(async () => [CHANGE]),
    teamDecideProfileChange: vi.fn(async () => CHANGE),
    teamJoinRequests: vi.fn(async () => ({
      items: [JOIN],
      pendingCount: 1,
      page: 0,
      size: 50,
      totalItems: 1,
      totalPages: 1,
    })),
    teamJoinRequest: vi.fn(async () => JOIN),
    teamApproveJoin: vi.fn(async () => ({ id: 'j1' })),
    teamRejectJoin: vi.fn(async () => ({ id: 'j1' })),
    teamDaily: vi.fn(async () => REGISTER),
    teamSaveDays: vi.fn(async (rows: { employeeId: string; date: string }[]) =>
      rows.map((r) => ({
        ...(REGISTER.rows.find((x) => x.employeeId === r.employeeId) ?? REGISTER.rows[0]),
        status: 'PRESENT' as const,
      })),
    ),
    teamMarkUnmarkedPresent: vi.fn(async () => ({ marked: 1 })),
    teamEmployees: vi.fn(async () => ({
      items: EMPLOYEES,
      page: { page: 0, size: 20, totalItems: 2, totalPages: 1 },
    })),
    teamEmployee: vi.fn(async (id: string) => EMPLOYEES.find((e) => e.id === id) ?? EMPLOYEES[0]),
    teamPairing: vi.fn(async () => PAIRED),
    teamPairingCode: vi.fn(async () => CODE),
    teamUnpair: vi.fn(async (): Promise<PairingStateResponse> => ({ state: 'NOT_PAIRED' })),
    teamRequestProfile: vi.fn(async () => ({
      ...EMPLOYEES[0],
      profileRequestedAt: '2026-12-27T10:00:00Z',
    })),
  };
  const shell: ShellActions = {
    refresh: vi.fn(async () => undefined),
    apply: vi.fn(async () => undefined),
    handleError: vi.fn(() => false),
    confirm: vi.fn(async () => true),
  };
  const openUrl = vi.fn(async () => undefined);
  const deps = { account, openUrl } as unknown as AppDeps;
  return { deps, shell, account, openUrl };
}
