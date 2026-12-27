/**
 * Leave from the Stockkart Team app (team-app-requests-notices R1): the shapes of
 * `/api/v1/hr/worker/leave-requests/**`. The backend reuses My HR's self-service calls, so these
 * are the same DTOs as `GET /hr/me/leave` (`MyLeaveResponse`, `LeaveBalanceRow`,
 * `LeaveRequestResponse`, `LeavePreviewResponse`, `RequestLeaveRequest`). Days are decimals in
 * half-day steps; dates are `yyyy-MM-dd`; a leave year is `2026` or `2026-27`.
 */

/**
 * `LeaveRequestStatus`. `CANCEL_REQUESTED` is approved leave the employee asked to cancel: it still
 * counts as approved (register, payroll, balance, overlap) until an approver decides.
 */
export type LeaveRequestStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'CANCEL_REQUESTED';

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
  /** ISO instant the employee asked to cancel; kept on the CANCELLED row after an approval. */
  cancelRequestedAt?: string | null;
  /** The employee's note when asking to cancel. */
  cancelReason?: string | null;
  /** The approver's note on approving or refusing the cancellation. */
  cancelDecisionNote?: string | null;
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
  /** The type's "max days in a row"; null = no limit. */
  maxConsecutiveDays?: number | null;
  /** Working days of the run this request would make; null when the type has no limit. */
  consecutiveDays?: number | null;
  /** The run is over the limit: the server refuses the request (`HR_LEAVE_MAX_CONSECUTIVE`). */
  blocked?: boolean | null;
  blockedCode?: string | null;
  /** "Casual leave: at most 3 days in a row", shown word for word. */
  blockedMessage?: string | null;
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

/** `POST /hr/worker/leave-requests/{id}/cancel` body: the employee's optional note. */
export interface CancelLeaveRequest {
  note?: string | null;
}

/** `LeaveRequestValidator` limits. */
export const MAX_LEAVE_DAYS = 90;
export const MAX_LEAVE_TEXT_LENGTH = 500;

/**
 * A request the employee may still cancel (`LeaveService` LIVE statuses): a PENDING one is
 * cancelled at once, an APPROVED one becomes `CANCEL_REQUESTED` (see {@link cancelNeedsApproval}).
 */
export function isCancellable(status: LeaveRequestStatus): boolean {
  return status === 'PENDING' || status === 'APPROVED';
}

/** Cancelling this request only asks an approver (APPROVED → CANCEL_REQUESTED). */
export function cancelNeedsApproval(status: LeaveRequestStatus): boolean {
  return status === 'APPROVED';
}

/** The employee may withdraw their cancellation request (CANCEL_REQUESTED → APPROVED). */
export function isCancelWithdrawable(status: LeaveRequestStatus): boolean {
  return status === 'CANCEL_REQUESTED';
}
