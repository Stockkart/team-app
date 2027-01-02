/**
 * The Stockkart Team HTTP client for everything the app does with its **login** (worker-app
 * design DD3, DD16; R1.6, R9.1, R9.2): `/api/v1/auth/*`, `/api/v1/hr/worker/**` and
 * `/api/v1/users/me/*`. It is the Bearer half of the app's two clients; `AppClient` is the
 * device-envelope half. The two share `./transport.ts` and never mix credentials:
 *
 * - every call here that needs a session carries `Authorization: Bearer <token>` and nothing
 *   else that identifies the phone: no `X-Pairing-Id`, `X-Request-Timestamp`, `X-Request-Nonce`
 *   or `X-Request-Signature`, ever (R9.1, Property 21);
 * - the sign-in and sign-up calls carry no credential at all;
 * - the token is read from the injected {@link TokenSource} (the app passes `AuthStore`, which
 *   keeps it in `expo-secure-store`, R9.2) at the moment of each call and is never kept here.
 *
 * Answers follow the transport's rules: `NotReachable` for no answer, `ServerRefusal` for a 4xx
 * with the envelope, and `NotAuthenticated` for a 401, which the state machine turns into "sign
 * in again, keep everything else" (R9.3) in one place. Two exceptions are this client's own:
 *
 * - a 401 from `POST /auth/login` or `/auth/signup` is a **refusal** (wrong password, unknown
 *   Google account, deactivated account), not a session end: it is rethrown as a `ServerRefusal`
 *   with code `INVALID_CREDENTIALS`, `OAUTH_ACCOUNT_NOT_FOUND` (Google verified, no Stockkart
 *   account: the Sign in screen opens the phone step, R1.10) or `ACCOUNT_DISABLED`;
 * - a session call made while no token is stored throws {@link NoSession} and sends nothing.
 *
 * Refusal codes are inferred by {@link inferAccountErrorCode}: the worker-path texts
 * (`WORKER_SERVER_MESSAGES`, 8035–8047), the 4004 text (`OAUTH_ACCOUNT_NOT_FOUND`), the device-path
 * texts the Bearer pairing calls reuse (`SERVER_MESSAGES`), then status: on these paths a 403 is
 * `ACCESS_DENIED`, never "not paired".
 *
 * Nothing retries. A `POST` that may have created something (join request, leave, sign-up) is sent once; after a failure the caller reads `GET /hr/worker/me` again, and the
 * server's one-pending rule makes a repeated create harmless (`HR_WORKER_REQUEST_PENDING`).
 *
 * Pure: no Expo or React Native import. `fetch` and the `FormData` constructor are injected so
 * tests and the phone can differ; see `src/app/deps.ts` for the wiring.
 */
import {
  OAUTH_ACCOUNT_NOT_FOUND,
  SERVER_MESSAGES,
  WORKER_SERVER_MESSAGES,
  TOO_MANY_ATTEMPTS_WORKER,
} from '@stockkart/attendance-protocol';
import type {
  AbandonPairingRequest,
  AbandonPairingResponse,
  AppErrorCode,
  ApproveJoinRequestRequest,
  AttendanceRequestResponse,
  AttendanceRequestsPageResponse,
  ClaimPairingRequest,
  ClaimPairingResponse,
  CompletePairingRequest,
  CreateAttendanceRequestRequest,
  CreateJoinRequestRequest,
  CreateNoticeRequest,
  DecideAttendanceRequestRequest,
  JoinRequestDecision,
  JoinRequestDetail,
  JoinRequestSelfResponse,
  JoinRequestsPageResponse,
  LeavePreviewResponse,
  LeaveRequestResponse,
  MarkAllNotificationsReadResponse,
  MarkNotificationReadResponse,
  MyLeaveResponse,
  NoticeRecipientResponse,
  NoticeResponse,
  NoticesPageResponse,
  PairingBootstrap,
  PairingCodeResponse,
  PairingStateResponse,
  PayQueryRequest,
  ProfileChangeRequestResponse,
  PunchResponse,
  PunchStaffCardRequest,
  RequestLeaveRequest,
  ScanStaffCardRequest,
  ScannedStaffCardResponse,
  ShopLookupResponse,
  UpdateWorkerProfileRequest,
  WorkerAccountRole,
  WorkerErrorCode,
  WorkerNoticeResponse,
  WorkerNotificationsResponse,
  WorkerPayResponse,
  WorkerPayslipResponse,
  WorkerPayslipSummary,
  WorkerProfileResponse,
  WorkerStateResponse,
  WorkerTimesheetResponse,
} from '@stockkart/attendance-protocol';

import type { AccountProfile, StoredAccount } from '../state/authStore';
import type {
  TeamDailyRegister,
  TeamDayRow,
  TeamEmployee,
  TeamEmployeesPage,
  TeamLeaveRequest,
  TeamLeaveRequestsPage,
  TeamMarkUnmarkedResult,
  TeamSaveDayRow,
  TeamAdvance,
  TeamLeavePreview,
  TeamLeaveType,
  TeamMonthRegister,
  TeamPayrollRun,
  TeamRecordAdvance,
  TeamRecordLeave,
  TeamUnmarkedDays,
} from '../team/types';
import {
  DEFAULT_TIMEOUT_MS,
  NotAuthenticated,
  ServerRefusal,
  createTransport,
  parseHttpsBase,
  type FetchLike,
  type HttpMethod,
  type RefusalCode,
  type Transport,
  type TransportBody,
} from './transport';

// --- wire shapes of the existing auth endpoints (`core/user` `LoginResponse`, `SignupResponse`) ---

/** `source` on `POST /auth/login|signup` (`AuthSource.WORKER_APP`): the metric tag and e-mail variable (R1.8). */
export const AUTH_SOURCE = 'worker-app';

