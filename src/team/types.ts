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
