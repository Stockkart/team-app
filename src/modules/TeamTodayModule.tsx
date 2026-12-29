/**
 * Team today (team-app-manager R3, R4): the shop's daily register on the phone. Everyone employed
 * on the day with what the day shows (In since, sessions and total, Not in yet, On leave...) and
 * the flags (Late, Late from break, Check-out missing, Marked by hand); pills on top filter by In
 * now, Not in, On leave and Check-out missing. Today's register is read again every 60 seconds
 * while the screen is open; the calendar in the top bar shows an earlier day.
 *
 * With MARK_ATTENDANCE: a person's day has "Mark day" (status, one or more sessions, the reason the
 * shop requires for a hand mark, a note), and the list has "Mark all not-in as present" for the
 * shown date. A locked month refuses with the server's sentence.
 *
 * Views in one route: the list, a person's day, the mark form, the bulk confirm. Errors go through
 * `teamErrorText` (401 → shell, 403 → the state is read again).
 */
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { ManualMarkReason } from '@stockkart/attendance-protocol';

import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
  CalendarSheet,
  Chip,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SessionList,
  SkeletonList,
  StatusCard,
  TextButton,
} from '../components';
import { t, type StringId } from '../i18n';
import { displayDate, kolkataDate } from '../punch/kolkata';
import type { StoredWorkerState } from '../state/authStore';
import { FilterChips } from '../team/FilterChips';
import { teamCan } from './teamRegistry';
import { teamErrorText } from '../team/teamErrors';
import {
  awayText,
  cleanSessions,
  isIn,
  isNotIn,
  matches,
  sessionsOf,
  sessionsText,
  todayCounts,
  workedText,
  type TodayFilter,
} from '../team/today';
import type { SaveAttendanceStatus, TeamDailyRegister, TeamDayRow } from '../team/types';
import { useTheme } from '../theme';

export interface TeamTodayModuleProps extends ShellScreenProps {
  state: StoredWorkerState;
  onBack: () => void;
  /** Phone clock in epoch milliseconds; `Date.now` on the phone. */
  now?: () => number;
}

/** Today's register is read again this often while open (R3.3). */
export const TEAM_TODAY_REFRESH_MS = 60_000;

const FILTER_LABEL: Record<TodayFilter, StringId> = {
  ALL: 'todayFilter.all',
  IN: 'todayFilter.in',
  NOT_IN: 'todayFilter.notIn',
  LEAVE: 'todayFilter.leave',
  MISSING: 'todayFilter.missing',
};

const STATUS_LABEL: Record<TeamDayRow['status'], StringId> = {
  PRESENT: 'teamStatus.present',
  ABSENT: 'teamStatus.absent',
  HALF_DAY: 'teamStatus.halfDay',
  LEAVE: 'teamStatus.leave',
  WEEK_OFF: 'teamStatus.weekOff',
  HOLIDAY: 'teamStatus.holiday',
  UNMARKED: 'teamStatus.unmarked',
  NOT_EMPLOYED: 'teamStatus.notEmployed',
};

const MARK_STATUSES: readonly SaveAttendanceStatus[] = [
  'PRESENT',
  'HALF_DAY',
  'ABSENT',
  'WEEK_OFF',
  'HOLIDAY',
];

const REASONS: readonly ManualMarkReason[] = [
  'FORGOT_PHONE',
  'PHONE_NOT_WORKING',
  'NO_NETWORK',
  'BIOMETRIC_NOT_WORKING',
  'OTHER',
];

const REASON_LABEL: Record<ManualMarkReason, StringId> = {
  FORGOT_PHONE: 'markReason.forgotPhone',
  PHONE_NOT_WORKING: 'markReason.phoneNotWorking',
  NO_NETWORK: 'markReason.noNetwork',
  BIOMETRIC_NOT_WORKING: 'markReason.biometricNotWorking',
  OTHER: 'markReason.other',
};