/** `LoginResponse.UserSummary` / `SignupResponse.UserSummary` as the server sends them. */
export interface AuthUserSummary {
  userId: string;
  role: WorkerAccountRole | string;
  shopId?: string | null;
  email: string;
  name: string;
  phone?: string | null;
  active?: boolean | null;
  createdAt?: string | null;
}

/** `POST /auth/login` and `POST /auth/signup` data. `refreshToken` is issued but unused (design DD7). */
export interface AuthResponse {
  accessToken: string;
  refreshToken?: string | null;
  user: AuthUserSummary;
  /** Login only, and only when the account has an active shop. */
  shop?: { name?: string | null } | null;
}

/** `POST /auth/logout` data (`LogoutResponse`). */
export interface LogoutResponse {
  message?: string | null;
  success: boolean;
  deviceId?: string | null;
}

/** `PUT /users/me/photo` data (`WorkerAccountController.putPhoto`). */
export interface PhotoUploadResponse {
  /** `/api/v1/users/{userId}/photo`; never a public URL (R11.5). */
  photoUrl: string;
  contentType: string;
  bytes: number;
  updatedAt: string;
}

/** `DELETE /users/me/photo` data. */
export interface PhotoDeleteResponse {
  deleted: boolean;
}

/**
 * `PUT /users/me/profile` data (`core/user` `UserResponse`), narrowed to what the app reads. The
 * server's `shops` list and anything added later are not typed here and not stored.
 */
export interface UserResponse {
  userId: string;
  role: WorkerAccountRole | string;
  shopId?: string | null;
  email: string;
  name: string;
  /** 10 digits after the server's normalisation. */
  phone?: string | null;
  active?: boolean | null;
  createdAt?: string | null;
}

// --- what the app passes in ---

export interface SignInWithPassword {
  email: string;
  password: string;
}

/** Create account, password path (R1.2): exactly these fields, nothing else is sent. */
export interface CreateAccountRequest {
  name: string;
  email: string;
  password: string;
  /** As typed; the server normalises `+91` and spaces (R1.2). */
  phone: string;
}

/** Create account with Google (R1.4): the ID token plus the phone collected on the extra screen. */
export interface CreateAccountWithGoogleRequest {
  idToken: string;
  phone: string;
}

/**
 * The phone step in `update` mode (R1.11, DD20): the phone alone, on the account only. `name` is
 * sent only when given; absent means "unchanged" on the server (task 22.1).
 */
export interface UpdateAccountProfileRequest {
  /** As typed or already normalised; the server normalises `+91` and spaces (R1.12). */
  phone: string;
  name?: string;
}

/**
 * The photo to upload (R1.7): already square, ≤ 512 × 512 and ≤ 300 KB (`account/photo.ts`). On
 * the phone a file URI (React Native's `FormData` reads it); in tests a `Blob`.
 */
export type PhotoUpload =
  | { uri: string; contentType: 'image/jpeg' | 'image/png'; fileName?: string }
  | { blob: Blob; contentType: 'image/jpeg' | 'image/png'; fileName?: string };

/** The part of `AuthStore` this client reads: the current token, or null when signed out. */
export interface TokenSource {
  accessToken(): Promise<string | null>;
}

export interface AccountClientDeps {
  /** `https://host[/base-path]`, e.g. `https://api.example.in/api/v1`. Anything else throws. */
  baseUrl: string;
  /** Where the Bearer token comes from at the moment of each call (`AuthStore`). */
  tokens: TokenSource;
  fetch?: FetchLike;
  /** `FormData` constructor for the photo upload; defaults to the runtime's. */
  formData?: () => FormData;
  /** R6.1: "no answer" after this many milliseconds. */
  timeoutMs?: number;
}

/** Routes under the base URL; the full request path is `basePath + route`. */
/** The web HR routes the Team tiles use (team-app-manager D8), under the same `/api/v1`. */
export const TEAM_ROUTES = {
  leaveRequests: '/hr/leave-requests',
  leaveDecision: (id: string, decision: string) =>
    `/hr/leave-requests/${encodeURIComponent(id)}/${decision}`,
  attendanceRequests: '/hr/attendance-requests',
  attendanceRequestDecision: (id: string, decision: string) =>
    `/hr/attendance-requests/${encodeURIComponent(id)}/${decision}`,
  profileChanges: '/hr/profile-changes',
  profileChangeDecision: (id: string, decision: string) =>
    `/hr/profile-changes/${encodeURIComponent(id)}/${decision}`,
  joinRequests: '/hr/join-requests',
  joinRequest: (id: string) => `/hr/join-requests/${encodeURIComponent(id)}`,
  joinDecision: (id: string, decision: string) =>
    `/hr/join-requests/${encodeURIComponent(id)}/${decision}`,
  daily: '/hr/attendance/daily',
  days: '/hr/attendance/days',
  markUnmarkedPresent: '/hr/attendance/mark-unmarked-present',
  scanCard: '/hr/attendance/cards/scan',
  punchCard: '/hr/attendance/cards/punch',
  employees: '/hr/employees',
  employee: (id: string) => `/hr/employees/${encodeURIComponent(id)}`,
  pairing: (id: string) => `/hr/employees/${encodeURIComponent(id)}/pairing`,
  pairingCodes: (id: string) => `/hr/employees/${encodeURIComponent(id)}/pairing-codes`,
  unpair: (id: string) => `/hr/employees/${encodeURIComponent(id)}/pairing/unpair`,
  requestProfile: (id: string) => `/hr/employees/${encodeURIComponent(id)}/request-profile`,
  month: '/hr/attendance/month',
  leaveTypes: '/hr/leave-types',
  leavePreview: '/hr/leave-requests/preview',
  notices: '/hr/notices',
  notice: (id: string) => `/hr/notices/${encodeURIComponent(id)}`,
  noticeRecipients: '/hr/notices/recipients',
  noticeWithdraw: (id: string) => `/hr/notices/${encodeURIComponent(id)}/withdraw`,
  payrollRuns: '/hr/payroll-runs',
  payrollRun: (id: string) => `/hr/payroll-runs/${encodeURIComponent(id)}`,
  payrollUnmarked: (id: string) => `/hr/payroll-runs/${encodeURIComponent(id)}/unmarked`,
  advances: '/hr/advances',
} as const;

