/**
 * Wire types for Stockkart Team (worker-app), 1:1 with `com.inventory.hr.rest.dto` and
 * `com.inventory.user.rest.dto` in `inventory-api` (`WorkerController` `/api/v1/hr/worker/**`,
 * `JoinRequestInboxController` `/api/v1/hr/join-requests/**`).
 * Shared by the Expo app (`apps/attendance`) and the manager UI (`core/hr`) so the two cannot drift.
 *
 * Conventions as in `types.ts`: instants are ISO strings, dates `yyyy-MM-dd`, times `HH:mm`
 * (Asia/Kolkata), enums travel as their constant names, ids are opaque 24-hex strings. Fields the
 * server may leave out or send as `null` are typed `?: T | null`.
 *
 * Nothing here can carry a token, photo bytes, pay, bank or UPI details, an Aadhaar or PAN number
 * (R8.9, R11.2): the photo travels as a URL the client fetches with its own session.
 */
import type { AttendanceSession, PairingState, PunchDirection } from './types.js';

// ── Enums (string-literal unions of the backend constants) ───────────────────

/**
 * Backend `WorkerJoinStatus`. `APPROVING` is the lock held inside the approval transaction; a
 * client never sees it after commit, but the union carries it so a row can be typed as received.
 */
export type WorkerJoinStatus = 'PENDING' | 'APPROVING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';

/** Backend `JoinOutcome`: how a request was closed (R4.8–R4.11). */
export type JoinOutcome = 'APPROVED_CREATED' | 'APPROVED_LINKED' | 'REJECTED' | 'WITHDRAWN';

/** Backend `UserRole` as the Stockkart Team app may meet it (`SUPER_USER` never reaches these endpoints). */
export type WorkerAccountRole = 'OWNER' | 'ADMIN' | 'MANAGER' | 'CASHIER' | 'WORKER' | 'SUPER_USER';

/** Backend `EmployeeStatus`. */
export type EmployeeStatus = 'ACTIVE' | 'EXITED';

/**
 * Backend `HrNotificationType`: the three HR-module leave types plus the four worker-app types
 * (R4.13, R8.7, R10.2), and the later additions. An approval in LINK mode sends
 * `JOIN_REQUEST_APPROVED` like any other (R10.2). `LEAVE_CANCEL_REQUESTED` and
 * `PROFILE_CHANGE_REQUESTED` go to approvers; `DEVICE_REPLACED`, `LEAVE_CANCEL_APPROVED`,
 * `LEAVE_CANCEL_KEPT`, `PROFILE_CHANGE_APPROVED`, `PROFILE_CHANGE_REJECTED` and
 * `ATTENDANCE_MARKED` (somebody marked their attendance by hand) to the worker. A
 * type this version does not know is rendered as plain text, never thrown.
 */
export type HrNotificationType =
  | 'LEAVE_REQUESTED'
  | 'LEAVE_APPROVED'
  | 'LEAVE_REJECTED'
  | 'JOIN_REQUEST_RECEIVED'
  | 'JOIN_REQUEST_APPROVED'
  | 'JOIN_REQUEST_REJECTED'
  | 'PROFILE_REQUESTED'
  | 'ATTENDANCE_REQUESTED'
  | 'ATTENDANCE_REQUEST_APPROVED'
  | 'ATTENDANCE_REQUEST_REJECTED'
  | 'NOTICE'
  | 'ATTENDANCE_CLOSING_SOON'
  | 'LEAVE_DEADLINE_SOON'
  | 'PAYROLL_REVIEW_OPEN'
  | 'PAYROLL_REVIEW_OVERDUE'
  | 'PAYSLIP_READY'
  | 'SALARY_PAID'
  | 'PAY_QUERY'
  | 'DEVICE_REPLACED'
  | 'LEAVE_CANCEL_REQUESTED'
  | 'LEAVE_CANCEL_APPROVED'
  | 'LEAVE_CANCEL_KEPT'
  | 'PROFILE_CHANGE_REQUESTED'
  | 'PROFILE_CHANGE_APPROVED'
  | 'PROFILE_CHANGE_REJECTED'
  | 'PRESENCE_AWAY'
  | 'PRESENCE_AWAY_SELF'
  | 'ATTENDANCE_MARKED';

