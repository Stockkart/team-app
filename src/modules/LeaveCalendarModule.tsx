/**
 * Leave calendar (team-app-manager R9): who is off on each day of a salary month, from the web's
 * month register (`/hr/attendance/month`), today onwards for this month and every day for the
 * next. Approved leave only (pending requests are in Approvals); a half day says so.
 *
 * With MARK_ATTENDANCE: "Record leave" for someone (the employee, the leave type, the dates on a
 * calendar, half day, a reason), with the server's preview of the days and the balance before
 * saving; recorded leave is approved at once, as on the web.
 *
 * Views in one route: the calendar and the record form. Errors go through `teamErrorText`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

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
  SkeletonList,
  StatusCard,
  monthTitle,
  rangeSummary,
} from '../components';
import { t } from '../i18n';
import { displayDate, kolkataDate } from '../punch/kolkata';
import type { StoredWorkerState } from '../state/authStore';
import { FilterChips } from '../team/FilterChips';
import { teamErrorText } from '../team/teamErrors';
import type {
  TeamLeavePreview,
  TeamLeaveType,
  TeamMonthRegister,
  TeamRecordLeave,
} from '../team/types';
import { useTheme } from '../theme';
import { teamCan } from './teamRegistry';

export interface LeaveCalendarModuleProps extends ShellScreenProps {
  state: StoredWorkerState;
  onBack: () => void;
  /** Phone clock in epoch milliseconds; `Date.now` on the phone. */
  now?: () => number;
}

/** `YYYY-MM` of a `yyyy-MM-dd` date, and the month after. Pure. */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

export interface OffDay {
  date: string;
  people: { employeeId: string; name: string; halfDay: boolean }[];
}

/** The days on or after `from` with someone on leave, in date order. Pure. */
export function offDays(register: TeamMonthRegister, from: string): OffDay[] {
  const days: OffDay[] = [];
  register.dates.forEach((date, i) => {
    if (date < from) {
      return;
    }
    const people = register.rows
      .filter((r) => r.cells[i] && (r.cells[i].status === 'LEAVE' || r.cells[i].halfDayLeave))
      .map((r) => ({ employeeId: r.employeeId, name: r.name, halfDay: !!r.cells[i].halfDayLeave }));
    if (people.length > 0) {
      days.push({ date, people });
    }
  });
  return days;
}

type Which = 'THIS' | 'NEXT';

export function LeaveCalendarModule({
  deps,
  shell,
  state,
  onBack,
  now = Date.now,
}: LeaveCalendarModuleProps) {
  const { tokens } = useTheme();
  const today = kolkataDate(new Date(now()));
  const [which, setWhich] = useState<Which>('THIS');
  const [register, setRegister] = useState<TeamMonthRegister | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const month = which === 'THIS' ? monthOf(today) : nextMonth(monthOf(today));
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const load = useCallback(async () => {
    setRegister(null);
    try {
      const answer = await deps.account.teamMonth(month);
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
  }, [deps.account, month, shell]);

  useEffect(() => {
    void load();
  }, [load]);

  if (recording && register) {
    return (
      <RecordLeave
        deps={deps}
        shell={shell}
        people={register.rows.map((r) => ({ id: r.employeeId, name: r.name }))}
        today={today}
        onBack={() => setRecording(false)}
        onDone={() => {
          setRecording(false);
          setNotice(t('teamLeave.recorded'));
          void load();
        }}
      />
    );
  }

  const days = register ? offDays(register, which === 'THIS' ? today : '') : [];
  return (
    <Screen
      title={t('teamModule.leaveCalendar')}
      scroll
      onBack={onBack}
      backTestID="leave-calendar-back"
      testID="screen-leave-calendar"
      footer={
        teamCan(state.team, 'MARK_ATTENDANCE') && register ? (
          <PrimaryButton
            label={t('teamLeave.record')}
            onPress={() => setRecording(true)}
            testID="leave-calendar-record"
          />
        ) : undefined
      }
    >
      <FilterChips
        options={[
          { key: 'THIS' as const, label: monthTitle(monthOf(today)) },
          { key: 'NEXT' as const, label: monthTitle(nextMonth(monthOf(today))) },
        ]}
        selected={which}
        onSelect={setWhich}
        testID="leave-calendar-month"
      />
      {notice ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={notice} tone="success" testID="leave-calendar-notice" />
        </View>
      ) : null}
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="leave-calendar-error" />
        </View>
      ) : null}
      {register === null && !error ? (
        <SkeletonList rows={4} testID="leave-calendar-loading" />
      ) : null}
      {register && days.length === 0 ? (
        <EmptyState sentence={t('teamLeave.nobodyOff')} testID="leave-calendar-empty" />
      ) : null}
      {days.map((d) => (
        <View key={d.date} style={{ marginBottom: tokens.space.md }} testID={`leave-day-${d.date}`}>
          <AppText
            variant="secondary"
            color="textSecondary"
            style={{ marginBottom: tokens.space.xs }}
          >
            {d.date === today
              ? t('teamLeave.today', { date: displayDate(d.date) })
              : displayDate(d.date)}
          </AppText>
          <ListCard>
            {d.people.map((p, i) => (
              <ListRow
                key={p.employeeId}
                label={p.name}
                trailing={
                  p.halfDay ? <Chip label={t('teamLeave.halfDay')} tone="neutral" /> : undefined
                }
                last={i === d.people.length - 1}
              />
            ))}
          </ListCard>
        </View>
      ))}
    </Screen>
  );
}

// ---- record leave -----------------------------------------------------------------------------

