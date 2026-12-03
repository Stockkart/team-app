/**
 * Attendance requests (team-app-requests-notices R2): a worker who could not check in with the app
 * asks a manager to mark today or one of the last 7 days. Shapes of
 * `/api/v1/hr/worker/attendance-requests/**` (app) and `/api/v1/hr/attendance-requests/**` (web).
 * Dates are `yyyy-MM-dd`, times `HH:mm` (Asia/Kolkata).
 */

/** `AttendanceRequestStatus`. */
export type AttendanceRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';

/** `AttendanceRequestReason`; OTHER needs a note. */
export type AttendanceRequestReason = 'NO_INTERNET' | 'PHONE_NOT_WORKING' | 'FORGOT' | 'OTHER';

/** Every reason, in the order the form offers them. */
export const ATTENDANCE_REQUEST_REASONS: readonly AttendanceRequestReason[] = [
  'NO_INTERNET',
  'PHONE_NOT_WORKING',
  'FORGOT',
  'OTHER',
];

/** `AttendanceRequestResponse`. */
export interface AttendanceRequestResponse {
  id: string;
  employeeId: string;
  employeeCode?: string | null;
  employeeName?: string | null;
  date: string;
  checkIn?: string | null;
  checkOut?: string | null;
  reason: AttendanceRequestReason;
  note?: string | null;
  status: AttendanceRequestStatus;
  /** The times a manager approved; set only when APPROVED. */
  approvedCheckIn?: string | null;
  approvedCheckOut?: string | null;
  decisionNote?: string | null;
  decidedAt?: string | null;
  createdAt?: string | null;
}

/** `POST /hr/worker/attendance-requests` body. At least one time. */
export interface CreateAttendanceRequestRequest {
  date: string;
  checkIn?: string | null;
  checkOut?: string | null;
  reason: AttendanceRequestReason;
  note?: string | null;
}

/** `POST /hr/attendance-requests/{id}/approve|reject` body. */
export interface DecideAttendanceRequestRequest {
  /** Approve only; null = the asked time. */
  checkIn?: string | null;
  checkOut?: string | null;
  note?: string | null;
}

/** `GET /hr/attendance-requests` (web). */
export interface AttendanceRequestsPageResponse {
  items: AttendanceRequestResponse[];
  page: number;
  size: number;
  totalItems: number;
  /** The shop's waiting requests, for the tab badge. */
  pending: number;
}

/** `AttendanceRequestService` limits. */
export const ATTENDANCE_REQUEST_MAX_DAYS_BACK = 7;
export const ATTENDANCE_REQUEST_MAX_NOTE = 200;
