/**
 * Ask to mark attendance (team-app-requests-notices R2): a worker who could not check in with the
 * app asks a manager to mark today or one of the last 7 days. Reached from the Attendance module
 * and from History ("Couldn't check in? Ask your manager").
 *
 * Two views in one route: the worker's requests of the last 31 days with their status (a waiting
 * one can be withdrawn after the confirm sheet; placeholder rows pulse while it loads), and the
 * form: the day (one button per day, today back to 7 days; team-app-ux U3), the check-in and/or
 * check-out time, a reason, and a note (needed for Other). The
 * server checks the same rules (date window, a time today not later than now, a finalised month,
 * employed that day) and its refusals are shown word for word. Several requests for the same day
 * are allowed.
 *
 * Errors: a 401 goes to the shell first (`shell.handleError`, R9.3).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  ATTENDANCE_REQUEST_MAX_DAYS_BACK,
  ATTENDANCE_REQUEST_MAX_NOTE,
  ATTENDANCE_REQUEST_REASONS,
  type AttendanceRequestReason,
  type AttendanceRequestResponse,
  type AttendanceRequestStatus,
  type WorkerNightDay,
} from '@stockkart/attendance-protocol';

import { accountErrorText } from '../account/session';
import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
  Chip,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  PrimaryButton,
  MIN_TOUCH,
  Screen,
  SkeletonList,
  type ChipTone,
} from '../components';
import { addDays, kolkataDate } from '../history/kolkataDates';
import { t, type StringId } from '../i18n';
import { displayDate } from '../punch/kolkata';
import { nightCutoffOf, workDayMinutes } from '../punch/workDay';
import { useTheme } from '../theme';

export interface MarkRequestModuleProps extends ShellScreenProps {
  onBack: () => void;
  /**
   * The worker state's days whose hours cross midnight (employee-shifts S6.3); absent from older
   * servers and for same-day hours.
   */
  nightDays?: readonly WorkerNightDay[] | null;
  /** Phone clock in epoch milliseconds; `Date.now` on the phone. */
  now?: () => number;
}

const STATUS_TEXT: Record<AttendanceRequestStatus, StringId> = {
  PENDING: 'markRequest.statusPending',
  APPROVED: 'markRequest.statusApproved',
  REJECTED: 'markRequest.statusRejected',
  WITHDRAWN: 'markRequest.statusWithdrawn',
};

const STATUS_TONE: Record<AttendanceRequestStatus, ChipTone> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  WITHDRAWN: 'neutral',
};