/** The four notification types this feature adds, for exhaustive rendering tests. */
export const WORKER_NOTIFICATION_TYPES: readonly HrNotificationType[] = [
  'JOIN_REQUEST_RECEIVED',
  'JOIN_REQUEST_APPROVED',
  'JOIN_REQUEST_REJECTED',
  'PROFILE_REQUESTED',
];

/**
 * The module keys this app version knows (`WorkerModules.forShop`, design DD10). The server's list
 * is `string[]`: a key not in this union is shown as the "Update the app to use this" tile (R6.6).
 */
export type ModuleKey = 'ATTENDANCE' | 'HISTORY' | 'LEAVE' | 'NOTICES' | 'PAY' | 'PROFILE';

/** Every {@link ModuleKey}, in the order the server sends them today. */
export const MODULE_KEYS: readonly ModuleKey[] = [
  'ATTENDANCE',
  'HISTORY',
  'LEAVE',
  'NOTICES',
  'PAY',
  'PROFILE',
];

/** True when `key` is a {@link ModuleKey} this app version knows. */
export function isModuleKey(key: string): key is ModuleKey {
  return (MODULE_KEYS as readonly string[]).includes(key);
}

/**
 * The Team tiles a staff login may open in the app (team-app-manager R1.2), in server order. Like
 * {@link ModuleKey}, the server's list is `string[]` and an unknown key is the update tile.
 */
export type TeamModuleKey =
  | 'SCAN_CARD'
  | 'APPROVALS'
  | 'TEAM_TODAY'
  | 'LEAVE_CALENDAR'
  | 'EMPLOYEES'
  | 'NOTICES_SEND'
  | 'PAYROLL'
  | 'ADVANCES';

/** Every {@link TeamModuleKey}, in the order the server sends them. */
export const TEAM_MODULE_KEYS: readonly TeamModuleKey[] = [
  'SCAN_CARD',
  'APPROVALS',
  'TEAM_TODAY',
  'LEAVE_CALENDAR',
  'EMPLOYEES',
  'NOTICES_SEND',
  'PAYROLL',
  'ADVANCES',
];

/** True when `key` is a {@link TeamModuleKey} this app version knows. */
export function isTeamModuleKey(key: string): key is TeamModuleKey {
  return (TEAM_MODULE_KEYS as readonly string[]).includes(key);
}

/** Backend `HrPermission` names, as the server lists them in {@link TeamSection.permissions}. */
export type HrPermissionName =
  | 'VIEW_ATTENDANCE'
  | 'MARK_ATTENDANCE'
  | 'APPROVE_LEAVE'
  | 'VIEW_EMPLOYEES'
  | 'ADD_EDIT_EMPLOYEES'
  | 'VIEW_SALARIES'
  | 'RUN_PAYROLL'
  | 'RECORD_PAYMENTS'
  | 'MANAGE_ADVANCES'
  | 'MANAGE_SETTINGS'
  | 'SELF_CHECK_IN'
  | 'SEND_NOTICES';

/** `TeamSection.counts` (R1.3). */
export interface TeamCounts {
  /** Requests waiting that this login may decide, capped at 99. */
  approvals: number;
}

/**
 * `WorkerStateResponse.team` (team-app-manager R1): present for a staff login with at least one HR
 * permission other than SELF_CHECK_IN in its shop, whose plan has HR; null or absent otherwise.
 */
export interface TeamSection {
  shopId: string;
  shopName: string;
  /** Effective HR permissions in that shop; unknown names are ignored by the app. */
  permissions: string[];
  /** Server-computed Team tiles; keys the app does not know become the update tile. */
  modules: string[];
  counts: TeamCounts;
}

/** `WorkerStateResponse.state`, decided by the server in R6.1 order. */
export type WorkerState = 'NO_SHOP' | 'PENDING' | 'ACTIVE' | 'STAFF_NO_EMPLOYEE';

/** `ApproveJoinRequestRequest.mode` (R4.4). */
export type ApproveMode = 'CREATE' | 'LINK';

/** Why a bulk approve skipped a row: it has a possible match and needs a human choice (R4.6). */
export type BulkSkipReason = 'POSSIBLE_MATCH';

// ── Notifications (`HrNotificationResponse`, `HrAccountNotificationsResponse`) ─────