/** What a row says under the name: sessions and total, or the day's status. Pure. */
export function dayLine(row: TeamDayRow, isToday: boolean): string {
  const sessions = sessionsOf(row);
  if (sessions.length > 0) {
    return [sessionsText(sessions), workedText(row.workedMinutes)].filter(Boolean).join(' · ');
  }
  if (row.status === 'UNMARKED' && isToday) {
    return t('teamToday.notInYet');
  }
  return t(STATUS_LABEL[row.status]);
}

type View_ =
  | { kind: 'list' }
  | { kind: 'day'; employeeId: string }
  | { kind: 'mark'; employeeId: string }
  | { kind: 'bulk' };

export function TeamTodayModule({
  deps,
  shell,
  state,
  onBack,
  now = Date.now,
}: TeamTodayModuleProps) {
  const { tokens } = useTheme();
  const today = kolkataDate(new Date(now()));
  const [date, setDate] = useState(today);
  const [register, setRegister] = useState<TeamDailyRegister | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TodayFilter>('ALL');
  const [view, setView] = useState<View_>({ kind: 'list' });
  const [picking, setPicking] = useState(false);
  const canMark = teamCan(state.team, 'MARK_ATTENDANCE');
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const answer = await deps.account.teamDaily(date === today ? null : date);
      if (live.current) {
        setRegister(answer);
        setError(null);
      }
    } catch (e) {
      const sentence = teamErrorText(e, shell);
      if (sentence && live.current) {
        setError(sentence);
      }
    }
  }, [date, deps.account, shell, today]);

  useEffect(() => {
    setRegister(null);
    void load();
  }, [load]);

  // Every 60 s while the screen is shown, today only (R3.3).
  useFocusEffect(
    useCallback(() => {
      if (date !== today) {
        return undefined;
      }
      const timer = setInterval(() => void load(), TEAM_TODAY_REFRESH_MS);
      return () => clearInterval(timer);
    }, [date, load, today]),
  );

  const rows = register?.rows.filter((r) => r.status !== 'NOT_EMPLOYED') ?? [];
  const row =
    view.kind === 'day' || view.kind === 'mark'
      ? rows.find((r) => r.employeeId === view.employeeId)
      : undefined;

  const saved = useCallback(
    (changed: TeamDayRow[]) => {
      setRegister((current) =>
        current
          ? {
              ...current,
              rows: current.rows.map(
                (r) => changed.find((c) => c.employeeId === r.employeeId && c.date === r.date) ?? r,
              ),
            }
          : current,
      );
      setView(
        view.kind === 'mark' ? { kind: 'day', employeeId: view.employeeId } : { kind: 'list' },
      );
      void load();
    },
    [load, view],
  );

  if (view.kind === 'mark' && row) {
    return (
      <MarkDay
        deps={deps}
        shell={shell}
        row={row}
        onBack={() => setView({ kind: 'day', employeeId: row.employeeId })}
        onSaved={saved}
      />
    );
  }
  if (view.kind === 'day' && row) {
    return (
      <PersonDay
        row={row}
        isToday={date === today}
        canMark={canMark && !row.locked}
        onMark={() => setView({ kind: 'mark', employeeId: row.employeeId })}
        onBack={() => setView({ kind: 'list' })}
      />
    );
  }
  const notIn = rows.filter(isNotIn);
  if (view.kind === 'bulk') {
    return (
      <BulkPresent
        deps={deps}
        shell={shell}
        date={date}
        count={notIn.length}
        needsReason={notIn.some((r) => r.markReasonRequired)}
        onBack={() => setView({ kind: 'list' })}
        onDone={() => {
          setView({ kind: 'list' });
          void load();
        }}
      />
    );
  }

  const counts = todayCounts(rows);
  const shown = rows.filter((r) => matches(r, filter));
  return (
    <Screen
      title={date === today ? t('teamModule.today') : displayDate(date)}
      scroll
      onBack={onBack}
      backTestID="team-today-back"
      action={{
        icon: 'calendar',
        label: t('teamToday.pickDay'),
        onPress: () => setPicking(true),
        testID: 'team-today-calendar',
      }}
      testID="screen-team-today"
    >
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="team-today-error" />
        </View>
      ) : null}
      {register?.locked ? (
        <AppText
          variant="secondary"
          color="textSecondary"
          style={{ marginBottom: tokens.space.sm }}
          testID="team-today-locked"
        >
          {t('teamToday.locked')}
        </AppText>
      ) : null}
      {register ? (
        <FilterChips
          options={(['ALL', 'IN', 'NOT_IN', 'LEAVE', 'MISSING'] as const).map((f) => ({
            key: f,
            label: t(FILTER_LABEL[f]),
            count: counts[f],
          }))}
          selected={filter}
          onSelect={setFilter}
          testID="team-today-filter"
        />
      ) : null}
      {register === null && !error ? <SkeletonList rows={5} testID="team-today-loading" /> : null}
      {register && shown.length === 0 ? (
        <EmptyState sentence={t('teamToday.none')} testID="team-today-empty" />
      ) : null}
      {shown.length > 0 ? (
        <ListCard testID="team-today-list">
          {shown.map((r, i) => (
            <ListRow
              key={r.employeeId}
              label={r.name}
              line={dayLine(r, date === today)}
              trailing={<DayChips row={r} />}
              onPress={() => setView({ kind: 'day', employeeId: r.employeeId })}
              last={i === shown.length - 1}
              testID={`team-day-${r.employeeId}`}
            />
          ))}
        </ListCard>
      ) : null}
      {canMark && register && !register.locked && notIn.length > 0 ? (
        <View style={{ marginTop: tokens.space.lg }}>
          <SecondaryButton
            label={t('teamToday.markAllPresent', { count: notIn.length })}
            onPress={() => setView({ kind: 'bulk' })}
            testID="team-today-mark-all"
          />
        </View>
      ) : null}
      <CalendarSheet
        visible={picking}
        title={t('teamToday.pickDay')}
        from={date}
        to={date}
        min="2020-01-01"
        max={today}
        today={today}
        onDone={(from) => {
          setPicking(false);
          setFilter('ALL');
          setDate(from);
        }}
        onCancel={() => setPicking(false)}
        testID="team-today-sheet"
      />
    </Screen>
  );
}