export const ACCOUNT_ROUTES = {
  login: '/auth/login',
  signup: '/auth/signup',
  logout: '/auth/logout',
  me: '/hr/worker/me',
  shops: '/hr/worker/shops',
  joinRequests: '/hr/worker/join-requests',
  withdraw: (id: string) => `/hr/worker/join-requests/${encodeURIComponent(id)}/withdraw`,
  claim: '/hr/worker/pairings/claim',
  complete: '/hr/worker/pairings/complete',
  abandon: '/hr/worker/pairings/abandon',
  punches: '/hr/worker/punches',
  timesheet: '/hr/worker/attendance',
  profile: '/hr/worker/profile',
  withdrawProfileChange: '/hr/worker/profile/change-request/withdraw',
  leave: '/hr/worker/leave',
  leaveRequests: '/hr/worker/leave-requests',
  leavePreview: '/hr/worker/leave-requests/preview',
  cancelLeave: (id: string) => `/hr/worker/leave-requests/${encodeURIComponent(id)}/cancel`,
  withdrawLeaveCancel: (id: string) =>
    `/hr/worker/leave-requests/${encodeURIComponent(id)}/cancel/withdraw`,
  attendanceRequests: '/hr/worker/attendance-requests',
  withdrawAttendance: (id: string) =>
    `/hr/worker/attendance-requests/${encodeURIComponent(id)}/withdraw`,
  notices: '/hr/worker/notices',
  readNotice: (id: string) => `/hr/worker/notices/${encodeURIComponent(id)}/read`,
  pay: '/hr/worker/pay',
  payslips: '/hr/worker/payslips',
  payslip: (id: string) => `/hr/worker/payslips/${encodeURIComponent(id)}`,
  payslipPdf: (id: string) => `/hr/worker/payslips/${encodeURIComponent(id)}/pdf`,
  payQueries: '/hr/worker/pay-queries',
  notifications: '/hr/worker/notifications',
  markRead: (id: string) => `/hr/worker/notifications/${encodeURIComponent(id)}/read`,
  markAllRead: '/hr/worker/notifications/read-all',
  photo: '/users/me/photo',
  accountProfile: '/users/me/profile',
} as const;

/** The envelope header names, listed here so a test can assert none of them is ever sent. */
export const ENVELOPE_HEADERS: readonly string[] = [
  'X-Pairing-Id',
  'X-Request-Timestamp',
  'X-Request-Nonce',
  'X-Request-Signature',
];

// --- outcomes ---

/** A session call was attempted while no token is stored. Nothing was sent. */
export class NoSession extends Error {
  readonly kind = 'no_session' as const;

  constructor() {
    super('not signed in');
    this.name = 'NoSession';
  }
}

// --- client ---

export class AccountClient {
  private readonly origin: string;
  private readonly basePath: string;
  private readonly transport: Transport;
  private readonly tokens: TokenSource;
  private readonly formData: () => FormData;
  private readonly timeoutMs: number;

