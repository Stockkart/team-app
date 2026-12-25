/**
 * The Leave module (team-app-requests-notices R1): the worker's balances for the leave year, their
 * leave requests with status, **Ask for leave** with a live preview, and cancelling an own request:
 * a pending one is cancelled at once; an approved one only asks to cancel ("Cancellation
 * requested" until an approver decides), and that ask can be withdrawn (team-app-fixes R8). A
 * preview over the type's "max days in a row" shows the server's sentence and blocks Send like a
 * paid type over its balance (R9.3). Everything goes through the account client
 * (`/hr/worker/leave-requests/**`), which runs My HR's self-service rules on the server; the
 * server's refusals (overlap, a finalised month, not enough balance) are shown word for word.
 *
 * Two views in one route, like a sheet: the list, and the ask form (the top bar's back arrow
 * returns to the list). The list re-reads after a request is sent or cancelled; while it loads,
 * placeholder rows pulse where the balances and requests will be (team-app-ux U2). The dates are
 * picked on a month calendar (`CalendarSheet`, team-app-ux U3). Nothing is cached on the phone: leave needs
 * the server, so offline the list shows the not-reachable line.
 *
 * Errors: a 401 goes to the shell first (`shell.handleError`, R9.3).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import {
  cancelNeedsApproval,
  isCancellable,
  isCancelWithdrawable,
  MAX_LEAVE_TEXT_LENGTH,
  type LeaveBalance,
  type LeavePreviewResponse,
  type LeaveRequestResponse,
  type LeaveRequestStatus,
  type MyLeaveResponse,
} from '@stockkart/attendance-protocol';

import { accountErrorText } from '../account/session';
import type { ShellScreenProps } from '../app/screenProps';
import type { ConfirmPrompt } from '../app/useAppState';
import {
  AppText,
  CalendarSheet,
  Chip,
  EmptyState,
  FormField,
  Icon,
  INPUT_HEIGHT,
  ListCard,
  ListRow,
  PrimaryButton,
  Screen,
  SkeletonList,
  StatusCard,
  type ChipTone,
} from '../components';
import { addDays, kolkataDate } from '../history/kolkataDates';
import { t } from '../i18n';
import { displayDate } from '../punch/kolkata';
import { useTheme } from '../theme';

export interface LeaveModuleProps extends ShellScreenProps {
  onBack: () => void;
  /** Phone clock in epoch milliseconds; `Date.now` on the phone. */
  now?: () => number;
}

/** "1 day", "2.5 days", "Half day" (the server sends half-day steps). */
export function daysText(days: number): string {
  if (days === 0.5) {
    return t('leave.halfDayShort');
  }
  if (days === 1) {
    return t('leave.day');
  }
  return t('leave.days', { count: String(days) });
}

/** "1 working day", "2.5 working days". */
export function workingDaysText(days: number): string {
  return days === 1 ? t('leave.workingDay') : t('leave.workingDays', { days: String(days) });
}

/** The line under a balance row: what is left of a paid type, or that it has no limit. */
export function balanceLine(b: LeaveBalance): string {
  if (!b.paid) {
    return t('leave.unpaid');
  }
  return b.available == null
    ? t('leave.paidNoLimit')
    : t('leave.paidLeft', { days: daysText(b.available) });
}

const STATUS_TEXT: Record<LeaveRequestStatus, Parameters<typeof t>[0]> = {
  PENDING: 'leave.statusPending',
  APPROVED: 'leave.statusApproved',
  REJECTED: 'leave.statusRejected',
  CANCELLED: 'leave.statusCancelled',
  CANCEL_REQUESTED: 'leave.statusCancelRequested',
};

const STATUS_TONE: Record<LeaveRequestStatus, ChipTone> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  CANCELLED: 'neutral',
  CANCEL_REQUESTED: 'warning',
};

/** What tapping an own request does: cancel, ask to cancel, withdraw that ask, or nothing. Pure. */
export type LeaveAction = 'cancel' | 'askCancel' | 'withdraw';

export function actionFor(status: LeaveRequestStatus): LeaveAction | null {
  if (isCancelWithdrawable(status)) {
    return 'withdraw';
  }
  if (cancelNeedsApproval(status)) {
    return 'askCancel';
  }
  return isCancellable(status) ? 'cancel' : null;
}