export const REASON_TEXT: Record<AttendanceRequestReason, StringId> = {
  NO_INTERNET: 'markRequest.reasonNoInternet',
  PHONE_NOT_WORKING: 'markRequest.reasonPhone',
  FORGOT: 'markRequest.reasonForgot',
  OTHER: 'markRequest.reasonOther',
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "in 09:10 · out 18:30", "in 09:10", "out 18:30". */
export function timesText(checkIn?: string | null, checkOut?: string | null): string {
  return [
    checkIn ? t('markRequest.timeIn', { time: checkIn }) : null,
    checkOut ? t('markRequest.timeOut', { time: checkOut }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** "9:5" → null; "9:05" → "09:05"; "" → "" (not given); anything else → null (not a time). */
export function normaliseTime(raw: string): string | null {
  const s = raw.trim().replace('.', ':');
  if (s === '') {
    return '';
  }
  const m = /^(\d{1,2}):(\d{2})$/.exec(s);
  if (!m) {
    return null;
  }
  const hhmm = `${m[1].padStart(2, '0')}:${m[2]}`;
  return TIME.test(hhmm) ? hhmm : null;
}

/**
 * The days a request can be for, newest first: today, then back to
 * `ATTENDANCE_REQUEST_MAX_DAYS_BACK` days.
 */
export function requestDays(today: string): string[] {
  return Array.from({ length: ATTENDANCE_REQUEST_MAX_DAYS_BACK + 1 }, (_, i) => addDays(today, -i));
}

/** A day button's text: "Today", "Yesterday", else "Sun 29" (the full date is shown below). */
export function dayButtonText(day: string, today: string): string {
  if (day === today) {
    return t('markRequest.dayToday');
  }
  if (day === addDays(today, -1)) {
    return t('markRequest.dayYesterday');
  }
  // displayDate: "Sun, 29 Nov 2026" → "Sun 29".
  const [weekday, rest = ''] = displayDate(day).split(', ');
  return `${weekday} ${rest.split(' ')[0]}`;
}

export function MarkRequestModule({
  deps,
  shell,
  onBack,
  nightDays,
  now = Date.now,
}: MarkRequestModuleProps) {
  const [view, setView] = useState<'list' | 'ask'>('list');
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  if (view === 'ask') {
    return (
      <AskView
        deps={deps}
        shell={shell}
        now={now}
        nightDays={nightDays}
        onBack={() => setView('list')}
        onSent={() => {
          setNotice(t('markRequest.sent'));
          setReloadKey((k) => k + 1);
          setView('list');
        }}
      />
    );
  }
  return (
    <ListView
      deps={deps}
      shell={shell}
      onBack={onBack}
      onAsk={() => {
        setNotice(null);
        setView('ask');
      }}
      notice={notice}
      setNotice={setNotice}
      reloadKey={reloadKey}
    />
  );
}

/**
 * The check-out is not after the check-in (employee-shifts S6.5): with a night day's `cutoff` the
 * times are read as the server reads them, so 22:00 → 06:00 is fine; without one, as before. Blank
 * times are never "before".
 */
export function outBeforeIn(inTime: string, outTime: string, cutoff: string | null): boolean {
  if (!inTime || !outTime) {
    return false;
  }
  const [a, b] = workDayMinutes([inTime, outTime], cutoff);
  return a !== null && b !== null && b <= a;
}

/** The typed check-out is on the next morning of a night day (the form says so). */
export function checkOutIsNextMorning(
  checkIn: string,
  checkOut: string,
  cutoff: string | null,
): boolean {
  const outTime = normaliseTime(checkOut);
  if (!cutoff || !outTime) {
    return false;
  }
  const [, b] = workDayMinutes([normaliseTime(checkIn) || null, outTime], cutoff);
  return b !== null && b >= 24 * 60;
}

// ---- the list -----------------------------------------------------------------------------------

interface ListViewProps extends ShellScreenProps {
  onBack: () => void;
  onAsk: () => void;
  notice: string | null;
  setNotice: (text: string | null) => void;
  reloadKey: number;
}

function ListView({ deps, shell, onBack, onAsk, notice, setNotice, reloadKey }: ListViewProps) {
  const { tokens } = useTheme();
  const [items, setItems] = useState<AttendanceRequestResponse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const answer = await deps.account.attendanceRequests();
      if (live.current) {
        setItems(answer);
        setError(null);
      }
    } catch (e) {
      if (!shell.handleError(e) && live.current) {
        setError(accountErrorText(e, t('leave.notReachable')));
      }
    }
  }, [deps.account, shell]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  const withdraw = useCallback(
    async (r: AttendanceRequestResponse) => {
      const yes = await shell.confirm({
        question: t('markRequest.withdrawQuestion'),
        explanation: t('markRequest.withdrawExplanation'),
        confirmLabel: t('markRequest.withdrawConfirm'),
        cancelLabel: t('markRequest.keep'),
      });
      if (!yes) {
        return;
      }
      setBusy(r.id);
      try {
        await deps.account.withdrawAttendance(r.id);
        setNotice(t('markRequest.withdrawn'));
        await load();
      } catch (e) {
        if (!shell.handleError(e) && live.current) {
          setNotice(accountErrorText(e, t('common.notReachable')));
        }
      } finally {
        if (live.current) {
          setBusy(null);
        }
      }
    },
    [deps.account, load, setNotice, shell],
  );

  const gap = { marginBottom: tokens.space.md };
  return (
    <Screen
      title={t('markRequest.title')}
      scroll
      onBack={onBack}
      backTestID="mark-back"
      footer={<PrimaryButton label={t('markRequest.new')} onPress={onAsk} testID="mark-new" />}
      testID="screen-mark-requests"
    >
      {notice ? (
        <AppText
          variant="secondary"
          accessibilityLiveRegion="polite"
          style={gap}
          testID="mark-notice"
        >
          {notice}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="secondary" color="danger" style={gap} testID="mark-error">
          {error}
        </AppText>
      ) : null}
      <AppText variant="heading" accessibilityRole="header" style={gap}>
        {t('markRequest.listTitle')}
      </AppText>
      {items === null && !error ? <SkeletonList rows={3} testID="mark-loading" /> : null}
      {items && items.length === 0 ? (
        <EmptyState sentence={t('markRequest.none')} testID="mark-empty" />
      ) : null}
      {items && items.length > 0 ? (
        <ListCard testID="mark-requests">
          {items.map((r, i) => {
            const marked =
              r.status === 'APPROVED' &&
              (r.approvedCheckIn !== r.checkIn || r.approvedCheckOut !== r.checkOut)
                ? t('markRequest.markedAs', {
                    times: timesText(r.approvedCheckIn, r.approvedCheckOut),
                  })
                : null;
            const note = r.decisionNote
              ? t('markRequest.managerNote', { note: r.decisionNote })
              : null;
            return (
              <ListRow
                key={r.id}
                label={displayDate(r.date)}
                line={[
                  t('markRequest.times', {
                    times: timesText(r.checkIn, r.checkOut),
                    reason: t(REASON_TEXT[r.reason]),
                  }),
                  marked,
                  note,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={<Chip label={t(STATUS_TEXT[r.status])} tone={STATUS_TONE[r.status]} />}
                onPress={r.status === 'PENDING' ? () => void withdraw(r) : undefined}
                loading={busy === r.id}
                disabled={busy != null}
                last={i === items.length - 1}
                testID={`mark-request-${r.id}`}
              />
            );
          })}
        </ListCard>
      ) : null}
    </Screen>
  );
}

// ---- the form -----------------------------------------------------------------------------------

interface AskViewProps extends ShellScreenProps {
  now: () => number;
  nightDays?: readonly WorkerNightDay[] | null;
  onBack: () => void;
  onSent: () => void;
}

function AskView({ deps, shell, now, nightDays, onBack, onSent }: AskViewProps) {
  const { tokens } = useTheme();
  const today = useMemo(() => kolkataDate(now()), [now]);
  const days = useMemo(() => requestDays(today), [today]);
  const [day, setDay] = useState(today);
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [reason, setReason] = useState<AttendanceRequestReason | null>(null);
  const [note, setNote] = useState('');
  const [inError, setInError] = useState<string | null>(null);
  const [outError, setOutError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  // employee-shifts S6.3, S6.5: on a day whose hours cross midnight, a check-out earlier than the
  // check-in is the next morning, read as the server reads it
  const cutoff = nightCutoffOf(nightDays, day);
  const outNextMorning = checkOutIsNextMorning(checkIn, checkOut, cutoff);

  const send = useCallback(async () => {
    if (busy) {
      return;
    }
    const inTime = normaliseTime(checkIn);
    const outTime = normaliseTime(checkOut);
    setInError(inTime === null ? t('markRequest.badTime') : null);
    setOutError(outTime === null ? t('markRequest.badTime') : null);
    if (inTime === null || outTime === null) {
      return;
    }
    if (!inTime && !outTime) {
      setMessage(t('markRequest.needTime'));
      return;
    }
    if (outBeforeIn(inTime, outTime, cutoff)) {
      setMessage(t('markRequest.outBeforeIn'));
      return;
    }
    if (!reason) {
      setMessage(t('markRequest.pickReason'));
      return;
    }
    if (reason === 'OTHER' && !note.trim()) {
      setMessage(t('markRequest.needNote'));
      return;
    }
    setMessage(null);
    setBusy(true);
    try {
      await deps.account.askAttendance({
        date: day,
        checkIn: inTime || null,
        checkOut: outTime || null,
        reason,
        note,
      });
      onSent();
    } catch (e) {
      if (!shell.handleError(e) && live.current) {
        setMessage(accountErrorText(e, t('common.notReachable')));
      }
    } finally {
      if (live.current) {
        setBusy(false);
      }
    }
  }, [busy, checkIn, checkOut, cutoff, day, deps.account, note, onSent, reason, shell]);

  const gap = { marginBottom: tokens.space.md };
  return (
    <Screen
      title={t('markRequest.title')}
      scroll
      onBack={onBack}
      backTestID="ask-mark-back"
      footer={
        <PrimaryButton
          label={t('markRequest.send')}
          onPress={() => void send()}
          loading={busy}
          testID="mark-send"
        />
      }
      testID="screen-ask-mark"
    >
      <View style={gap} testID="ask-mark-day">
        <AppText variant="heading" style={{ marginBottom: tokens.space.sm }}>
          {t('markRequest.day')}
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tokens.space.sm }}>
          {days.map((d) => (
            <DayButton
              key={d}
              label={dayButtonText(d, today)}
              date={displayDate(d)}
              selected={d === day}
              disabled={busy}
              onPress={() => setDay(d)}
              testID={`ask-mark-day-${d}`}
            />
          ))}
        </View>
        <AppText
          variant="secondary"
          color="textSecondary"
          accessibilityLiveRegion="polite"
          style={{ marginTop: tokens.space.sm }}
          testID="ask-mark-day-value"
        >
          {displayDate(day)}
        </AppText>
      </View>

      <FormField
        label={t('markRequest.checkIn')}
        value={checkIn}
        onChangeText={(v) => {
          setCheckIn(v);
          setInError(null);
        }}
        error={inError ?? undefined}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        editable={!busy}
        testID="ask-mark-in"
      />
      <FormField
        label={t('markRequest.checkOut')}
        value={checkOut}
        onChangeText={(v) => {
          setCheckOut(v);
          setOutError(null);
        }}
        error={outError ?? undefined}
        helper={
          outNextMorning
            ? t('markRequest.outNextMorning', { date: displayDate(addDays(day, 1)) })
            : cutoff
            ? t('markRequest.nightHelper', { time: cutoff })
            : t('markRequest.timesHelper')
        }
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        editable={!busy}
        testID="ask-mark-out"
      />

      <AppText variant="heading" style={gap}>
        {t('markRequest.reasonTitle')}
      </AppText>
      <View style={gap}>
        <ListCard testID="ask-mark-reasons">
          {ATTENDANCE_REQUEST_REASONS.map((r, i) => (
            <ListRow
              key={r}
              label={t(REASON_TEXT[r])}
              trailing={
                r === reason ? (
                  <Chip label={t('leave.selected')} tone="success" icon="check" />
                ) : undefined
              }
              onPress={() => setReason(r)}
              disabled={busy}
              last={i === ATTENDANCE_REQUEST_REASONS.length - 1}
              testID={`ask-mark-reason-${r}`}
            />
          ))}
        </ListCard>
      </View>
      <FormField
        label={t('markRequest.note')}
        value={note}
        onChangeText={setNote}
        maxLength={ATTENDANCE_REQUEST_MAX_NOTE}
        editable={!busy}
        testID="ask-mark-note"
      />
      {message ? (
        <AppText
          variant="secondary"
          color="danger"
          accessibilityLiveRegion="polite"
          testID="ask-mark-message"
        >
          {message}
        </AppText>
      ) : null}
    </Screen>
  );
}

interface DayButtonProps {
  label: string;
  /** The full date, for TalkBack. */
  date: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}

/**
 * One day to choose: a 48 dp pill, `brand` with `textInverse` when chosen, else `bgElevated` with a
 * `borderStrong` outline (the secondary button's face).
 */
function DayButton({ label, date, selected, disabled, onPress, testID }: DayButtonProps) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('calendar.dayLabel', {
        date,
        state: selected ? t('calendar.stateSelected') : '',
      })}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: MIN_TOUCH,
        paddingHorizontal: tokens.space.md,
        borderRadius: tokens.radius.pill,
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: selected ? tokens.color.brand : tokens.color.borderStrong,
        backgroundColor: selected
          ? tokens.color.brand
          : pressed
          ? tokens.color.bgSurface
          : tokens.color.bgElevated,
      })}
      testID={testID}
    >
      <AppText variant="body" color={selected ? 'textInverse' : 'textPrimary'}>
        {label}
      </AppText>
    </Pressable>
  );
}