/** In now / Late / Late from break / Check-out missing / Marked by hand, at most two. */
function DayChips({ row }: { row: TeamDayRow }) {
  const chips: { label: string; tone: 'success' | 'warning' | 'neutral' }[] = [];
  if (isIn(row)) {
    chips.push({ label: t('teamToday.chipIn'), tone: 'success' });
  }
  if (row.missingCheckOut) {
    chips.push({ label: t('teamToday.chipMissing'), tone: 'warning' });
  }
  if (row.late) {
    chips.push({ label: t('teamToday.chipLate'), tone: 'warning' });
  }
  if (row.lateFromBreak) {
    chips.push({ label: t('teamToday.chipLateBreak'), tone: 'warning' });
  }
  if (row.awaySessions && row.awaySessions.length > 0) {
    chips.push({ label: t('teamToday.chipAway'), tone: 'warning' });
  }
  if (chips.length === 0) {
    return null;
  }
  return (
    <View style={{ alignItems: 'flex-end', gap: 4 }}>
      {chips.slice(0, 2).map((c) => (
        <Chip key={c.label} label={c.label} tone={c.tone} />
      ))}
    </View>
  );
}

// ---- a person's day -----------------------------------------------------------------------------

function PersonDay({
  row,
  isToday,
  canMark,
  onMark,
  onBack,
}: {
  row: TeamDayRow;
  isToday: boolean;
  canMark: boolean;
  onMark: () => void;
  onBack: () => void;
}) {
  const { tokens } = useTheme();
  const sessions = row.sessions && row.sessions.length > 0 ? row.sessions : sessionsOf(row);
  const facts: { label: string; value: string }[] = [
    {
      label: t('teamDay.status'),
      value:
        row.status === 'UNMARKED' && isToday
          ? t('teamToday.notInYet')
          : t(STATUS_LABEL[row.status]),
    },
  ];
  if (row.late) {
    facts.push({ label: t('teamDay.flags'), value: t('teamToday.chipLate') });
  }
  if (row.lateFromBreak) {
    facts.push({ label: t('teamDay.flags'), value: t('teamToday.chipLateBreak') });
  }
  if (row.awaySessions && row.awaySessions.length > 0) {
    facts.push({
      label: t('teamDay.away'),
      value: [awayText(row), workedText(row.awayMinutes)].filter(Boolean).join(' · '),
    });
  }
  if (row.breakDeductedMinutes) {
    facts.push({
      label: t('teamDay.breakTaken'),
      value: workedText(row.breakDeductedMinutes) ?? '',
    });
  }
  if (row.markedAt) {
    facts.push({ label: t('teamDay.markedByHand'), value: row.note || t('teamDay.noNote') });
  } else if (row.note) {
    facts.push({ label: t('teamDay.note'), value: row.note });
  }
  const appPunches =
    row.markedAt && row.punchSessions && row.punchSessions.length > 0 ? row.punchSessions : null;
  return (
    <Screen
      title={row.name}
      scroll
      onBack={onBack}
      backTestID="team-day-back"
      testID="screen-team-day"
    >
      <AppText variant="secondary" color="textSecondary" style={{ marginBottom: tokens.space.md }}>
        {[row.code, row.designation, displayDate(row.date)].filter(Boolean).join(' · ')}
      </AppText>
      {sessions.length > 0 ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <SessionList
            sessions={sessions}
            workedMinutes={row.workedMinutes ?? null}
            open={isToday ? 'current' : 'missing'}
            missingCheckOut={!!row.missingCheckOut}
            testID="team-day-sessions"
          />
        </View>
      ) : null}
      <ListCard testID="team-day-facts">
        {facts.map((f, i) => (
          <ListRow
            key={`${f.label}-${i}`}
            label={f.value}
            line={f.label}
            last={i === facts.length - 1}
          />
        ))}
      </ListCard>
      {appPunches ? (
        <AppText
          variant="secondary"
          color="textSecondary"
          style={{ marginTop: tokens.space.md }}
          testID="team-day-app"
        >
          {t('teamDay.appPunches', { sessions: sessionsText(appPunches) })}
        </AppText>
      ) : null}
      {canMark ? (
        <View style={{ marginTop: tokens.space.lg }}>
          <PrimaryButton label={t('teamDay.mark')} onPress={onMark} testID="team-day-mark" />
        </View>
      ) : null}
    </Screen>
  );
}

