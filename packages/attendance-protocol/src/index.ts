export type {
  AbandonPairingRequest,
  AbandonPairingResponse,
  AppConsentState,
  AppHealthAlert,
  AppHealthResponse,
  AppAwayAlerts,
  AppLocationSettings,
  AppPunchFields,
  AppPunchOutcome,
  AppPunchRequest,
  AppPunchResponse,
  AppStatusResponse,
  AttendanceSession,
  AttendanceSource,
  ClaimPairingRequest,
  ClaimPairingResponse,
  CompletePairingRequest,
  ConsentKind,
  ConsentRequest,
  ConsentResponse,
  ConsentVersion,
  DeviceOs,
  ManualMarkReason,
  OutsideAction,
  PairingBootstrap,
  PairingCodeResponse,
  PairingState,
  PairingStateResponse,
  PairingStatus,
  PendingPairingCode,
  PunchDirection,
  PunchFlag,
  PunchResponse,
  PunchSource,
  UnpairReason,
  UnpairResponse,
  PresenceEvent,
  PresenceEventKind,
  PresenceEventsRequest,
  PresenceEventsResponse,
} from './types.js';

export {
  NO_VALUE,
  PUNCH_PAYLOAD_VERSION,
  REQUEST_ENVELOPE_VERSION,
  bytesToHex,
  canonicalPunchPayload,
  canonicalPunchPayloadText,
  canonicalRequestEnvelope,
  canonicalRequestEnvelopeText,
  formatPhoneTime,
  hexToBytes,
  isPhoneTime,
  sha256Hex,
  utf8Bytes,
} from './canonical.js';
export type { EnvelopeOptions, RequestEnvelopeFields, Sha256 } from './canonical.js';

export {
  PAIRING_CODE_ALPHABET,
  PAIRING_CODE_LENGTH,
  PAIRING_QR_PREFIX,
  isPairingCode,
  normalisePairingCode,
  pairingCodeFromScan,
  pairingQrPayload,
} from './pairing-code.js';

export {
  ASK_MANAGER_TO_MARK,
  BIOMETRIC_REQUIRED,
  FLAG_SENTENCES,
  KEY_INVALIDATED,
  NO_PUNCHES_IN_HISTORY,
  NO_SECURE_HARDWARE,
  NO_STRONG_BIOMETRIC_ENROLLED,
  NO_STRONG_BIOMETRIC_HARDWARE,
  PAIRING_NO_NETWORK,
  PHONE_REPLACED,
  PHONE_REPLACED_BY_ANOTHER,
  REFUSALS_ENDING_WITH_ASK_MANAGER,
  SAVED_OFFLINE,
  SERVER_MESSAGES,
  SHOP_SWITCH_OFF,
  UNPAIR_NEEDS_NETWORK,
  endsWithAskManagerToMark,
  flagSentence,
  pairingCodeLockedMessage,
  punchConfirmation,
  refusalText,
  waitingToSendLine,
  withAskManagerToMark,
} from './messages.js';
export type { AppErrorCode, NotPairedDetails } from './messages.js';

// ── Stockkart Team (worker-app) ─────────────────────────────────────────────

export type {
  ApproveJoinRequestRequest,
  ApproveMode,
  BulkJoinFailed,
  BulkJoinRequest,
  BulkJoinResult,
  BulkJoinSkipped,
  BulkSkipReason,
  CreateJoinRequestRequest,
  DecideProfileChangeRequest,
  EmployeeStatus,
  HrNotificationResponse,
  HrNotificationType,
  HrPermissionName,
  JoinOutcome,
  JoinRequestDecision,
  JoinRequestDetail,
  JoinRequestOutcome,
  JoinRequestRow,
  JoinRequestSelfResponse,
  JoinRequestsPageResponse,
  MarkAllNotificationsReadResponse,
  MarkNotificationReadResponse,
  ModuleKey,
  PossibleMatch,
  ProfileChangeRequestResponse,
  ProfileChangeStatus,
  ProfileChangeValues,
  RejectJoinRequestRequest,
  ShopLookupResponse,
  ShopLookupRow,
  TeamCounts,
  TeamModuleKey,
  TeamSection,
  UpdateWorkerProfileRequest,
  WorkerAccount,
  WorkerAccountRole,
  WorkerEmployee,
  WorkerJoinStatus,
  WorkerNightDay,
  WorkerNotificationsResponse,
  WorkerNotificationsSummary,
  WorkerPairing,
  WorkerProfileResponse,
  WorkerShop,
  WorkerState,
  WorkerStateResponse,
  WorkerToday,
} from './worker.types.js';
export {
  MODULE_KEYS,
  TEAM_MODULE_KEYS,
  WORKER_NOTIFICATION_TYPES,
  isModuleKey,
  isTeamModuleKey,
} from './worker.types.js';

