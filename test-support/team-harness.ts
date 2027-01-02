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
  PunchStaffCardRequest,
  ScannedStaffCardResponse,
} from '@stockkart/attendance-protocol';

import type { AppDeps } from '../src/app/deps';
import type { ShellActions } from '../src/app/useAppState';
import type { StoredWorkerState } from '../src/state/authStore';
import type {
  TeamAdvance,
  TeamDailyRegister,
  TeamDayRow,
  TeamEmployee,
  TeamLeavePreview,
  TeamLeaveRequest,
  TeamMonthRegister,
  TeamPayrollRun,
} from '../src/team/types';
import type { HrNotificationResponse, NoticeResponse } from '@stockkart/attendance-protocol';

export const ALL_PERMISSIONS = [
  'VIEW_ATTENDANCE',
  'MARK_ATTENDANCE',
  'APPROVE_LEAVE',
  'VIEW_EMPLOYEES',
  'ADD_EDIT_EMPLOYEES',
  'VIEW_SALARIES',
  'RUN_PAYROLL',
  'MANAGE_ADVANCES',
  'SEND_NOTICES',
];

export function teamState(permissions: string[] = ALL_PERMISSIONS): StoredWorkerState {
  return {
    state: 'STAFF_NO_EMPLOYEE',
    modules: [],
    team: {
      shopId: 's1',
      shopName: 'Fix Test Store',
      permissions,
      modules: [
        'SCAN_CARD',
        'APPROVALS',
        'TEAM_TODAY',
        'LEAVE_CALENDAR',
        'EMPLOYEES',
        'NOTICES_SEND',
        'PAYROLL',
        'ADVANCES',
      ],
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

/** December 2026 (named by the month it ends): Ravi off 28–29 Dec, Asha a half day on 30 Dec. */
export const MONTH: TeamMonthRegister = {
  period: '2026-12',
  locked: false,
  dates: ['2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'],
  rows: [
    {
      employeeId: 'e1',
      code: 'EMP-001',
      name: 'Ravi Kumar',
      cells: [
        { status: 'LEAVE' },
        { status: 'PRESENT' },
        { status: 'LEAVE' },
        { status: 'LEAVE' },
        { status: 'UNMARKED' },
      ],
    },
    {
      employeeId: 'e2',
      code: 'EMP-002',
      name: 'Asha Devi',
      cells: [
        { status: 'PRESENT' },
        { status: 'PRESENT' },
        { status: 'UNMARKED' },
        { status: 'UNMARKED' },
        { status: 'PRESENT', halfDayLeave: true },
      ],
    },
  ],
};

export const SENT: NoticeResponse = {
  id: 'n1',
  title: 'Shop closed on 1 Jan',
  body: 'We open again on 2 Jan.',
  important: true,
  audience: 'EVERYONE',
  status: 'ACTIVE',
  sentByName: 'Fix Owner',
  createdAt: '2026-12-26T05:30:00Z',
  recipientCount: 2,
  readCount: 1,
  recipients: [
    { employeeId: 'e1', name: 'Ravi Kumar', read: true },
    { employeeId: 'e2', name: 'Asha Devi', read: false },
  ],
};

export const RUNS: TeamPayrollRun[] = [
  {
    id: 'r12',
    period: '2026-12',
    status: 'DRAFT',
    totals: { gross: 36000, deductions: 0, net: 36000, employeeCount: 2 },
  },
  {
    id: 'r11',
    period: '2026-11',
    status: 'FINALISED',
    totals: { gross: 35100, deductions: 0, net: 35100, employeeCount: 2 },
  },
];

export const RUN_DETAIL: TeamPayrollRun = {
  ...RUNS[1],
  fromDate: '2026-11-01',
  toDate: '2026-11-30',
  lines: [
    {
      id: 'x1',
      employeeId: 'e1',
      employeeSnapshot: { name: 'Ravi Kumar', code: 'EMP-001' },
      net: 17700,
      paymentStatus: 'PAID',
    },
    {
      id: 'x2',
      employeeId: 'e2',
      employeeSnapshot: { name: 'Asha Devi', code: 'EMP-002' },
      net: 17400,
      paymentStatus: 'PENDING',
    },
  ],
};

export const PAY_QUESTION: HrNotificationResponse = {
  id: 'q1',
  type: 'PAY_QUERY',
  text: 'Asha Devi about November 2026: I was present on 10 Nov',
  createdAt: '2026-12-02T10:00:00Z',
  read: false,
};

export const ADVANCES: TeamAdvance[] = [
  {
    id: 'v1',
    employeeId: 'e1',
    employeeName: 'Ravi Kumar',
    date: '2026-10-01',
    amount: 5000,
    monthlyDeduction: 1000,
    paidBy: 'CASH',
    status: 'ACTIVE',
    recovered: 5000,
    outstanding: 0,
  },
  {
    id: 'v2',
    employeeId: 'e2',
    employeeName: 'Asha Devi',
    date: '2026-12-10',
    amount: 3000,
    monthlyDeduction: 1000,
    paidBy: 'UPI',
    status: 'ACTIVE',
    recovered: 0,
    outstanding: 3000,
  },
];

export const CARD: ScannedStaffCardResponse = {
  employeeId: 'e7',
  code: 'EMP-007',
  name: 'Mohan Das',
  nextDirection: 'IN',
  sessions: [],
  time: '09:41',
};

export function teamHarness() {
  const account = {
    teamScanCard: vi.fn(async () => CARD),
    teamPunchCard: vi.fn(
      async (body: PunchStaffCardRequest): Promise<ScannedStaffCardResponse> => ({
        ...CARD,
        punched: body.direction,
      }),
    ),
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
    teamMonth: vi.fn(async () => MONTH),
    teamLeaveTypes: vi.fn(async () => [
      { id: 't1', name: 'Casual', paid: true, active: true },
      { id: 't2', name: 'Sick', paid: true, active: true },
    ]),
    teamLeavePreview: vi.fn(
      async (): Promise<TeamLeavePreview> => ({
        days: 2,
        paid: true,
        available: 11,
        exceedsBalance: false,
      }),
    ),
    teamRecordLeave: vi.fn(async () => LEAVE),
    teamNotices: vi.fn(async () => ({ items: [SENT], page: 0, size: 20, totalItems: 1 })),
    teamNotice: vi.fn(async () => SENT),
    teamNoticeRecipients: vi.fn(async () => [
      { employeeId: 'e1', name: 'Ravi Kumar', read: false },
      { employeeId: 'e2', name: 'Asha Devi', read: false },
    ]),
    teamSendNotice: vi.fn(async () => SENT),
    teamWithdrawNotice: vi.fn(async () => ({ ...SENT, status: 'WITHDRAWN' as const })),
    teamPayrollRuns: vi.fn(async () => RUNS),
    teamPayrollRun: vi.fn(async (id: string) =>
      id === 'r11' ? RUN_DETAIL : { ...RUNS[0], lines: [] },
    ),
    teamPayrollUnmarked: vi.fn(async () => ({
      period: '2026-12',
      employees: [{ employeeId: 'e2', code: 'EMP-002', name: 'Asha Devi', dates: ['2026-12-28'] }],
    })),
    teamAdvances: vi.fn(async () => ADVANCES),
    teamRecordAdvance: vi.fn(async () => ADVANCES[1]),
    notifications: vi.fn(async () => ({ items: [PAY_QUESTION], unread: 1 })),
    markRead: vi.fn(async () => ({ read: true })),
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
  let ids = 0;
  const randomUUID = () => `uuid-${++ids}`;
  const deps = { account, openUrl, randomUUID } as unknown as AppDeps;
  return { deps, shell, account, openUrl };
}
