/**
 * Attendance requests (team-app-requests-notices R2): a worker who could not check in with the app
 * asks a manager to mark today or one of the last 7 days. Shapes of
 * `/api/v1/hr/worker/attendance-requests/**` (app) and `/api/v1/hr/attendance-requests/**` (web).
 * Dates are `yyyy-MM-dd`, times `HH:mm` (Asia/Kolkata).
 */

import type { AttendanceSession } from './types.js';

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
  /**
   * Several sessions asked for (team-app-fixes R13.6); null for a single-pair request, then read
   * `checkIn` / `checkOut`. With sessions, `checkIn` = first in and `checkOut` = last out.
   */
  sessions?: AttendanceSession[] | null;
  /** The sessions a manager approved; null for a single-pair approval. */
  approvedSessions?: AttendanceSession[] | null;
  decisionNote?: string | null;
  decidedAt?: string | null;
  createdAt?: string | null;
  /**
   * The person's hours on `date` cross midnight (employee-shifts S6.3): a time before this
   * (`HH:mm`), or earlier than the one before it, is on the next morning. Null or absent (older
   * servers) = same-day hours.
   */
  nextMorningBefore?: string | null;
}

/** `POST /hr/worker/attendance-requests` body. At least one time. */
export interface CreateAttendanceRequestRequest {
  date: string;
  checkIn?: string | null;
  checkOut?: string | null;
  reason: AttendanceRequestReason;
  note?: string | null;
  /**
   * 1–10 sessions instead of one pair; when sent, `checkIn` / `checkOut` are ignored. Only the last
   * may lack `out`; each time later than the one before (no minimum gap).
   */
  sessions?: AttendanceSession[] | null;
}

/** `POST /hr/attendance-requests/{id}/approve|reject` body. */
export interface DecideAttendanceRequestRequest {
  /** Approve only; null = the asked time. */
  checkIn?: string | null;
  checkOut?: string | null;
  note?: string | null;
  /** Approve only: sessions to mark instead of the asked ones; wins over `checkIn` / `checkOut`. */
  sessions?: AttendanceSession[] | null;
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
