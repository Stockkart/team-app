/**
 * The pure rules of the check-in screen (design "Check-in screen", DD17; R7.10–R7.12), each a
 * function of the data the HR-module punch flow already reads (`GET /me`, the sync worker's
 * `QueueState`, the stored location settings, the signer's capability) and the phone clock. Every
 * text comes from the strings file; nothing here draws or fetches.
 *
 * - `statusLineFor(status, queue, now)` — one R7.11 line, by the server's `nextDirection`; the
 *   waiting count wins.
 * - `todaySessionsOf(status)` / `todayWorkedOf(status)` — today's check-in sessions and worked
 *   minutes from the server's answer (team-app-fixes R13.7).
 * - `clockText(nowMs, reduceMotion)` — `HH:mm:ss`, or `HH:mm` under reduce motion, Asia/Kolkata.
 * - `punchTone(direction, enabled)` — the punch button's fill: `success`, `danger` or `muted`.
 * - `locationChipFor(settings, lastCheck)` and `biometricChipFor(availability)` — the two
 *   read-only chips (R7.12): text, tone and icon.
 */
import { waitingToSendLine } from '@stockkart/attendance-protocol';
import type {
  AppLocationSettings,
  AttendanceSession,
  AppStatusResponse,
  PunchDirection,
} from '@stockkart/attendance-protocol';

import type { IconName } from '../components/Icon';
import type { ChipTone } from '../components/Chip';
import { KOLKATA_OFFSET_MS } from '../history/kolkataDates';
import { t } from '../i18n';
import type { QueueState } from '../queue/SyncWorker';
import type { SignerCapability } from '../signer/BiometricSigner';
import type { PunchResult } from './PunchFlow';
import { isCurrentWorkDay, workedMinutesOf } from './workDay';

/** The slice of the `/me` answer the status line and the Today card read. */
export type TodayStatus = Pick<
  AppStatusResponse,
  'today' | 'todayIn' | 'todayOut' | 'nextDirection' | 'todaySessions' | 'todayWorkedMinutes'
> &
  Partial<Pick<AppStatusResponse, 'nextMorningBefore'>>;

/** What `punchTone` answers; the button maps it to `success` / `danger` / `bgMuted`. */
export type PunchTone = 'success' | 'danger' | 'muted';

/** What the chip helpers answer: a `Chip`'s text, tone and icon, plus its TalkBack label. */
export interface ChipSpec {
  text: string;
  tone: ChipTone;
  icon: IconName;
  accessibilityLabel: string;
}

/** The last location check the screen knows of, from the newest punch's flags or request. */
export type LocationCheck = 'inside' | 'outside';

/**
 * What a punch result says about where the phone was (R7.12): a stored punch's `OUTSIDE_SHOP` flag
 * means outside, no location flag means inside; a queued punch is judged from the distance it
 * carries against the shop radius. `null` when the result says nothing (`NO_LOCATION`, no distance,
 * a refusal, a failed check), so the chip keeps what it knew.
 */
export function locationCheckOf(
  result: PunchResult,
  radiusMetres: number | null | undefined,
): LocationCheck | null {
  if (result.kind === 'stored') {
    const flags = result.response.flags ?? [];
    if (flags.includes('OUTSIDE_SHOP')) {
      return 'outside';
    }
    return flags.includes('NO_LOCATION') ? null : 'inside';
  }
  if (result.kind === 'queued') {
    const { locationChecked, distanceMetres } = result.punch.request;
    if (!locationChecked || distanceMetres == null || radiusMetres == null) {
      return null;
    }
    return distanceMetres <= radiusMetres ? 'inside' : 'outside';
  }
  return null;
}

/** What the biometric chip reads: this phone holds a pairing (so a device key), and the signer's capability. */
export interface SignerAvailability {
  paired: boolean;
  capability: SignerCapability | null;
}

/** `8 h 05 m` for a count of whole minutes (negative counts read as 0). */
export function formatDuration(totalMinutes: number): string {
  const whole = Math.max(0, Math.floor(totalMinutes));
  const hours = Math.floor(whole / 60);
  const minutes = whole % 60;
  return t('punch.duration', { hours, minutes: minutes < 10 ? `0${minutes}` : minutes });
}

/**
 * Today's sessions as the `/me` answer (or a punch answer) gives them (team-app-fixes R13.7):
 * `todaySessions` when the server sends it. Punches alternate IN, OUT, IN, OUT, so a day may have
 * several sessions and the last one may be open (still checked in). An older server without
 * `todaySessions` is read as one session `[todayIn, todayOut]`.
 */
export function todaySessionsOf(status: TodayStatus | null | undefined): AttendanceSession[] {
  if (!status) {
    return [];
  }
  if (status.todaySessions != null) {
    return status.todaySessions.filter((s) => s.in.length > 0);
  }
  const first = status.todayIn ?? null;
  if (first == null || first.length === 0) {
    return [];
  }
  const last = status.todayOut ?? null;
  return [{ in: first, out: last != null && last.length > 0 ? last : null }];
}

