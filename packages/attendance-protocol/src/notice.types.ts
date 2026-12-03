/**
 * Notices (team-app-requests-notices R3): the owner or a manager writes a notice on the web for
 * everyone in the shop or for chosen employees; the recipients read it in the Stockkart Team app.
 * Shapes of `/api/v1/hr/worker/notices/**` (app) and `/api/v1/hr/notices/**` (web).
 */

/** Title length limit (backend `NoticeService.MAX_TITLE`). */
export const NOTICE_MAX_TITLE = 80;
/** Text length limit (backend `NoticeService.MAX_BODY`). */
export const NOTICE_MAX_BODY = 1000;

/** `NoticeAudience`: every employee on the app when it is sent, or the chosen ones. */
export type NoticeAudience = 'EVERYONE' | 'CHOSEN';

/** `NoticeStatus`: a withdrawn notice is gone from the app. */
export type NoticeStatus = 'ACTIVE' | 'WITHDRAWN';

/** `WorkerNoticeResponse`: one notice in the app's list (`GET /hr/worker/notices`). */
export interface WorkerNoticeResponse {
  id: string;
  title: string;
  body: string;
  important: boolean;
  /** The sender's name when it was sent; null when unknown. */
  sentByName?: string | null;
  /** ISO instant. */
  createdAt: string;
  read: boolean;
}

/** `NoticeRecipientResponse`: someone a notice can go to, or went to (with `read`). */
export interface NoticeRecipientResponse {
  employeeId: string;
  code?: string | null;
  name?: string | null;
  designation?: string | null;
  read: boolean;
}

/** `NoticeResponse`: a sent notice on the web, with how many it went to and how many read it. */
export interface NoticeResponse {
  id: string;
  title: string;
  body: string;
  important: boolean;
  audience: NoticeAudience;
  status: NoticeStatus;
  sentByName?: string | null;
  /** ISO instants. */
  createdAt: string;
  withdrawnAt?: string | null;
  recipientCount: number;
  readCount: number;
  /** Who it went to, not read first: on `GET /hr/notices/{id}` only. */
  recipients?: NoticeRecipientResponse[] | null;
}

/** `NoticesPageResponse` (`GET /hr/notices?page=&size=`), newest first. */
export interface NoticesPageResponse {
  items: NoticeResponse[];
  page: number;
  size: number;
  totalItems: number;
}

/** `POST /hr/notices` body (`CreateNoticeRequest`). */
export interface CreateNoticeRequest {
  title: string;
  body: string;
  important: boolean;
  audience: NoticeAudience;
  /** For CHOSEN: the employees; ignored for EVERYONE. */
  employeeIds?: string[];
}