/** `HrNotificationResponse`: one inbox row; the text has names, shop names, dates and reasons only. */
export interface HrNotificationResponse {
  id: string;
  type: HrNotificationType;
  leaveRequestId?: string | null;
  /** The join request this is about (R4.13); null for other types. */
  joinRequestId?: string | null;
  /** Plain-English line written by the server. */
  text: string;
  /** ISO instant. */
  createdAt: string;
  read: boolean;
  /** The attendance request this is about; null for other types. */
  attendanceRequestId?: string | null;
  /** The notice this is about (NOTICE rows); null for other types. */
  noticeId?: string | null;
  /** The profile change request this is about (PROFILE_CHANGE_* rows); null for other types. */
  profileChangeRequestId?: string | null;
}

/**
 * `GET /api/v1/hr/worker/notifications` (`HrAccountNotificationsResponse`): the rows addressed to
 * the account across every shop, unread first then newest, at most 20, and the number still unread
 * (R10.1).
 */
export interface WorkerNotificationsResponse {
  items: HrNotificationResponse[];
  unread: number;
}

/** `POST /api/v1/hr/worker/notifications/{id}/read` response. */
export interface MarkNotificationReadResponse {
  read: boolean;
}

/** `POST /api/v1/hr/worker/notifications/read-all` response: how many rows turned read. */
export interface MarkAllNotificationsReadResponse {
  marked: number;
}

// ── Worker state (`GET /api/v1/hr/worker/me`) ────────────────────────────────

/** `WorkerStateResponse.account`: the signed-in account as the app shows it. */
export interface WorkerAccount {
  userId: string;
  name: string;
  email: string;
  /** 10 digits; may be null for a staff account created before the phone was required. */
  phone?: string | null;
  /** `/api/v1/users/{userId}/photo`, fetched with the session; null when no photo (R11.5). */
  photoUrl?: string | null;
  role: WorkerAccountRole;
}

/**
 * `JoinRequestSelfResponse`: the worker's own view of a request (`POST /join-requests`,
 * `POST /join-requests/{id}/withdraw`, `WorkerStateResponse.request`). Never carries the
 * snapshot: the worker already knows their own details.
 */
export interface JoinRequestSelfResponse {
  id: string;
  shopName: string;
  status: WorkerJoinStatus;
  /** ISO instant, server clock (R3.4). */
  requestedAt: string;
}

/** `WorkerStateResponse.lastOutcome`: the last decided request within 90 days, NO_SHOP only (R4.12). */
export interface JoinRequestOutcome {
  id: string;
  status: Extract<WorkerJoinStatus, 'REJECTED' | 'WITHDRAWN'>;
  shopName: string;
  /** The approver's reason, word for word; null when none was given (R4.7, R4.12). */
  reason?: string | null;
  /** ISO instant. */
  decidedAt: string;
}

/** `WorkerStateResponse.shop`, ACTIVE only. */
export interface WorkerShop {
  shopId: string;
  shopName: string;
}

/** `WorkerStateResponse.employee`, ACTIVE only: the linked employee, without pay or bank fields. */
export interface WorkerEmployee {
  employeeId: string;
  code: string;
  name: string;
  /** yyyy-MM-dd. */
  joinDate: string;
  status: EmployeeStatus;
}

/** `WorkerStateResponse.pairing`, ACTIVE only (R7.1). */
export interface WorkerPairing {
  state: PairingState;
  /** PAIRED only. */
  pairingId?: string | null;
}

/** `WorkerStateResponse.today`, ACTIVE only: the Attendance tile line (R6.5). */
export interface WorkerToday {
  /** Today's attendance day, yyyy-MM-dd, Asia/Kolkata. */
  date: string;
  /** HH:mm of the first punch today; null = "Not checked in". */
  in?: string | null;
  /** HH:mm of the last check-out today (the last even-numbered punch). */
  out?: string | null;
  /** IN when today has an even number of punches (none included), OUT when odd. */
  nextDirection: PunchDirection;
  /** Today's sessions, oldest first; `[]` when no punch today (team-app-fixes R13.7). */
  sessions?: AttendanceSession[] | null;
  /** Σ (out − in) over today's complete sessions after the break rule; null = none complete. */
  workedMinutes?: number | null;
}

/**
 * `WorkerStateResponse.nightDays`: a day whose hours cross midnight (employee-shifts S6.3). A time
 * before `nextMorningBefore` (`HH:mm`), or earlier than the one before it, is on the next morning;
 * until then on the next calendar date the work date is still `date`.
 */