// ---- mark a day -------------------------------------------------------------------------------

function MarkDay({
  deps,
  shell,
  row,
  onBack,
  onSaved,
}: ShellScreenProps & {
  row: TeamDayRow;
  onBack: () => void;
  onSaved: (rows: TeamDayRow[]) => void;
}) {
  const { tokens } = useTheme();
  const first: SaveAttendanceStatus = MARK_STATUSES.includes(row.status as SaveAttendanceStatus)
    ? (row.status as SaveAttendanceStatus)
    : 'PRESENT';
  const [status, setStatus] = useState<SaveAttendanceStatus>(first);
  const start = (row.sessions && row.sessions.length > 0 ? row.sessions : sessionsOf(row)).map(
    (s) => ({
      in: s.in,
      out: s.out ?? '',
    }),
  );
  const [times, setTimes] = useState<{ in: string; out: string }[]>(
    start.length > 0 ? start : [{ in: '', out: '' }],
  );
  const [reason, setReason] = useState<ManualMarkReason | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [note, setNote] = useState(row.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const withTimes = status === 'PRESENT' || status === 'HALF_DAY';
  const subtitle = [row.name, displayDate(row.date)].join(' · ');

  const save = useCallback(async () => {
    if (busy) {
      return;
    }
    const sessions = withTimes ? cleanSessions(times) : [];
    if (sessions === null) {
      setError(t('teamMark.badTimes'));
      return;
    }
    if (row.markReasonRequired && !reason) {
      setError(t('teamMark.reasonNeeded'));
      return;
    }
    if (reason === 'OTHER' && !reasonText.trim()) {
      setError(t('teamMark.reasonTextNeeded'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const answer = await deps.account.teamSaveDays([
        {
          employeeId: row.employeeId,
          date: row.date,
          status,
          sessions: sessions.length > 0 ? sessions : null,
          note: note.trim() || null,
          reason,
          reasonText: reason === 'OTHER' ? reasonText.trim() : null,
        },
      ]);
      onSaved(answer);
    } catch (e) {
      const sentence = teamErrorText(e, shell);
      setBusy(false);
      if (sentence) {
        setError(sentence);
      }
    }
  }, [busy, deps.account, note, onSaved, reason, reasonText, row, shell, status, times, withTimes]);

  return (
    <Screen
      title={t('teamMark.title')}
      scroll
      onBack={onBack}
      backTestID="team-mark-back"
      testID="screen-team-mark"
      footer={
        <PrimaryButton
          label={t('teamMark.save')}
          onPress={() => void save()}
          loading={busy}
          testID="team-mark-save"
        />
      }
    >
      <AppText variant="secondary" color="textSecondary" style={{ marginBottom: tokens.space.md }}>
        {subtitle}
      </AppText>
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="team-mark-error" />
        </View>
      ) : null}
      <ListCard testID="team-mark-status">
        {MARK_STATUSES.map((s, i) => (
          <ListRow
            key={s}
            label={t(STATUS_LABEL[s])}
            trailing={
              status === s ? (
                <Chip label={t('team.selected')} tone="success" icon="check" />
              ) : undefined
            }
            onPress={() => setStatus(s)}
            last={i === MARK_STATUSES.length - 1}
            testID={`team-mark-status-${s.toLowerCase()}`}
          />
        ))}
      </ListCard>

      {withTimes ? (
        <View style={{ marginTop: tokens.space.lg }} testID="team-mark-sessions">
          <AppText
            variant="secondary"
            color="textSecondary"
            style={{ marginBottom: tokens.space.xs }}
          >
            {t('teamMark.sessions')}
          </AppText>
          {times.map((s, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: tokens.space.sm }}>
              <View style={{ flex: 1 }}>
                <FormField
                  label={t('teamMark.in')}
                  value={s.in}
                  placeholder="09:00"
                  maxLength={5}
                  keyboardType="numbers-and-punctuation"
                  onChangeText={(v) =>
                    setTimes(times.map((x, j) => (j === i ? { ...x, in: v } : x)))
                  }
                  testID={`team-mark-in-${i}`}
                />
              </View>
              <View style={{ flex: 1 }}>
                <FormField
                  label={t('teamMark.out')}
                  value={s.out}
                  placeholder="18:00"
                  maxLength={5}
                  keyboardType="numbers-and-punctuation"
                  onChangeText={(v) =>
                    setTimes(times.map((x, j) => (j === i ? { ...x, out: v } : x)))
                  }
                  testID={`team-mark-out-${i}`}
                />
              </View>
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: tokens.space.md }}>
            <TextButton
              label={t('teamMark.addSession')}
              link
              onPress={() => setTimes([...times, { in: '', out: '' }])}
              testID="team-mark-add-session"
            />
            {times.length > 1 ? (
              <TextButton
                label={t('teamMark.removeSession')}
                link
                onPress={() => setTimes(times.slice(0, -1))}
                testID="team-mark-remove-session"
              />
            ) : null}
          </View>
        </View>
      ) : null}

      <ReasonPicker
        required={!!row.markReasonRequired}
        reason={reason}
        reasonText={reasonText}
        onReason={setReason}
        onReasonText={setReasonText}
      />
      <View style={{ marginTop: tokens.space.lg }}>
        <FormField
          label={t('teamMark.note')}
          value={note}
          onChangeText={setNote}
          maxLength={200}
          testID="team-mark-note"
        />
      </View>
    </Screen>
  );
}

