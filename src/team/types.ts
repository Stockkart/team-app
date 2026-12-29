/**
 * The web HR answers the Team tiles read (team-app-manager design 5.2). The app calls the same
 * `/api/v1/hr/**` routes as the web with its Bearer token, so the shapes are the web's
 * (`inventory-platform` `core/hr/src/model`); only the fields the app uses are listed. Types that
 * the protocol package already carries (join requests, profile changes, attendance requests,
 * pairing) come from there.
 */
import type {
  AttendanceSession,
  ManualMarkReason,
  PunchFlag,
} from '@stockkart/attendance-protocol';

/** `PageMeta` of the HR staff pages. */
export interface PageMeta {
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export type LeaveRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'CANCEL_REQUESTED';

/** `LeaveRequestResponse` (web). */
export interface TeamLeaveRequest {
  id: string;
  employeeId: string;
  employeeCode?: string | null;
  employeeName?: string | null;
  leaveTypeName?: string | null;
  fromDate: string;
  toDate: string;
  halfDay: boolean;
  days: number;
  reason?: string | null;
  status: LeaveRequestStatus;
  createdAt?: string | null;
  cancelRequestedAt?: string | null;
}

export interface TeamLeaveRequestsPage {
  items: TeamLeaveRequest[];
  page: PageMeta;
}

/** `DayStatus` (web). */
export type DayStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'HALF_DAY'
  | 'LEAVE'
  | 'WEEK_OFF'
  | 'HOLIDAY'
  | 'UNMARKED'
  | 'NOT_EMPLOYED';

/** Status accepted by `PUT /hr/attendance/days`. */
export type SaveAttendanceStatus = 'PRESENT' | 'ABSENT' | 'HALF_DAY' | 'WEEK_OFF' | 'HOLIDAY';

/** `AttendanceRowResponse` (web): one resolved employee-day of the daily register. */
export interface TeamDayRow {
  employeeId: string;
  code: string;
  name: string;
  designation?: string | null;
  date: string;
  status: DayStatus;
  halfDayLeave: boolean;
  late: boolean;
  inTime?: string | null;
  outTime?: string | null;
  sessions?: AttendanceSession[] | null;
  workedMinutes?: number | null;
  breakDeductedMinutes?: number | null;
  lateFromBreak?: boolean | null;
  /** Away alerts (away-alerts L4.4): stretches outside the shop area that counted; none = absent. */
  awaySessions?: { from: string; to?: string | null }[] | null;
  awayMinutes?: number | null;
  punchSessions?: AttendanceSession[] | null;
  missingCheckOut?: boolean | null;
  flags?: PunchFlag[] | null;
  note?: string | null;
  markedAt?: string | null;
  locked: boolean;
  markSource?: string | null;
  markReasonRequired?: boolean | null;
  noPunchYet?: boolean | null;
}

/** `DailyRegisterResponse` (web). */
export interface TeamDailyRegister {
  date: string;
  locked: boolean;
  rows: TeamDayRow[];
}

/** One row of `SaveAttendanceDaysRequest` (web). */
export interface TeamSaveDayRow {
  employeeId: string;
  date: string;
  status: SaveAttendanceStatus;
  sessions?: AttendanceSession[] | null;
  note?: string | null;
  reason?: ManualMarkReason | null;
  reasonText?: string | null;
}

/** `MarkUnmarkedPresentResponse` (web). */
export interface TeamMarkUnmarkedResult {
  marked: number;
}

/** `EmployeeResponse` (web), the fields the Team tiles show; salary fields are never read. */
export interface TeamEmployee {
  id: string;
  code: string;
  name: string;
  phone?: string | null;
  designation?: string | null;
  userId?: string | null;
  joinDate?: string | null;
  status: 'ACTIVE' | 'EXITED';
  appPaired?: boolean | null;
  profileRequestedAt?: string | null;
}

export interface TeamEmployeesPage {
  items: TeamEmployee[];
  page: PageMeta;
}

// ---- phase 2 (team-app-manager R9–R12) --------------------------------------------------------

/** One cell of the month register (web `MonthRegisterCell`). */
export interface TeamMonthCell {
  status: DayStatus;
  halfDayLeave?: boolean | null;
  future?: boolean | null;
}

/** One employee of the month register (web `MonthRegisterRow`), cells in `dates` order. */
export interface TeamMonthRow {
  employeeId: string;
  code: string;
  name: string;
  cells: TeamMonthCell[];
}

/** `GET /hr/attendance/month?period=` (web `MonthRegisterResponse`). */
export interface TeamMonthRegister {
  period: string;
  locked: boolean;
  dates: string[];
  rows: TeamMonthRow[];
}

/** `LeaveTypeResponse` (web). */
export interface TeamLeaveType {
  id: string;
  name: string;
  paid?: boolean | null;
  active?: boolean | null;
}

/** `RecordLeaveRequest` (web): leave recorded for someone, approved at once. */
export interface TeamRecordLeave {
  employeeId: string;
  leaveTypeId: string;
  fromDate: string;
  toDate: string;
  halfDay?: boolean | null;
  reason?: string | null;
}

/** `LeavePreviewResponse` (web), the fields the record form shows. */
export interface TeamLeavePreview {
  days: number;
  paid: boolean;
  available?: number | null;
  exceedsBalance: boolean;
  blocked?: boolean | null;
  blockedMessage?: string | null;
}

export type PayrollRunStatus = 'DRAFT' | 'FINALISING' | 'FINALISED' | 'REOPENING';

/** `PayrollRunResponse` (web), list and detail. */
export interface TeamPayrollRun {
  id: string;
  period: string;
  fromDate?: string | null;
  toDate?: string | null;
  status: PayrollRunStatus;
  totals?: { gross: number; deductions: number; net: number; employeeCount: number } | null;
  finalisedAt?: string | null;
  lines?:
    | {
        id: string;
        employeeId: string;
        employeeSnapshot: { name: string; code: string };
        net: number;
        paymentStatus?: 'PENDING' | 'PAYING' | 'PAID' | 'UNDOING' | null;
      }[]
    | null;
}

/** `UnmarkedDaysResponse` (web). */
export interface TeamUnmarkedDays {
  period: string;
  employees: { employeeId: string; code: string; name: string; dates: string[] }[];
}

export type HrPaymentMethod = 'CASH' | 'BANK' | 'UPI';

/** `AdvanceResponse` (web). */
export interface TeamAdvance {
  id: string;
  employeeId: string;
  employeeCode?: string | null;
  employeeName?: string | null;
  date: string;
  amount: number;
  monthlyDeduction: number;
  paidBy: HrPaymentMethod;
  note?: string | null;
  status: 'ACTIVE' | 'CANCELLED';
  recovered: number;
  outstanding: number;
}

/** `RecordAdvanceRequest` (web). */
export interface TeamRecordAdvance {
  employeeId: string;
  date: string;
  amount: number;
  monthlyDeduction: number;
  paidBy: HrPaymentMethod;
  note?: string | null;
}