/**
 * Today's worked minutes (R13.3): the server's `todayWorkedMinutes` (complete sessions, break rule
 * applied, across midnight for a night shift); without it, Σ (out − in) over the complete
 * sessions, a check-out on a night shift's next morning read with the server's
 * `nextMorningBefore` (employee-shifts S6.3). `null` = no complete session.
 */
export function todayWorkedOf(status: TodayStatus | null | undefined): number | null {
  if (status?.todayWorkedMinutes != null) {
    return Math.max(0, status.todayWorkedMinutes);
  }
  return workedMinutesOf(todaySessionsOf(status), status?.nextMorningBefore);
}

/**
 * The status line (R7.11), exactly one of: "N punches waiting to be sent" while punches wait
 * (HR-module R6.16 text); "Not checked in yet" without a session today (or with a `/me` answer for
 * a day that is no longer the work day, R6.7: the server's `today` counts while it is the phone's
 * date, or the next morning of a night shift before `nextMorningBefore`, employee-shifts S6.7); then by the server's `nextDirection`: OUT (checked in) → "In since 13:48",
 * the newest session's check-in; IN after a check-out → "Out since 13:01 · worked 3 h 59 m", the
 * last check-out and the day's worked time so far (R13.1: the next punch is a check-in again).
 */
export function statusLineFor(
  status: TodayStatus | null | undefined,
  queue: Pick<QueueState, 'waiting'>,
  nowMs: number,
): string {
  const waiting = waitingToSendLine(queue.waiting);
  if (waiting !== null) {
    return waiting;
  }
  if (!status || !isCurrentWorkDay(status.today, status.nextMorningBefore, nowMs)) {
    return t('punch.notCheckedInYet');
  }
  const sessions = todaySessionsOf(status);
  const newest = sessions[sessions.length - 1];
  if (!newest) {
    return t('punch.notCheckedInYet');
  }
  if (status.nextDirection === 'OUT') {
    return t('punch.inSince', { time: newest.in });
  }
  const lastOut = status.todayOut || lastCheckOut(sessions);
  if (!lastOut) {
    return t('punch.notCheckedInYet');
  }
  const worked = todayWorkedOf(status);
  return worked === null
    ? t('punch.outSince', { time: lastOut })
    : t('punch.outSinceWorked', { time: lastOut, duration: formatDuration(worked) });
}

function lastCheckOut(sessions: readonly AttendanceSession[]): string | null {
  for (let i = sessions.length - 1; i >= 0; i -= 1) {
    const out = sessions[i].out;
    if (out) {
      return out;
    }
  }
  return null;
}

/** `HH:mm:ss` in Asia/Kolkata, or `HH:mm` when motion is reduced (R7.11, R12.7). */
export function clockText(nowMs: number, reduceMotion: boolean): string {
  const shifted = new Date(nowMs + KOLKATA_OFFSET_MS);
  const hh = pad2(shifted.getUTCHours());
  const mm = pad2(shifted.getUTCMinutes());
  return reduceMotion ? `${hh}:${mm}` : `${hh}:${mm}:${pad2(shifted.getUTCSeconds())}`;
}

/** The punch button's fill (R7.10): muted and not pressable when not enabled, else by direction. */
export function punchTone(direction: PunchDirection, enabled: boolean): PunchTone {
  if (!enabled) {
    return 'muted';
  }
  return direction === 'IN' ? 'success' : 'danger';
}

/**
 * The location chip (R7.12): "Location off" when the shop has no location check (or nothing is
 * stored), else the last check the screen knows — "Inside shop", "Outside shop" — or "Checking…"
 * before one is known. Read from the stored settings, never from a new server call.
 */
export function locationChipFor(
  settings: Pick<AppLocationSettings, 'locationCheck'> | null | undefined,
  lastCheck: LocationCheck | null,
): ChipSpec {
  let text: string;
  let tone: ChipTone;
  let icon: IconName;
  if (!settings?.locationCheck) {
    text = t('punch.locationOff');
    tone = 'neutral';
    icon = 'info';
  } else if (lastCheck === 'inside') {
    text = t('punch.locationInside');
    tone = 'success';
    icon = 'check';
  } else if (lastCheck === 'outside') {
    text = t('punch.locationOutside');
    tone = 'warning';
    icon = 'warning';
  } else {
    text = t('punch.locationChecking');
    tone = 'neutral';
    icon = 'info';
  }
  return { text, tone, icon, accessibilityLabel: t('punch.locationChipLabel', { text }) };
}

/**
 * The biometric chip (R7.12): "Fingerprint ready" when this phone holds a pairing (so the device
 * key exists) and the signer reports a strong biometric enrolled; "Not set up" otherwise.
 */
export function biometricChipFor(availability: SignerAvailability): ChipSpec {
  const ready = availability.paired && availability.capability === 'STRONG_BIOMETRIC_READY';
  const text = ready ? t('punch.biometricReady') : t('punch.biometricNotSetUp');
  return {
    text,
    tone: ready ? 'success' : 'neutral',
    icon: ready ? 'fingerprint' : 'info',
    accessibilityLabel: t('punch.biometricChipLabel', { text }),
  };
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}