function ReasonPicker({
  required,
  reason,
  reasonText,
  onReason,
  onReasonText,
}: {
  required: boolean;
  reason: ManualMarkReason | null;
  reasonText: string;
  onReason: (r: ManualMarkReason) => void;
  onReasonText: (s: string) => void;
}) {
  const { tokens } = useTheme();
  return (
    <View style={{ marginTop: tokens.space.lg }} testID="team-reason">
      <AppText variant="secondary" color="textSecondary" style={{ marginBottom: tokens.space.xs }}>
        {required ? t('teamReason.titleRequired') : t('teamReason.title')}
      </AppText>
      <ListCard>
        {REASONS.map((r, i) => (
          <ListRow
            key={r}
            label={t(REASON_LABEL[r])}
            trailing={
              reason === r ? (
                <Chip label={t('team.selected')} tone="success" icon="check" />
              ) : undefined
            }
            onPress={() => onReason(r)}
            last={i === REASONS.length - 1}
            testID={`team-reason-${r.toLowerCase()}`}
          />
        ))}
      </ListCard>
      {reason === 'OTHER' ? (
        <View style={{ marginTop: tokens.space.sm }}>
          <FormField
            label={t('teamReason.otherText')}
            value={reasonText}
            onChangeText={onReasonText}
            maxLength={200}
            testID="team-reason-text"
          />
        </View>
      ) : null}
    </View>
  );
}