function RecordLeave({
  deps,
  shell,
  people,
  today,
  onBack,
  onDone,
}: ShellScreenProps & {
  people: { id: string; name: string }[];
  today: string;
  onBack: () => void;
  onDone: () => void;
}) {
  const { tokens } = useTheme();
  const [types, setTypes] = useState<TeamLeaveType[] | null>(null);
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [typeId, setTypeId] = useState<string | null>(null);
  const [range, setRange] = useState<{ from: string; to: string }>({ from: today, to: today });
  const [picking, setPicking] = useState(false);
  const [halfDay, setHalfDay] = useState(false);
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<TeamLeavePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    deps.account.teamLeaveTypes().then(
      (all) => setTypes(all.filter((x) => x.active !== false)),
      (e: unknown) => setError(teamErrorText(e, shell)),
    );
  }, [deps.account, shell]);

  // What the preview depends on; the reason does not change the days, so it is added only on save.
  const picked = useMemo<TeamRecordLeave | null>(
    () =>
      employeeId && typeId
        ? {
            employeeId,
            leaveTypeId: typeId,
            fromDate: range.from,
            toDate: range.to,
            halfDay: halfDay && range.from === range.to,
          }
        : null,
    [employeeId, halfDay, range, typeId],
  );

  // The server's days and balance for what is picked (R9).
  useEffect(() => {
    setPreview(null);
    if (!picked) {
      return undefined;
    }
    let current = true;
    deps.account.teamLeavePreview(picked).then(
      (p) => {
        if (current) {
          setPreview(p);
        }
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [deps.account, picked]);

  const save = useCallback(async () => {
    if (busy || !picked) {
      setError(picked ? null : t('teamLeave.pickBoth'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deps.account.teamRecordLeave({ ...picked, reason: reason.trim() || null });
      onDone();
    } catch (e) {
      setBusy(false);
      setError(teamErrorText(e, shell));
    }
  }, [busy, deps.account, onDone, picked, reason, shell]);

  const blocked = !!preview?.blocked || !!preview?.exceedsBalance;
  return (
    <Screen
      title={t('teamLeave.record')}
      scroll
      onBack={onBack}
      backTestID="record-leave-back"
      testID="screen-record-leave"
      footer={
        <PrimaryButton
          label={t('teamLeave.save')}
          onPress={() => void save()}
          loading={busy}
          disabled={blocked}
          testID="record-leave-save"
        />
      }
    >
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="record-leave-error" />
        </View>
      ) : null}
      <AppText variant="secondary" color="textSecondary" style={{ marginBottom: tokens.space.xs }}>
        {t('teamLeave.who')}
      </AppText>
      <ListCard testID="record-leave-people">
        {people.map((p, i) => (
          <ListRow
            key={p.id}
            label={p.name}
            trailing={
              employeeId === p.id ? (
                <Chip label={t('team.selected')} tone="success" icon="check" />
              ) : undefined
            }
            onPress={() => setEmployeeId(p.id)}
            last={i === people.length - 1}
            testID={`record-leave-person-${p.id}`}
          />
        ))}
      </ListCard>
      <AppText
        variant="secondary"
        color="textSecondary"
        style={{ marginTop: tokens.space.lg, marginBottom: tokens.space.xs }}
      >
        {t('teamLeave.type')}
      </AppText>
      {types === null ? <SkeletonList rows={2} testID="record-leave-types-loading" /> : null}
      {types ? (
        <ListCard testID="record-leave-types">
          {types.map((x, i) => (
            <ListRow
              key={x.id}
              label={x.name}
              trailing={
                typeId === x.id ? (
                  <Chip label={t('team.selected')} tone="success" icon="check" />
                ) : undefined
              }
              onPress={() => setTypeId(x.id)}
              last={i === types.length - 1}
              testID={`record-leave-type-${x.id}`}
            />
          ))}
        </ListCard>
      ) : null}
      <View style={{ marginTop: tokens.space.lg }}>
        <ListCard>
          <ListRow
            icon="calendar"
            label={rangeSummary(range.from, range.to)}
            line={t('teamLeave.dates')}
            onPress={() => setPicking(true)}
            testID="record-leave-dates"
          />
          {range.from === range.to ? (
            <ListRow
              label={t('teamLeave.halfDay')}
              trailing={
                halfDay ? (
                  <Chip label={t('team.selected')} tone="success" icon="check" />
                ) : undefined
              }
              onPress={() => setHalfDay(!halfDay)}
              last
              testID="record-leave-half"
            />
          ) : null}
        </ListCard>
      </View>
      <View style={{ marginTop: tokens.space.lg }}>
        <FormField
          label={t('teamLeave.reason')}
          value={reason}
          onChangeText={setReason}
          maxLength={200}
          testID="record-leave-reason"
        />
      </View>
      {preview ? (
        <AppText
          variant="secondary"
          color={blocked ? 'warning' : 'textSecondary'}
          style={{ marginTop: tokens.space.sm }}
          testID="record-leave-preview"
        >
          {preview.blocked && preview.blockedMessage
            ? preview.blockedMessage
            : preview.exceedsBalance
            ? t('teamLeave.overBalance', { available: String(preview.available ?? 0) })
            : t('teamLeave.preview', { days: String(preview.days) })}
        </AppText>
      ) : null}
      <CalendarSheet
        visible={picking}
        title={t('teamLeave.dates')}
        from={range.from}
        to={range.to}
        min={today.slice(0, 4) + '-01-01'}
        max={`${Number(today.slice(0, 4)) + 1}-12-31`}
        today={today}
        onDone={(from, to) => {
          setPicking(false);
          setRange({ from, to });
          if (from !== to) {
            setHalfDay(false);
          }
        }}
        onCancel={() => setPicking(false)}
        testID="record-leave-sheet"
      />
    </Screen>
  );
}