/** The confirm sheet for each action. */
function confirmFor(step: LeaveAction): ConfirmPrompt {
  switch (step) {
    case 'cancel':
      return {
        question: t('leave.cancelQuestion'),
        explanation: t('leave.cancelExplanation'),
        confirmLabel: t('leave.cancelConfirm'),
        cancelLabel: t('leave.keep'),
      };
    case 'askCancel':
      return {
        question: t('leave.askCancelQuestion'),
        explanation: t('leave.askCancelExplanation'),
        confirmLabel: t('leave.askCancelConfirm'),
        cancelLabel: t('leave.keep'),
      };
    case 'withdraw':
      return {
        question: t('leave.withdrawCancelQuestion'),
        explanation: t('leave.withdrawCancelExplanation'),
        confirmLabel: t('leave.withdrawCancelConfirm'),
        cancelLabel: t('leave.withdrawCancelKeep'),
      };
  }
}

const DONE: Record<LeaveAction, Parameters<typeof t>[0]> = {
  cancel: 'leave.cancelled',
  askCancel: 'leave.cancelRequested',
  withdraw: 'leave.cancelWithdrawn',
};

/** "Mon, 12 May 2025" or "Mon, 12 May 2025 – Wed, 14 May 2025". */
export function rangeText(from: string, to: string): string {
  return from === to ? displayDate(from) : `${displayDate(from)} – ${displayDate(to)}`;
}

