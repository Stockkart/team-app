/**
 * Leave from the Stockkart Team app (team-app-requests-notices R1): the shapes of
 * `/api/v1/hr/worker/leave-requests/**`. The backend reuses My HR's self-service calls, so these
 * are the same DTOs as `GET /hr/me/leave` (`MyLeaveResponse`, `LeaveBalanceRow`,
 * `LeaveRequestResponse`, `LeavePreviewResponse`, `RequestLeaveRequest`). Days are decimals in
 * half-day steps; dates are `yyyy-MM-dd`; a leave year is `2026` or `2026-27`.
 */

/** `LeaveRequestStatus`. */
export type LeaveRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

/** `LeaveOrigin`: asked by the employee, or recorded by a manager. */
export type LeaveOrigin = 'SELF_SERVICE' | 'RECORDED';

/** `LeaveBalanceRow.Balance`: one leave type of one employee for one leave year. */
export interface LeaveBalance {
  leaveTypeId: string;
  leaveTypeName: string;
  paid: boolean;
  /** Cut down in the year the employee joined; null = no limit. */
  quota?: number | null;
  used: number;
  /** quota − used; null = no limit. */
  available?: number | null;
}

/** `LeaveBalanceRow`: the employee's balances for a leave year. */
export interface LeaveBalanceRow {
  employeeId: string;
  code: string;
  name: string;
  leaveYear: string;
  balances: LeaveBalance[];
}

/** `LeaveRequestResponse`. */
export interface LeaveRequestResponse {
  id: string;
  employeeId: string;
  employeeCode?: string | null;
  employeeName?: string | null;
  leaveTypeId: string;
  leaveTypeName?: string | null;
  fromDate: string;
  toDate: string;
  halfDay: boolean;
  /** Working days the leave covers. */
  days: number;
  reason?: string | null;
  /** The approver's note on a decision. */
  decisionNote?: string | null;
  status: LeaveRequestStatus;
  origin?: LeaveOrigin | null;
  requestedByUserId?: string | null;
  decidedAt?: string | null;
  decidedByUserId?: string | null;
  leaveYear?: string | null;
  createdAt?: string | null;
}

/** `GET /hr/worker/leave-requests?year=`: balances (null when not employed that year) and requests. */
export interface MyLeaveResponse {
  balances?: LeaveBalanceRow | null;
  /** Newest first, at most 100. */
  requests: LeaveRequestResponse[];
}

/** `GET /hr/worker/leave-requests/preview`: what a request would cost before it is sent. */
export interface LeavePreviewResponse {
  days: number;
  paid: boolean;
  /** Balance left before this request; null = no limit. */
  available?: number | null;
  /** A paid type over its balance: the server refuses it (`HR_LEAVE_BALANCE_EXCEEDED`). */
  exceedsBalance: boolean;
  leaveYear: string;
}

/** `POST /hr/worker/leave-requests` body (`RequestLeaveRequest`). */
export interface RequestLeaveRequest {
  leaveTypeId: string;
  fromDate: string;
  toDate: string;
  /** Single-day leave only; null = full day. */
  halfDay?: boolean | null;
  reason?: string | null;
}

/** `LeaveRequestValidator` limits. */
export const MAX_LEAVE_DAYS = 90;
export const MAX_LEAVE_TEXT_LENGTH = 500;

/** A request the employee may still cancel (`LeaveService` LIVE statuses). */
export function isCancellable(status: LeaveRequestStatus): boolean {
  return status === 'PENDING' || status === 'APPROVED';
}