export type {
  CancelLeaveRequest,
  LeaveBalance,
  LeaveBalanceRow,
  LeaveOrigin,
  LeavePreviewResponse,
  LeaveRequestResponse,
  LeaveRequestStatus,
  MyLeaveResponse,
  RequestLeaveRequest,
} from './leave.types.js';
export {
  MAX_LEAVE_DAYS,
  MAX_LEAVE_TEXT_LENGTH,
  cancelNeedsApproval,
  isCancelWithdrawable,
  isCancellable,
} from './leave.types.js';

export type {
  AttendanceRequestReason,
  AttendanceRequestResponse,
  AttendanceRequestStatus,
  AttendanceRequestsPageResponse,
  CreateAttendanceRequestRequest,
  DecideAttendanceRequestRequest,
} from './attendance-request.types.js';
export {
  ATTENDANCE_REQUEST_MAX_DAYS_BACK,
  ATTENDANCE_REQUEST_MAX_NOTE,
  ATTENDANCE_REQUEST_REASONS,
} from './attendance-request.types.js';

export type {
  CreateNoticeRequest,
  NoticeAudience,
  NoticeRecipientResponse,
  NoticeResponse,
  NoticeStatus,
  NoticesPageResponse,
  WorkerNoticeResponse,
} from './notice.types.js';
export { NOTICE_MAX_BODY, NOTICE_MAX_TITLE } from './notice.types.js';

export {
  OAUTH_ACCOUNT_NOT_FOUND,
  OAUTH_ACCOUNT_NOT_FOUND_CODE,
  SIGNED_IN_ELSEWHERE,
  SIGNED_IN_ELSEWHERE_CODE,
  SIGNED_IN_ELSEWHERE_CODE_NUMBER,
  TOO_MANY_ATTEMPTS_WORKER,
  WORKER_ERROR_CODE_NUMBERS,
  WORKER_SERVER_MESSAGES,
  matchExitedMessage,
  matchLinkedElsewhereMessage,
  workerRefusalText,
} from './worker-messages.js';
export type { WorkerErrorCode } from './worker-messages.js';

export { sessionsFromPunches, sessionsWorkedMinutes } from './sessions.js';
export type { SessionPunch } from './sessions.js';

export { PHONE_COUNTRY_CODE, PHONE_LOCAL_DIGITS, isValidPhone, normalisePhone } from './phone.js';

export type {
  PayQueryRequest,
  WorkerAdvanceRow,
  WorkerDayCounts,
  WorkerLeaveDate,
  WorkerMonthDates,
  WorkerPayItem,
  WorkerPayResponse,
  WorkerPaymentMethod,
  WorkerPaymentStatus,
  WorkerPayslipResponse,
  WorkerPayslipSummary,
  WorkerPayType,
  WorkerSalary,
  WorkerStatutoryAmounts,
} from './pay.types.js';
export { PAY_QUERIES_PER_DAY, PAY_QUERY_MAX_NOTE } from './pay.types.js';
export { MAX_PRESENCE_EVENTS } from './types.js';

export type {
  PunchStaffCardRequest,
  ScannedStaffCardResponse,
  ScanStaffCardRequest,
  StaffCardResponse,
} from './staff-card.types.js';
export type {
  TimesheetDay,
  TimesheetDayStatus,
  TimesheetTotals,
  WorkerTimesheetResponse,
} from './timesheet.types.js';