// ---- everyone not in → present ----------------------------------------------------------------

function BulkPresent({
  deps,
  shell,
  date,
  count,
  needsReason,
  onBack,
  onDone,
}: ShellScreenProps & {
  date: string;
  count: number;
  needsReason: boolean;
  onBack: () => void;
  onDone: () => void;
}) {
  const { tokens } = useTheme();
  const [reason, setReason] = useState<ManualMarkReason | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = useCallback(async () => {
    if (busy) {
      return;
    }
    if (needsReason && !reason) {
      setError(t('teamMark.reasonNeeded'));
      return;
    }
    if (reason === 'OTHER' && !reasonText.trim()) {
      setError(t('teamMark.reasonTextNeeded'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deps.account.teamMarkUnmarkedPresent(
        date,
        reason ? { reason, reasonText: reason === 'OTHER' ? reasonText.trim() : null } : null,
      );
      onDone();
    } catch (e) {
      const sentence = teamErrorText(e, shell);
      setBusy(false);
      if (sentence) {
        setError(sentence);
      }
    }
  }, [busy, date, deps.account, needsReason, onDone, reason, reasonText, shell]);

  return (
    <Screen
      title={t('teamBulk.title')}
      scroll
      onBack={onBack}
      backTestID="team-bulk-back"
      testID="screen-team-bulk"
      footer={
        <PrimaryButton
          label={t('teamBulk.confirm', { count })}
          onPress={() => void go()}
          loading={busy}
          testID="team-bulk-confirm"
        />
      }
    >
      <AppText variant="body" style={{ marginBottom: tokens.space.md }} testID="team-bulk-question">
        {t('teamBulk.question', { count, date: displayDate(date) })}
      </AppText>
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="team-bulk-error" />
        </View>
      ) : null}
      <ReasonPicker
        required={needsReason}
        reason={reason}
        reasonText={reasonText}
        onReason={setReason}
        onReasonText={setReasonText}
      />
    </Screen>
  );
}