export function LeaveModule({ deps, shell, onBack, now = Date.now }: LeaveModuleProps) {
  const [view, setView] = useState<'list' | 'ask'>('list');
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  if (view === 'ask') {
    return (
      <AskLeaveView
        deps={deps}
        shell={shell}
        now={now}
        onBack={() => setView('list')}
        onSent={() => {
          setNotice(t('leave.sent'));
          setReloadKey((k) => k + 1);
          setView('list');
        }}
      />
    );
  }
  return (
    <LeaveListView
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

// ---- the list -----------------------------------------------------------------------------------

interface LeaveListViewProps extends ShellScreenProps {
  onBack: () => void;
  onAsk: () => void;
  notice: string | null;
  setNotice: (text: string | null) => void;
  reloadKey: number;
}

function LeaveListView({
  deps,
  shell,
  onBack,
  onAsk,
  notice,
  setNotice,
  reloadKey,
}: LeaveListViewProps) {
  const { tokens } = useTheme();
  const [data, setData] = useState<MyLeaveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const answer = await deps.account.myLeave();
      if (live.current) {
        setData(answer);
        setError(null);
      }
    } catch (e) {
      if (!shell.handleError(e) && live.current) {
        setError(accountErrorText(e, t('leave.notReachable')));
      }
    } finally {
      if (live.current) {
        setLoading(false);
      }
    }
  }, [deps.account, shell]);

  useEffect(() => {
    void load();
  }, [load, reloadKey]);

  /** A tap on an own request: cancel it, ask to cancel it, or withdraw that ask (R8). */
  const act = useCallback(
    async (request: LeaveRequestResponse) => {
      const step = actionFor(request.status);
      if (step === null) {
        return;
      }
      const yes = await shell.confirm(confirmFor(step));
      if (!yes) {
        return;
      }
      setCancelling(request.id);
      try {
        if (step === 'withdraw') {
          await deps.account.withdrawLeaveCancel(request.id);
        } else {
          await deps.account.cancelLeave(request.id);
        }
        setNotice(t(DONE[step]));
        await load();
      } catch (e) {
        if (!shell.handleError(e) && live.current) {
          setNotice(accountErrorText(e, t('common.notReachable')));
        }
      } finally {
        if (live.current) {
          setCancelling(null);
        }
      }
    },
    [deps.account, load, setNotice, shell],
  );

  const balances = data?.balances?.balances ?? [];
  const requests = data?.requests ?? [];
  const gap = { marginBottom: tokens.space.md };

  return (
    <Screen
      title={t('leave.title')}
      scroll
      onBack={onBack}
      backTestID="leave-back"
      footer={<PrimaryButton label={t('leave.ask')} onPress={onAsk} testID="leave-ask" />}
      testID="screen-leave"
    >
      {notice ? (
        <AppText
          variant="secondary"
          accessibilityLiveRegion="polite"
          style={gap}
          testID="leave-notice"
        >
          {notice}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="secondary" color="danger" style={gap} testID="leave-error">
          {error}
        </AppText>
      ) : null}

      <AppText variant="heading" accessibilityRole="header" style={gap}>
        {t('leave.balancesTitle')}
      </AppText>
      {!data && loading ? (
        <View style={gap}>
          <SkeletonList rows={2} testID="leave-balances-loading" />
        </View>
      ) : null}
      {data && balances.length === 0 ? (
        <AppText variant="secondary" style={gap}>
          {t('leave.notEmployed')}
        </AppText>
      ) : null}
      {balances.length > 0 ? (
        <View style={gap}>
          <ListCard testID="leave-balances">
            {balances.map((b, i) => (
              <ListRow
                key={b.leaveTypeId}
                label={b.leaveTypeName}
                line={balanceLine(b)}
                last={i === balances.length - 1}
                testID={`leave-balance-${b.leaveTypeId}`}
              />
            ))}
          </ListCard>
        </View>
      ) : null}

      <AppText variant="heading" accessibilityRole="header" style={gap}>
        {t('leave.requestsTitle')}
      </AppText>
      {!data && loading ? <SkeletonList rows={3} testID="leave-requests-loading" /> : null}
      {data && requests.length === 0 && !loading ? (
        <EmptyState sentence={t('leave.noRequests')} testID="leave-empty" />
      ) : null}
      {requests.length > 0 ? (
        <ListCard testID="leave-requests">
          {requests.map((r, i) => {
            const step = actionFor(r.status);
            const managerNote = r.cancelDecisionNote ?? r.decisionNote;
            const note = managerNote ? t('leave.managerNote', { note: managerNote }) : null;
            return (
              <ListRow
                key={r.id}
                label={rangeText(r.fromDate, r.toDate)}
                line={[
                  t('leave.requestLine', {
                    days: daysText(r.days),
                    type: r.leaveTypeName ?? '',
                  }),
                  note,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                trailing={<Chip label={t(STATUS_TEXT[r.status])} tone={STATUS_TONE[r.status]} />}
                onPress={step ? () => void act(r) : undefined}
                loading={cancelling === r.id}
                disabled={cancelling != null}
                last={i === requests.length - 1}
                testID={`leave-request-${r.id}`}
              />
            );
          })}
        </ListCard>
      ) : null}
    </Screen>
  );
}

// ---- the ask form -------------------------------------------------------------------------------

interface AskLeaveViewProps extends ShellScreenProps {
  now: () => number;
  onBack: () => void;
  onSent: () => void;
}

/** How far the calendar reaches either side of today; the server refuses longer leave anyway. */
const MAX_REACH_DAYS = 366;

function AskLeaveView({ deps, shell, now, onBack, onSent }: AskLeaveViewProps) {
  const { tokens } = useTheme();
  const today = useMemo(() => kolkataDate(now()), [now]);
  const [types, setTypes] = useState<LeaveBalance[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [typeId, setTypeId] = useState<string | null>(null);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [halfDay, setHalfDay] = useState(false);
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<LeavePreviewResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  // The leave types the worker can use are the ones they have a balance row for.
  useEffect(() => {
    deps.account
      .myLeave()
      .then((answer) => {
        if (live.current) {
          setTypes(answer.balances?.balances ?? []);
        }
      })
      .catch((e: unknown) => {
        if (!shell.handleError(e) && live.current) {
          setTypes([]);
          setMessage(accountErrorText(e, t('common.notReachable')));
        }
      });
  }, [deps.account, shell]);

  const single = from === to;
  const half = single && halfDay;

  // Preview whenever the choice changes; an old answer never overwrites a newer one.
  const ask = useRef(0);
  useEffect(() => {
    if (!typeId) {
      setPreview(null);
      return;
    }
    const mine = ++ask.current;
    deps.account
      .previewLeave({ leaveTypeId: typeId, fromDate: from, toDate: to, halfDay: half })
      .then((answer) => {
        if (live.current && mine === ask.current) {
          setPreview(answer);
          setMessage(null);
        }
      })
      .catch((e: unknown) => {
        if (!shell.handleError(e) && live.current && mine === ask.current) {
          setPreview(null);
          setMessage(accountErrorText(e, t('common.notReachable')));
        }
      });
  }, [deps.account, shell, typeId, from, to, half]);

  const chosen = types?.find((x) => x.leaveTypeId === typeId);
  // Refused by the server either way: over the paid balance, or over "max days in a row" (R9.3).
  const tooLong = Boolean(preview?.blocked);
  const over = tooLong || Boolean(preview?.paid && preview.exceedsBalance);

  const send = useCallback(async () => {
    if (busy) {
      return;
    }
    if (!typeId) {
      setMessage(t('leave.pickType'));
      return;
    }
    if (over) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await deps.account.requestLeave({
        leaveTypeId: typeId,
        fromDate: from,
        toDate: to,
        halfDay: half,
        reason,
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
  }, [busy, deps.account, from, half, onSent, over, reason, shell, to, typeId]);

  const gap = { marginBottom: tokens.space.md };

  let previewText: string | null = null;
  if (preview) {
    if (preview.days === 0) {
      previewText = t('leave.previewNoDays');
    } else if (tooLong) {
      previewText =
        preview.blockedMessage ??
        t('leave.previewTooLong', {
          type: chosen?.leaveTypeName ?? '',
          days: String(preview.maxConsecutiveDays ?? ''),
        });
    } else if (over) {
      previewText = t('leave.previewOver', {
        type: chosen?.leaveTypeName ?? '',
        left: daysText(preview.available ?? 0),
      });
    } else if (preview.paid && preview.available != null) {
      previewText = t('leave.previewLeft', {
        days: workingDaysText(preview.days),
        left: daysText(Math.max(0, preview.available - preview.days)),
      });
    } else {
      previewText = workingDaysText(preview.days);
    }
  }

  return (
    <Screen
      title={t('leave.askTitle')}
      scroll
      onBack={onBack}
      backTestID="ask-leave-back"
      footer={
        <PrimaryButton
          label={t('leave.send')}
          onPress={() => void send()}
          loading={busy}
          disabled={over || (preview != null && preview.days === 0)}
          testID="leave-send"
        />
      }
      testID="screen-ask-leave"
    >
      <AppText variant="heading" style={gap}>
        {t('leave.typeLabel')}
      </AppText>
      <View style={gap}>
        {types === null ? <SkeletonList rows={2} testID="ask-leave-types-loading" /> : null}
        <ListCard testID="ask-leave-types">
          {(types ?? []).map((b, i) => (
            <ListRow
              key={b.leaveTypeId}
              label={b.leaveTypeName}
              line={balanceLine(b)}
              trailing={
                b.leaveTypeId === typeId ? (
                  <Chip label={t('leave.selected')} tone="success" icon="check" />
                ) : undefined
              }
              onPress={() => setTypeId(b.leaveTypeId)}
              disabled={busy}
              last={i === (types ?? []).length - 1}
              testID={`ask-leave-type-${b.leaveTypeId}`}
            />
          ))}
        </ListCard>
      </View>

      <DateField
        value={rangeText(from, to)}
        onPress={() => setPicking(true)}
        disabled={busy}
        testID="ask-leave-dates"
      />
      <CalendarSheet
        visible={picking}
        title={t('leave.datesTitle')}
        from={from}
        to={to}
        min={addDays(today, -MAX_REACH_DAYS)}
        max={addDays(today, MAX_REACH_DAYS)}
        today={today}
        onDone={(f, tt) => {
          setFrom(f);
          setTo(tt);
          setPicking(false);
        }}
        onCancel={() => setPicking(false)}
        testID="ask-leave-calendar"
      />

      <View style={gap}>
        <ListCard>
          <ListRow
            label={t('leave.halfDay')}
            line={single ? undefined : t('leave.halfDayOnlyOneDay')}
            trailing={
              <Chip
                label={half ? t('leave.halfDayOn') : t('leave.halfDayOff')}
                tone={half ? 'success' : 'neutral'}
              />
            }
            onPress={single ? () => setHalfDay((v) => !v) : undefined}
            disabled={!single || busy}
            last
            testID="ask-leave-half-day"
          />
        </ListCard>
      </View>

      <FormField
        label={t('leave.reason')}
        value={reason}
        onChangeText={setReason}
        maxLength={MAX_LEAVE_TEXT_LENGTH}
        editable={!busy}
        testID="ask-leave-reason"
      />

      {previewText ? (
        <View style={gap}>
          <StatusCard
            title={previewText}
            tone={over || preview?.days === 0 ? 'warning' : 'success'}
            testID="ask-leave-preview"
          />
        </View>
      ) : null}
      {message ? (
        <AppText
          variant="secondary"
          color="danger"
          accessibilityLiveRegion="polite"
          testID="ask-leave-message"
        >
          {message}
        </AppText>
      ) : null}
    </Screen>
  );
}

interface DateFieldProps {
  /** The range as the screen shows it. */
  value: string;
  onPress: () => void;
  disabled: boolean;
  testID: string;
}

/**
 * The "Dates" field: looks like a `FormField` (56 dp, `radius.field`, `borderStrong` outline, the
 * label above the value) with a calendar icon; a tap opens the calendar sheet.
 */
function DateField({ value, onPress, disabled, testID }: DateFieldProps) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('leave.datesLabel', { range: value })}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: INPUT_HEIGHT,
        marginBottom: tokens.space.md,
        paddingHorizontal: tokens.space.md,
        paddingVertical: tokens.space.sm,
        borderRadius: tokens.radius.field,
        borderWidth: 1,
        borderColor: tokens.color.borderStrong,
        backgroundColor: pressed ? tokens.color.bgSurface : tokens.color.bgElevated,
        flexDirection: 'row',
        alignItems: 'center',
      })}
      testID={testID}
    >
      <View style={{ flex: 1 }}>
        <AppText variant="secondary" color="textSecondary">
          {t('leave.dates')}
        </AppText>
        <AppText variant="body" testID={`${testID}-value`}>
          {value}
        </AppText>
      </View>
      <Icon name="calendar" size={22} color="brand" />
    </Pressable>
  );
}