export interface WorkerNightDay {
  /** yyyy-MM-dd. */
  date: string;
  nextMorningBefore: string;
}

/** `WorkerStateResponse.notifications`: the banner stack (R10.1). */
export interface WorkerNotificationsSummary {
  unread: number;
  /** Newest unread first, at most 3. */
  top: HrNotificationResponse[];
}

/**
 * `GET /api/v1/hr/worker/me` (`WorkerStateResponse`): everything the app needs to choose and draw
 * its screen (R6.1). The optional sections are present exactly as their comments say; `modules` is
 * `WorkerModules.forShop` when ACTIVE and `[]` otherwise (R6.4).
 */
export interface WorkerStateResponse {
  state: WorkerState;
  account: WorkerAccount;
  /** PENDING: the one open request. */
  request?: JoinRequestSelfResponse | null;
  /** NO_SHOP only: the last rejection or withdrawal within 90 days, if any. */
  lastOutcome?: JoinRequestOutcome | null;
  /** ACTIVE only. */
  shop?: WorkerShop | null;
  /** ACTIVE only. */
  employee?: WorkerEmployee | null;
  /** Server-computed; keys the app does not know become the update tile (R6.6). */
  modules: string[];
  /** ACTIVE only. */
  pairing?: WorkerPairing | null;
  /** ACTIVE only. */
  today?: WorkerToday | null;
  notifications: WorkerNotificationsSummary;
  /**
   * ACTIVE only: the notices not opened yet among the newest 50 `GET /hr/worker/notices` lists;
   * null otherwise, absent from older servers.
   */
  unreadNotices?: number | null;
  /**
   * Staff logins with HR rights (team-app-manager R1): the Team section. Comes with ACTIVE (a
   * manager who is also an employee) or STAFF_NO_EMPLOYEE (an owner with no employee record);
   * absent from older servers.
   */
  team?: TeamSection | null;
  /**
   * ACTIVE only: the days from today back to 7 days (the attendance-request window) whose hours
   * cross midnight, newest first (employee-shifts S6.3). Absent when no day does, and from older
   * servers: then every day's times are on the day itself.
   */
  nightDays?: WorkerNightDay[] | null;
  /** ISO instant. */
  serverTime: string;
}

// ── Join flow (`/api/v1/hr/worker/shops`, `/join-requests`) ──────────────────

/** One shop the owner's email owns (R3.2). */
export interface ShopLookupRow {
  shopId: string;
  shopName: string;
  /** First whitespace-separated token of the owner's account name. */
  ownerFirstName: string;
}

/**
 * `GET /api/v1/hr/worker/shops?ownerEmail=` (`ShopLookupResponse`): the shops owned by that
 * email, or an empty list for every kind of miss (R3.3, R11.4).
 */
export interface ShopLookupResponse {
  shops: ShopLookupRow[];
}

/** `POST /api/v1/hr/worker/join-requests` body. */
export interface CreateJoinRequestRequest {
  shopId: string;
}

// ── Profile (`/api/v1/hr/worker/profile`) ───────────────────────────────────

/**
 * `GET /api/v1/hr/worker/profile` (`WorkerProfileResponse`): the Profile screen (R8.1). Has no
 * salary, bank, UPI, payment-method or amount field by construction (R11.2).
 */
export interface WorkerProfileResponse {
  name: string;
  phone?: string | null;
  email: string;
  photoUrl?: string | null;
  /** ACTIVE only. */
  shopName?: string | null;
  /** ACTIVE only. */
  employeeCode?: string | null;
  /** ACTIVE only, yyyy-MM-dd. */
  joinDate?: string | null;
  /** True when the shop has asked for profile details (R8.7). */
  profileRequested: boolean;
  pairingState: PairingState;
  /** The name/phone change waiting for an approver; null when none (absent from older servers). */
  pendingChange?: ProfileChangeRequestResponse | null;
}

/** Backend `ProfileChangeStatus`. */
export type ProfileChangeStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';

/** The name and phone of a profile change, asked for or in force before it. */
export interface ProfileChangeValues {
  name?: string | null;
  phone?: string | null;
}

/**
 * `ProfileChangeRequestResponse`: a worker's name/phone change waiting for (or decided by) an
 * approver with `ADD_EDIT_EMPLOYEES`. At most one PENDING per employee; a new edit withdraws the
 * open one and opens another with a new id.
 */
