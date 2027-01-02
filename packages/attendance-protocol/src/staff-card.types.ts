/**
 * Printed QR cards for staff without a phone (`StaffCardController`,
 * `/api/v1/hr/attendance/cards`). The website prints and replaces them (ADD_EDIT_EMPLOYEES); the
 * Stockkart Team app scans them (MARK_ATTENDANCE). The QR text is opaque to both: it is sent back
 * as scanned and never stored on the phone.
 */
import type { AttendanceSession, PunchDirection } from './types.js';

/** `StaffCardResponse`: one card to print. */
export interface StaffCardResponse {
  employeeId: string;
  code: string;
  name: string;
  designation?: string | null;
  shopName?: string | null;
  /** The text to draw as the QR code. */
  qrPayload: string;
}

/** `POST /hr/attendance/cards/scan` body. */
export interface ScanStaffCardRequest {
  /** The scanned QR text, as read. */
  card: string;
}

/** `POST /hr/attendance/cards/punch` body. */
export interface PunchStaffCardRequest {
  card: string;
  /** The direction the manager saw and confirmed; refused when it is no longer the next one. */
  direction: PunchDirection;
  /** A UUID per confirmation, so a resend is stored once. */
  punchId: string;
}

/** `ScannedStaffCardResponse`: whose card it is; the answer to a scan and to a stored punch. */
export interface ScannedStaffCardResponse {
  employeeId: string;
  code: string;
  name: string;
  designation?: string | null;
  /** What confirming does now; after a punch, what the next scan would do. */
  nextDirection: PunchDirection;
  /** Today's sessions, oldest first. */
  sessions: AttendanceSession[];
  /** HH:mm of this read, or of the stored punch. */
  time: string;
  /** The stored punch's direction; null on a scan, which stores nothing. */
  punched?: PunchDirection | null;
  /** Why this person cannot be checked in or out now; null = they can. */
  reason?: string | null;
}