  constructor(deps: AccountClientDeps) {
    const base = parseHttpsBase(deps.baseUrl);
    this.origin = base.origin;
    this.basePath = base.basePath;
    this.transport = createTransport({
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
      inferCode: inferAccountErrorCode,
    });
    this.tokens = deps.tokens;
    this.formData = deps.formData ?? defaultFormData;
    this.timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  // ---- sign-in and sign-up (no credential on the request; R1.6, R1.4, R1.5) ----

  /** Email and password, the web's endpoint and rules (R1.6). A wrong password is a refusal. */
  signIn(request: SignInWithPassword): Promise<StoredAccount> {
    return this.auth(ACCOUNT_ROUTES.login, {
      email: request.email,
      password: request.password,
      source: AUTH_SOURCE,
    });
  }

  /** Google ID token (from `account/googleSignIn.ts`), the web's `loginType: google` path. */
  signInWithGoogle(idToken: string): Promise<StoredAccount> {
    return this.auth(ACCOUNT_ROUTES.login, {
      idToken,
      loginType: 'google',
      source: AUTH_SOURCE,
    });
  }

  /** Create account with a password: role `WORKER`, source `worker-app`, exactly R1.2's fields. */
  createAccount(request: CreateAccountRequest): Promise<StoredAccount> {
    return this.auth(ACCOUNT_ROUTES.signup, {
      name: request.name,
      email: request.email,
      password: request.password,
      phone: request.phone,
      role: 'WORKER',
      source: AUTH_SOURCE,
    });
  }

  /** Create account with Google plus the phone from the extra screen (R1.4); never without a phone. */
  createAccountWithGoogle(request: CreateAccountWithGoogleRequest): Promise<StoredAccount> {
    return this.auth(ACCOUNT_ROUTES.signup, {
      idToken: request.idToken,
      signupType: 'google',
      phone: request.phone,
      role: 'WORKER',
      source: AUTH_SOURCE,
    });
  }

  /** Tells the server to end this session (R9.5). The store is cleared by the caller either way. */
  logout(): Promise<LogoutResponse> {
    return this.session<LogoutResponse>('POST', ACCOUNT_ROUTES.logout);
  }

  // ---- state and join flow (`/hr/worker/**`) ----

  /** `GET /hr/worker/me`: the one answer the app chooses its screen from (R6.1). */
  workerState(): Promise<WorkerStateResponse> {
    return this.session<WorkerStateResponse>('GET', ACCOUNT_ROUTES.me);
  }

  /** The shops an owner's e-mail owns; an empty list for every miss (R3.2–R3.3). 10 per hour. */
  lookupShops(ownerEmail: string): Promise<ShopLookupResponse> {
    const query = `ownerEmail=${encodeURIComponent(ownerEmail.trim())}`;
    return this.session<ShopLookupResponse>('GET', ACCOUNT_ROUTES.shops, { query });
  }

  /** Asks to join one shop (R3.4). Sent once; `HR_WORKER_REQUEST_PENDING` means "already waiting". */
  createJoinRequest(shopId: string): Promise<JoinRequestSelfResponse> {
    const body: CreateJoinRequestRequest = { shopId };
    return this.session<JoinRequestSelfResponse>('POST', ACCOUNT_ROUTES.joinRequests, { body });
  }

  /** Withdraws the caller's own pending request (R3.6). */
  withdraw(requestId: string): Promise<JoinRequestSelfResponse> {
    return this.session<JoinRequestSelfResponse>('POST', ACCOUNT_ROUTES.withdraw(requestId));
  }

  // ---- pairing with a login (`/hr/worker/pairings/*`, R7.2–R7.4) ----

  claim(request: ClaimPairingRequest): Promise<ClaimPairingResponse> {
    return this.session<ClaimPairingResponse>('POST', ACCOUNT_ROUTES.claim, { body: request });
  }

  complete(request: CompletePairingRequest): Promise<PairingBootstrap> {
    return this.session<PairingBootstrap>('POST', ACCOUNT_ROUTES.complete, { body: request });
  }

  abandon(request: AbandonPairingRequest): Promise<AbandonPairingResponse> {
    return this.session<AbandonPairingResponse>('POST', ACCOUNT_ROUTES.abandon, { body: request });
  }

  // ---- history, profile, leave (`/hr/worker/**`) ----

  /** The caller's own punches with a day in `[from, to]`, both `yyyy-MM-dd`, ≤ 31 days (R7.9). */
  async history(from: string, to: string): Promise<PunchResponse[]> {
    requireDate(from, 'from');
    requireDate(to, 'to');
    const query = `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
    return this.session<PunchResponse[]>('GET', ACCOUNT_ROUTES.punches, { query });
  }

  /** The worker's own month as the shop's register has it, hand marks included; `YYYY-MM`. */
  timesheet(period: string): Promise<WorkerTimesheetResponse> {
    return this.session<WorkerTimesheetResponse>('GET', ACCOUNT_ROUTES.timesheet, {
      query: `period=${encodeURIComponent(period)}`,
    });
  }

  /** The Profile screen's data (R8.1). */
  profile(): Promise<WorkerProfileResponse> {
    return this.session<WorkerProfileResponse>('GET', ACCOUNT_ROUTES.profile);
  }

  /**
   * Edit details: name and phone (R8.2). With a linked employee nothing is applied yet: the answer
   * keeps the values in force and carries the change in `pendingChange` (team-app-fixes R10).
   */
  updateProfile(request: UpdateWorkerProfileRequest): Promise<WorkerProfileResponse> {
    const body: UpdateWorkerProfileRequest = { name: request.name, phone: request.phone };
    return this.session<WorkerProfileResponse>('PUT', ACCOUNT_ROUTES.profile, { body });
  }

  /** Withdraw the name/phone change waiting for approval (team-app-fixes R10). */
  withdrawProfileChange(): Promise<ProfileChangeRequestResponse> {
    return this.session<ProfileChangeRequestResponse>('POST', ACCOUNT_ROUTES.withdrawProfileChange);
  }

  /**
   * The phone step in `update` mode (R1.11, DD20): `PUT /users/me/profile` with the phone alone,
   * so it works for every role and every shop state and touches the account only (`PUT
   * /hr/worker/profile` would answer `HR_WORKER_ONLY` for a staff account and write the employee's
   * phone too). `name` goes in the body only when given.
   */
  updateAccountProfile(request: UpdateAccountProfileRequest): Promise<UserResponse> {
    const body: UpdateAccountProfileRequest = { phone: request.phone };
    if (typeof request.name === 'string') {
      body.name = request.name;
    }
    return this.session<UserResponse>('PUT', ACCOUNT_ROUTES.accountProfile, { body });
  }

  /** `PUT /users/me/photo`, multipart with the one part `photo` (R1.7). */
  uploadPhoto(photo: PhotoUpload): Promise<PhotoUploadResponse> {
    const form = this.formData();
    const fileName =
      photo.fileName ?? (photo.contentType === 'image/png' ? 'photo.png' : 'photo.jpg');
    if ('blob' in photo) {
      form.append('photo', photo.blob, fileName);
    } else {
      // React Native's FormData takes a file descriptor and streams the file; the DOM typing does
      // not know this shape.
      form.append('photo', {
        uri: photo.uri,
        name: fileName,
        type: photo.contentType,
      } as unknown as Blob);
    }
    return this.session<PhotoUploadResponse>('PUT', ACCOUNT_ROUTES.photo, { form });
  }

  deletePhoto(): Promise<PhotoDeleteResponse> {
    return this.session<PhotoDeleteResponse>('DELETE', ACCOUNT_ROUTES.photo);
  }

  /** Leave this shop (R5.3): the caller's own employee is exited today. Needs the server. */
  leaveShop(): Promise<WorkerStateResponse> {
    return this.session<WorkerStateResponse>('POST', ACCOUNT_ROUTES.leave);
  }

  // ---- leave requests (team-app-requests-notices R1; not `leave`, which leaves the shop) ----

  /** Own balances for a leave year (default: the current one) and own requests, newest first. */
  myLeave(year?: string): Promise<MyLeaveResponse> {
    const query = year ? `year=${encodeURIComponent(year)}` : '';
    return this.session<MyLeaveResponse>('GET', ACCOUNT_ROUTES.leaveRequests, { query });
  }

  /** Working days and balance left for a leave about to be asked for; nothing is saved. */
  async previewLeave(request: RequestLeaveRequest): Promise<LeavePreviewResponse> {
    requireDate(request.fromDate, 'from');
    requireDate(request.toDate, 'to');
    const parts = [
      `leaveTypeId=${encodeURIComponent(request.leaveTypeId)}`,
      `from=${encodeURIComponent(request.fromDate)}`,
      `to=${encodeURIComponent(request.toDate)}`,
    ];
    if (request.halfDay) {
      parts.push('halfDay=true');
    }
    return this.session<LeavePreviewResponse>('GET', ACCOUNT_ROUTES.leavePreview, {
      query: parts.join('&'),
    });
  }

  /** Ask for leave: PENDING until a manager decides. Sent once; after a failure read `myLeave`. */
  async requestLeave(request: RequestLeaveRequest): Promise<LeaveRequestResponse> {
    requireDate(request.fromDate, 'from');
    requireDate(request.toDate, 'to');
    const body: RequestLeaveRequest = {
      leaveTypeId: request.leaveTypeId,
      fromDate: request.fromDate,
      toDate: request.toDate,
      halfDay: request.halfDay ? true : null,
      reason: request.reason?.trim() ? request.reason.trim() : null,
    };
    return this.session<LeaveRequestResponse>('POST', ACCOUNT_ROUTES.leaveRequests, { body });
  }

  /**
   * Cancel an own request: a pending one is cancelled at once, an approved one becomes
   * `CANCEL_REQUESTED` until an approver decides (team-app-fixes R8).
   */
  cancelLeave(id: string): Promise<LeaveRequestResponse> {
    return this.session<LeaveRequestResponse>('POST', ACCOUNT_ROUTES.cancelLeave(id), {
      body: {},
    });
  }

  /** Withdraw an own cancellation request: the leave is approved again (R8.5). */
  withdrawLeaveCancel(id: string): Promise<LeaveRequestResponse> {
    return this.session<LeaveRequestResponse>('POST', ACCOUNT_ROUTES.withdrawLeaveCancel(id));
  }

  // ---- attendance requests (team-app-requests-notices R2) ----

  /** Own requests of the last 31 days, newest first. */
  attendanceRequests(): Promise<AttendanceRequestResponse[]> {
    return this.session<AttendanceRequestResponse[]>('GET', ACCOUNT_ROUTES.attendanceRequests);
  }

  /** Ask a manager to mark today or one of the last 7 days. Sent once. */
  async askAttendance(request: CreateAttendanceRequestRequest): Promise<AttendanceRequestResponse> {
    requireDate(request.date, 'date');
    const body: CreateAttendanceRequestRequest = {
      date: request.date,
      checkIn: request.checkIn || null,
      checkOut: request.checkOut || null,
      reason: request.reason,
      note: request.note?.trim() ? request.note.trim() : null,
    };
    return this.session<AttendanceRequestResponse>('POST', ACCOUNT_ROUTES.attendanceRequests, {
      body,
    });
  }

  /** Withdraw an own waiting request. */
  withdrawAttendance(id: string): Promise<AttendanceRequestResponse> {
    return this.session<AttendanceRequestResponse>('POST', ACCOUNT_ROUTES.withdrawAttendance(id), {
      body: {},
    });
  }

  // ---- notices (team-app-requests-notices R3.3) ----

  /** The newest 50 notices sent to the worker, newest first. */
  notices(): Promise<WorkerNoticeResponse[]> {
    return this.session<WorkerNoticeResponse[]>('GET', ACCOUNT_ROUTES.notices);
  }

  /** The worker opened a notice: read on the web too, and its Home banner goes. */
  readNotice(id: string): Promise<MarkNotificationReadResponse> {
    return this.session<MarkNotificationReadResponse>('POST', ACCOUNT_ROUTES.readNotice(id), {
      body: {},
    });
  }

  // ---- my pay (team-app-pay) ----

  /** Salary, PF/ESI ids, advance, days so far this salary month and the month under review. */
  pay(): Promise<WorkerPayResponse> {
    return this.session<WorkerPayResponse>('GET', ACCOUNT_ROUTES.pay);
  }

  /** Finalised months, newest first. */
  payslips(): Promise<WorkerPayslipSummary[]> {
    return this.session<WorkerPayslipSummary[]>('GET', ACCOUNT_ROUTES.payslips);
  }

  /** One finalised payslip as the PDF shows it. */
  payslip(lineId: string): Promise<WorkerPayslipResponse> {
    return this.session<WorkerPayslipResponse>('GET', ACCOUNT_ROUTES.payslip(lineId));
  }

  /** "Something looks wrong" about the month under review, to the payroll people. */
  payQuery(request: PayQueryRequest): Promise<{ sent: boolean }> {
    return this.session<{ sent: boolean }>('POST', ACCOUNT_ROUTES.payQueries, { body: request });
  }

  /**
   * Where to download a payslip PDF from: the absolute URI and the `Authorization` header (the
   * file is fetched natively, not through `fetch`). Throws {@link NoSession} when signed out.
   */
  async payslipPdfSource(
    lineId: string,
  ): Promise<{ uri: string; headers: Record<string, string> }> {
    const token = await this.requireToken();
    return {
      uri: `${this.origin}${this.basePath}${ACCOUNT_ROUTES.payslipPdf(lineId)}`,
      headers: { Authorization: `Bearer ${token}` },
    };
  }

  // ---- notifications (R10.1) ----

  notifications(): Promise<WorkerNotificationsResponse> {
    return this.session<WorkerNotificationsResponse>('GET', ACCOUNT_ROUTES.notifications);
  }

  markRead(notificationId: string): Promise<MarkNotificationReadResponse> {
    return this.session<MarkNotificationReadResponse>(
      'POST',
      ACCOUNT_ROUTES.markRead(notificationId),
    );
  }

  /** Every unread notification of the account read, in one call (team-app-fixes R12.1). */
  markAllRead(): Promise<MarkAllNotificationsReadResponse> {
    return this.session<MarkAllNotificationsReadResponse>('POST', ACCOUNT_ROUTES.markAllRead);
  }

  // ---- photos the app draws ----

  /**
   * How to load a photo URL the server gave (`/api/v1/users/{id}/photo`, R11.5): the absolute URI
   * and the `Authorization` header for `<Image source={{ uri, headers }}>`. Throws {@link NoSession}
   * when signed out, like every session call.
   */
  async imageSource(photoUrl: string): Promise<{ uri: string; headers: Record<string, string> }> {
    const token = await this.requireToken();
    const uri = /^https?:\/\//i.test(photoUrl) ? photoUrl : `${this.origin}${photoUrl}`;
    return { uri, headers: { Authorization: `Bearer ${token}` } };
  }

  // ---- Team tiles: the web's HR routes, same permission checks (team-app-manager D8) ----

  /** `GET /hr/leave-requests?status=` (APPROVE_LEAVE): PENDING or CANCEL_REQUESTED, oldest first by the server. */
  teamLeaveRequests(status: 'PENDING' | 'CANCEL_REQUESTED'): Promise<TeamLeaveRequestsPage> {
    return this.session<TeamLeaveRequestsPage>('GET', TEAM_ROUTES.leaveRequests, {
      query: `status=${status}&page=0&size=100`,
    });
  }

  /** Approve or reject a PENDING leave request, or approve / keep a cancel request (APPROVE_LEAVE). */
  teamDecideLeave(
    id: string,
    decision: 'approve' | 'reject' | 'cancel/approve' | 'cancel/keep',
    note: string | null,
  ): Promise<TeamLeaveRequest> {
    return this.session<TeamLeaveRequest>('POST', TEAM_ROUTES.leaveDecision(id, decision), {
      body: { note },
    });
  }

  /** `GET /hr/attendance-requests?status=PENDING` (MARK_ATTENDANCE). */
  teamAttendanceRequests(): Promise<AttendanceRequestsPageResponse> {
    return this.session<AttendanceRequestsPageResponse>('GET', TEAM_ROUTES.attendanceRequests, {
      query: 'status=PENDING&page=0&size=100',
    });
  }

  /** Approve (as asked) or reject an attendance request (MARK_ATTENDANCE). */
  teamDecideAttendanceRequest(
    id: string,
    decision: 'approve' | 'reject',
    body: DecideAttendanceRequestRequest,
  ): Promise<AttendanceRequestResponse> {
    return this.session<AttendanceRequestResponse>(
      'POST',
      TEAM_ROUTES.attendanceRequestDecision(id, decision),
      { body },
    );
  }

  /** `GET /hr/profile-changes?status=PENDING` (ADD_EDIT_EMPLOYEES). */
  teamProfileChanges(): Promise<ProfileChangeRequestResponse[]> {
    return this.session<ProfileChangeRequestResponse[]>('GET', TEAM_ROUTES.profileChanges, {
      query: 'status=PENDING',
    });
  }

  teamDecideProfileChange(
    id: string,
    decision: 'approve' | 'reject',
    note: string | null,
  ): Promise<ProfileChangeRequestResponse> {
    return this.session<ProfileChangeRequestResponse>(
      'POST',
      TEAM_ROUTES.profileChangeDecision(id, decision),
      { body: { note } },
    );
  }

  /** `GET /hr/join-requests?status=PENDING` (ADD_EDIT_EMPLOYEES). */
  teamJoinRequests(): Promise<JoinRequestsPageResponse> {
    return this.session<JoinRequestsPageResponse>('GET', TEAM_ROUTES.joinRequests, {
      query: 'status=PENDING&page=0&size=50',
    });
  }

  /** One join request with its possible match (R2.3). */
  teamJoinRequest(id: string): Promise<JoinRequestDetail> {
    return this.session<JoinRequestDetail>('GET', TEAM_ROUTES.joinRequest(id));
  }

  teamApproveJoin(id: string, body: ApproveJoinRequestRequest): Promise<JoinRequestDecision> {
    return this.session<JoinRequestDecision>('POST', TEAM_ROUTES.joinDecision(id, 'approve'), {
      body,
    });
  }

  teamRejectJoin(id: string, reason: string | null): Promise<JoinRequestDecision> {
    return this.session<JoinRequestDecision>('POST', TEAM_ROUTES.joinDecision(id, 'reject'), {
      body: { reason },
    });
  }

  /** The daily register for `date` (yyyy-MM-dd; today when null) (VIEW_ATTENDANCE). */
  teamDaily(date: string | null): Promise<TeamDailyRegister> {
    return this.session<TeamDailyRegister>(
      'GET',
      TEAM_ROUTES.daily,
      date ? { query: `asOf=${encodeURIComponent(date)}` } : {},
    );
  }

  /** Marks or corrects days (MARK_ATTENDANCE); the answer is the saved rows. */
  teamSaveDays(rows: TeamSaveDayRow[]): Promise<TeamDayRow[]> {
    return this.session<TeamDayRow[]>('PUT', TEAM_ROUTES.days, { body: { rows } });
  }

  /** Everyone not marked on `date` becomes present (MARK_ATTENDANCE). */
  teamMarkUnmarkedPresent(
    date: string,
    reason: { reason: string; reasonText?: string | null } | null,
  ): Promise<TeamMarkUnmarkedResult> {
    return this.session<TeamMarkUnmarkedResult>('POST', TEAM_ROUTES.markUnmarkedPresent, {
      body: { dates: [date], ...(reason ?? {}) },
    });
  }

  /** Whose printed card this is and what confirming would do; stores nothing (MARK_ATTENDANCE). */
  teamScanCard(card: string): Promise<ScannedStaffCardResponse> {
    const body: ScanStaffCardRequest = { card };
    return this.session<ScannedStaffCardResponse>('POST', TEAM_ROUTES.scanCard, { body });
  }

  /** Checks the card's owner in or out; the same `punchId` is stored once (MARK_ATTENDANCE). */
  teamPunchCard(body: PunchStaffCardRequest): Promise<ScannedStaffCardResponse> {
    return this.session<ScannedStaffCardResponse>('POST', TEAM_ROUTES.punchCard, { body });
  }

  /** Employees, 20 a page, by name (VIEW_EMPLOYEES); `q` searches name, code and phone. */
  teamEmployees(q: string, page: number): Promise<TeamEmployeesPage> {
    const query = [`page=${page}`, 'size=20', 'status=ACTIVE']
      .concat(q.trim() ? [`q=${encodeURIComponent(q.trim())}`] : [])
      .join('&');
    return this.session<TeamEmployeesPage>('GET', TEAM_ROUTES.employees, { query });
  }

  teamEmployee(id: string): Promise<TeamEmployee> {
    return this.session<TeamEmployee>('GET', TEAM_ROUTES.employee(id));
  }

  teamPairing(employeeId: string): Promise<PairingStateResponse> {
    return this.session<PairingStateResponse>('GET', TEAM_ROUTES.pairing(employeeId));
  }

  /** A fresh 15-minute pairing code for the employee's phone (ADD_EDIT_EMPLOYEES). */
  teamPairingCode(employeeId: string): Promise<PairingCodeResponse> {
    return this.session<PairingCodeResponse>('POST', TEAM_ROUTES.pairingCodes(employeeId));
  }

  teamUnpair(employeeId: string): Promise<PairingStateResponse> {
    return this.session<PairingStateResponse>('POST', TEAM_ROUTES.unpair(employeeId));
  }

  /** Asks the employee to fill in their details in the app (ADD_EDIT_EMPLOYEES). */
  teamRequestProfile(employeeId: string): Promise<TeamEmployee> {
    return this.session<TeamEmployee>('POST', TEAM_ROUTES.requestProfile(employeeId));
  }

  // ---- Team phase 2: leave calendar, notices, payroll, advances (team-app-manager R9–R12) ----

  /** The month register of a salary month (`YYYY-MM`, named by the month it ends) (VIEW_ATTENDANCE). */
  teamMonth(period: string): Promise<TeamMonthRegister> {
    return this.session<TeamMonthRegister>('GET', TEAM_ROUTES.month, {
      query: `period=${encodeURIComponent(period)}`,
    });
  }

  teamLeaveTypes(): Promise<TeamLeaveType[]> {
    return this.session<TeamLeaveType[]>('GET', TEAM_ROUTES.leaveTypes);
  }

  /** Working days and the balance for leave about to be recorded (MARK_ATTENDANCE). */
  teamLeavePreview(body: TeamRecordLeave): Promise<TeamLeavePreview> {
    const query = [
      `employeeId=${encodeURIComponent(body.employeeId)}`,
      `leaveTypeId=${encodeURIComponent(body.leaveTypeId)}`,
      `from=${body.fromDate}`,
      `to=${body.toDate}`,
      ...(body.halfDay ? ['halfDay=true'] : []),
    ].join('&');
    return this.session<TeamLeavePreview>('GET', TEAM_ROUTES.leavePreview, { query });
  }

  /** Leave recorded for someone, approved at once (MARK_ATTENDANCE). */
  teamRecordLeave(body: TeamRecordLeave): Promise<TeamLeaveRequest> {
    return this.session<TeamLeaveRequest>('POST', TEAM_ROUTES.leaveRequests, { body });
  }

  /** The shop's notices, newest first (SEND_NOTICES). */
  teamNotices(page: number): Promise<NoticesPageResponse> {
    return this.session<NoticesPageResponse>('GET', TEAM_ROUTES.notices, {
      query: `page=${page}&size=20`,
    });
  }

  /** One notice with who read it (SEND_NOTICES). */
  teamNotice(id: string): Promise<NoticeResponse> {
    return this.session<NoticeResponse>('GET', TEAM_ROUTES.notice(id));
  }

  teamNoticeRecipients(): Promise<NoticeRecipientResponse[]> {
    return this.session<NoticeRecipientResponse[]>('GET', TEAM_ROUTES.noticeRecipients);
  }

  teamSendNotice(body: CreateNoticeRequest): Promise<NoticeResponse> {
    return this.session<NoticeResponse>('POST', TEAM_ROUTES.notices, { body });
  }

  teamWithdrawNotice(id: string): Promise<NoticeResponse> {
    return this.session<NoticeResponse>('POST', TEAM_ROUTES.noticeWithdraw(id));
  }

  /** Every salary month's run, newest first (RUN_PAYROLL or RECORD_PAYMENTS). */
  teamPayrollRuns(): Promise<TeamPayrollRun[]> {
    return this.session<TeamPayrollRun[]>('GET', TEAM_ROUTES.payrollRuns);
  }

  teamPayrollRun(id: string): Promise<TeamPayrollRun> {
    return this.session<TeamPayrollRun>('GET', TEAM_ROUTES.payrollRun(id));
  }

  /** Who still has days not marked in a draft month (RUN_PAYROLL). */
  teamPayrollUnmarked(id: string): Promise<TeamUnmarkedDays> {
    return this.session<TeamUnmarkedDays>('GET', TEAM_ROUTES.payrollUnmarked(id));
  }

  /** The shop's newest advances (MANAGE_ADVANCES). */
  teamAdvances(): Promise<TeamAdvance[]> {
    return this.session<TeamAdvance[]>('GET', TEAM_ROUTES.advances);
  }

  /** Records a cash, bank or UPI advance (MANAGE_ADVANCES). */
  teamRecordAdvance(body: TeamRecordAdvance): Promise<TeamAdvance> {
    return this.session<TeamAdvance>('POST', TEAM_ROUTES.advances, { body });
  }

  // ---- transport ----

  /** Sign-in and sign-up: no credential; a 401 here is a refusal, not a session end. */
  private async auth(route: string, body: Record<string, string>): Promise<StoredAccount> {
    let answer: AuthResponse;
    try {
      answer = await this.send<AuthResponse>('POST', route, '', JSON.stringify(body), {});
    } catch (error) {
      if (error instanceof NotAuthenticated) {
        throw new ServerRefusal(401, error.serverMessage, inferAccountErrorCode);
      }
      throw error;
    }
    return toStoredAccount(answer);
  }

  private async session<T>(
    method: HttpMethod,
    route: string,
    options: { query?: string; body?: unknown; form?: FormData } = {},
  ): Promise<T> {
    const token = await this.requireToken();
    const body: TransportBody | undefined =
      options.form ?? (options.body === undefined ? undefined : JSON.stringify(options.body));
    return this.send<T>(method, route, options.query ?? '', body, {
      Authorization: `Bearer ${token}`,
    });
  }

  private async requireToken(): Promise<string> {
    const token = await this.tokens.accessToken();
    if (token == null || token.length === 0) {
      throw new NoSession();
    }
    return token;
  }

  private send<T>(
    method: HttpMethod,
    route: string,
    query: string,
    body: TransportBody | undefined,
    headers: Record<string, string>,
  ): Promise<T> {
    const url = `${this.origin}${this.basePath}${route}${query ? `?${query}` : ''}`;
    return this.transport.send<T>(method, url, headers, body, this.timeoutMs);
  }
}

// --- helpers ---

/**
 * The sign-in or sign-up answer as `AuthStore.saveAccount` stores it (R9.2): token plus profile.
 * The refresh token is dropped (DD7); `photoUrl` is not in this answer and comes with the first
 * `GET /hr/worker/me`. Throws on an answer without a token or user id (a {@link NotReachable}-grade
 * bad answer, surfaced as an error rather than stored).
 */
export function toStoredAccount(answer: AuthResponse): StoredAccount {
  const user = answer?.user;
  if (
    typeof answer?.accessToken !== 'string' ||
    answer.accessToken.length === 0 ||
    typeof user?.userId !== 'string' ||
    user.userId.length === 0
  ) {
    throw new Error('sign-in answer has no token or user');
  }
  const profile: AccountProfile = {
    userId: user.userId,
    name: typeof user.name === 'string' ? user.name : '',
    email: typeof user.email === 'string' ? user.email : '',
    role: typeof user.role === 'string' && user.role.length > 0 ? user.role : 'WORKER',
  };
  if (typeof user.phone === 'string' && user.phone.length > 0) {
    profile.phone = user.phone;
  }
  return { ...profile, accessToken: answer.accessToken };
}

const LINKED_ELSEWHERE = / is already linked to another login$/;
const MATCH_EXITED = / has exited\. Create a new employee instead\.$/;

/**
 * The `ErrorCode` name behind a Bearer-path refusal, when it can be told. Exact worker-path texts
 * first (8035–8047 and the worker wording of 8028), the 4004 text (`OAUTH_ACCOUNT_NOT_FOUND`: a
 * 401 from `/auth/login` with any other text stays `INVALID_CREDENTIALS`), the two templated inbox
 * texts, the device-path texts the Bearer pairing calls reuse (code expired, used, wrong, locked,
 * employee exited, phone not verified), the auth texts, then status: 401 is `INVALID_CREDENTIALS`
 * (only sign-in and sign-up reach here with one), 403 is `ACCESS_DENIED`, 409 or 400 with the
 * duplicate-e-mail text is `USER_ALREADY_EXISTS`, 429 is `HR_TOO_MANY_ATTEMPTS`. Never "not
 * paired": that is a device-path answer.
 */
export function inferAccountErrorCode(status: number, message: string): RefusalCode | undefined {
  const text = message.trim();
  for (const [code, known] of Object.entries(WORKER_SERVER_MESSAGES) as [
    WorkerErrorCode,
    string,
  ][]) {
    if (known === text) {
      return code;
    }
  }
  if (text === OAUTH_ACCOUNT_NOT_FOUND) {
    return 'OAUTH_ACCOUNT_NOT_FOUND';
  }
  if (text === TOO_MANY_ATTEMPTS_WORKER) {
    return 'HR_TOO_MANY_ATTEMPTS';
  }
  if (LINKED_ELSEWHERE.test(text)) {
    return 'HR_MATCH_LINKED_ELSEWHERE';
  }
  if (MATCH_EXITED.test(text)) {
    return 'HR_MATCH_EXITED';
  }
  for (const [code, known] of Object.entries(SERVER_MESSAGES) as [AppErrorCode, string][]) {
    if (known === text && code !== 'HR_APP_NOT_PAIRED') {
      return code;
    }
  }
  if (text.startsWith('Too many wrong codes.')) {
    return 'HR_PAIRING_CODE_LOCKED';
  }
  if (text === 'Your login is not linked to an employee in this shop') {
    return 'HR_NOT_LINKED';
  }
  if (text.startsWith('User with this email already exists')) {
    return 'USER_ALREADY_EXISTS';
  }
  if (text === 'Account is deactivated') {
    return 'ACCOUNT_DISABLED';
  }
  if (status === 401) {
    return 'INVALID_CREDENTIALS';
  }
  if (status === 403) {
    return 'ACCESS_DENIED';
  }
  if (status === 429) {
    return 'HR_TOO_MANY_ATTEMPTS';
  }
  return undefined;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function requireDate(value: string, field: string): void {
  if (typeof value !== 'string' || !DATE.test(value)) {
    throw new Error(`${field} must be yyyy-MM-dd`);
  }
}

function defaultFormData(): FormData {
  const ctor = (globalThis as { FormData?: new () => FormData }).FormData;
  if (!ctor) {
    throw new Error('FormData is not available on this runtime; pass one in AccountClientDeps');
  }
  return new ctor();
}