export interface ProfileChangeRequestResponse {
  id: string;
  employeeId: string;
  /** Manager list and decisions only; null on the worker's own view. */
  employeeCode?: string | null;
  employeeName?: string | null;
  requested: ProfileChangeValues;
  /** The employee's values when the request was made or last replaced. */
  before: ProfileChangeValues;
  status: ProfileChangeStatus;
  /** ISO instants. */
  createdAt: string;
  updatedAt?: string | null;
  decidedAt?: string | null;
  decidedByUserId?: string | null;
  /** The approver's note. */
  note?: string | null;
}

/** `POST /api/v1/hr/profile-changes/{id}/approve` and `/reject` body: ≤ 500 characters. */
export interface DecideProfileChangeRequest {
  note?: string | null;
}

/** `PUT /api/v1/hr/worker/profile` and `PUT /api/v1/users/me/profile` body (R8.2). */
export interface UpdateWorkerProfileRequest {
  name: string;
  phone: string;
}

// ── Manager inbox (`/api/v1/hr/join-requests/**`) ───────────────────────────

/**
 * One row of the Join requests tab (`JoinRequestRow`): the snapshot as submitted, when it was
 * made, its status, and whether an employee of the shop looks like the same person; nothing else
 * (R4.2, R11.3). `photoUrl` is `/api/v1/users/{userId}/photo` when the account has a photo.
 */
export interface JoinRequestRow {
  id: string;
  name: string;
  phone: string;
  email: string;
  photoUrl?: string | null;
  /** ISO instant, server clock. */
  requestedAt: string;
  status: WorkerJoinStatus;
  /** True when the detail would show a {@link PossibleMatch}; bulk approve skips such rows (R4.6). */
  hasPossibleMatch: boolean;
}

/** `JoinRequestDetail.possibleMatch`: the shop employee with the same email or phone (R4.3). */
export interface PossibleMatch {
  employeeId: string;
  code: string;
  name: string;
  status: EmployeeStatus;
  /** True when the employee is already linked to a login. */
  linked: boolean;
}

/** `GET /api/v1/hr/join-requests/{id}` (`JoinRequestDetail`). */
export interface JoinRequestDetail extends JoinRequestRow {
  possibleMatch?: PossibleMatch | null;
}

/**
 * `GET /api/v1/hr/join-requests?status=&page=&size=` (`JoinRequestsPageResponse`), newest first.
 * The paging fields sit at the top level; this response does not use the `PageMeta` block of the
 * HR staff pages.
 */
export interface JoinRequestsPageResponse {
  items: JoinRequestRow[];
  /** Pending join requests for the shop, for the tab label (R4.1). */
  pendingCount: number;
  /** Zero-based page echoed back. */
  page: number;
  /** Page size used. */
  size: number;
  /** Rows in the requested status for the shop. */
  totalItems: number;
  totalPages: number;
}

/** `POST /api/v1/hr/join-requests/{id}/approve` body; `employeeId` is required with `LINK` (R4.4). */
export interface ApproveJoinRequestRequest {
  mode: ApproveMode;
  employeeId?: string | null;
}

/** `POST /api/v1/hr/join-requests/{id}/reject` body: 0–200 characters, blank = no reason (R4.7). */
export interface RejectJoinRequestRequest {
  reason?: string | null;
}

/** `JoinRequestDecision`: the answer to approve and reject (R4.5, R4.8–R4.10). */
export interface JoinRequestDecision {
  id: string;
  outcome: JoinOutcome;
  /** Approvals only: the created or linked employee. */
  employeeId?: string | null;
}

/** `POST /api/v1/hr/join-requests/bulk/approve` and `/bulk/reject` body (≤ 50 ids). */
export interface BulkJoinRequest {
  ids: string[];
  /** Reject only. */
  reason?: string | null;
}

/** One row bulk approve left Pending because it has a possible match (R4.6). */
export interface BulkJoinSkipped {
  id: string;
  reason: BulkSkipReason;
}

/** One row whose decision was refused; `message` is the server text, shown word for word. */
export interface BulkJoinFailed {
  id: string;
  message: string;
}

/** `BulkJoinResult`: `approved + skipped + failed` partition the selection (R4.6, Property 8). */
export interface BulkJoinResult {
  /** Number decided (approved, or rejected for bulk reject). */
  approved: number;
  skipped: BulkJoinSkipped[];
  failed: BulkJoinFailed[];
}
