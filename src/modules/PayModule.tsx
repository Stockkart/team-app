/**
 * My pay (team-app-pay): the worker's own pay, read from the account client (`/hr/worker/pay`
 * and `/hr/worker/payslips/**`). The payslips last opened are kept on the phone
 * (`deps.payslipCache`) so they open at once and are then refreshed (team-app-fixes R4.2).
 *
 * - **Home of My pay**: the month under review with "Something wrong?" (A6), the days so far this
 *   salary month (A5, no amounts; a count with dates behind it, absent, leave, half day or not
 *   marked, opens a sheet listing them, team-app-fixes R11), the payslips (A2), the salary and
 *   its split, PF / ESI / professional tax with the UAN and ESI number and links to the EPFO and ESIC sites (A4, D8),
 *   and the advance (A4).
 * - **A payslip**: every line of the PDF: period, days, earnings, deductions, what the shop pays
 *   on top, net pay, payment, the advance left, UAN and ESI number; and "Share PDF" (downloaded
 *   once per payslip through `deps.payslipFiles`, then the share sheet, A2.3, R4.3).
 * - **The advance statement** and **Something wrong?** (a note to the payroll people, A6.2).
 *
 * Amounts are shown by default; the eye in the top bar hides them as ₹ •••• and shows them again,
 * and the choice is kept on the phone (`authStore.hideAmounts`, team-app-fixes R5). One route,
 * several views; the top bar's back arrow returns to My pay's home.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import {
  PAY_QUERY_MAX_NOTE,
  type WorkerAdvanceRow,
  type WorkerDayCounts,
  type WorkerLeaveDate,
  type WorkerMonthDates,
  type WorkerPayResponse,
  type WorkerPayslipResponse,
  type WorkerPayslipSummary,
  type WorkerSalary,
} from '@stockkart/attendance-protocol';

import { accountErrorText } from '../account/session';
import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
  BottomSheet,
  CalendarSheet,
  Chip,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  PrimaryButton,
  Screen,
  SecondaryButton,
  SkeletonList,
  StatusCard,
  monthTitle,
  type TopBarAction,
} from '../components';
import { t } from '../i18n';
import { dayCount, shownInr } from '../pay/money';
import { displayDate } from '../punch/kolkata';
import { useTheme } from '../theme';

/** The EPFO member passbook and the ESIC site (D8). */
export const EPFO_PASSBOOK_URL = 'https://passbook.epfindia.gov.in/MemberPassBook/login';
export const ESIC_URL = 'https://www.esic.gov.in/';

export interface PayModuleProps extends ShellScreenProps {
  onBack: () => void;
}

type PayView =
  | { kind: 'home' }
  | { kind: 'slip'; id: string }
  | { kind: 'advance' }
  | { kind: 'query' };

/** "6 Nov – 5 Dec 2026"-style range of two `yyyy-MM-dd` dates. Pure. */
export function payRange(from: string, to: string): string {
  return from === to ? displayDate(from) : `${displayDate(from)} – ${displayDate(to)}`;
}

/** One date behind a count: the day, and for leave what kind it was. */
export interface DayDate {
  date: string;
  line?: string;
}

/** A row of the month's days; `dates` when the server listed the days behind the count. */
export interface DayRow {
  /** The count's name in `WorkerDayCounts`. */
  id: keyof WorkerDayCounts;
  label: string;
  value: string;
  dates?: DayDate[];
}

/** "Casual · Paid", "Unpaid leave · Unpaid · Half day". Pure. */
export function leaveDateLine(leave: WorkerLeaveDate): string {
  const type = leave.typeName ?? t('pay.dateLeaveTypeGone');
  if (leave.paid) {
    return leave.half ? t('pay.dateLeavePaidHalf', { type }) : t('pay.dateLeavePaid', { type });
  }
  return leave.half ? t('pay.dateLeaveUnpaidHalf', { type }) : t('pay.dateLeaveUnpaid', { type });
}

/**
 * The day rows of a month: present always, the rest only when not zero. With the month's `dates`
 * (My pay, R11) the half-day, leave, absent and not-marked rows carry the dates behind them. Pure.
 */
export function dayRows(d: WorkerDayCounts, dates?: WorkerMonthDates | null): DayRow[] {
  const rows: DayRow[] = [
    { id: 'present', label: t('pay.dayPresent'), value: dayCount(d.present) },
  ];
  const plain = (list: readonly string[] | undefined) => list?.map((date) => ({ date }));
  const leave = (paid: boolean) =>
    dates?.leave
      .filter((l) => l.paid === paid)
      .map((l) => ({ date: l.date, line: leaveDateLine(l) }));
  const optional: [keyof WorkerDayCounts, string, DayDate[] | undefined][] = [
    ['halfDays', t('pay.dayHalf'), plain(dates?.halfDay)],
    ['paidLeave', t('pay.dayPaidLeave'), leave(true)],
    ['unpaidLeave', t('pay.dayUnpaidLeave'), leave(false)],
    ['absent', t('pay.dayAbsent'), plain(dates?.absent)],
    ['weekOff', t('pay.dayWeekOff'), undefined],
    ['holiday', t('pay.dayHoliday'), undefined],
    ['offDayWorked', t('pay.dayOffWorked'), undefined],
    ['unmarked', t('pay.dayUnmarked'), plain(dates?.unmarked)],
  ];
  for (const [id, label, list] of optional) {
    const n = d[id];
    if (n) {
      const row: DayRow = { id, label, value: dayCount(n) };
      if (list && list.length > 0) {
        row.dates = list;
      }
      rows.push(row);
    }
  }
  return rows;
}

/** "₹18,000 a month" / "₹700 a day" / "₹3,60,000 a year". Pure. */
export function salaryText(s: WorkerSalary, show: boolean): string {
  const amount = shownInr(s.amount, show);
  if (s.payType === 'DAILY') return t('pay.salaryDaily', { amount });
  if (s.payType === 'ANNUAL') return t('pay.salaryYearly', { amount });
  return t('pay.salaryMonthly', { amount });
}

/** "cash" / "bank transfer" / "UPI"; the server's word for one this version does not know. */
export function methodText(method: string | null | undefined): string {
  if (method === 'CASH') return t('pay.methodCash');
  if (method === 'BANK') return t('pay.methodBank');
  if (method === 'UPI') return t('pay.methodUpi');
  return method ?? '';
}

export function PayModule({ deps, shell, onBack }: PayModuleProps) {
  const [view, setView] = useState<PayView>({ kind: 'home' });
  // null while the stored choice is read; amounts stay masked for that moment.
  const [hidden, setHidden] = useState<boolean | null>(null);
  const show = hidden === false;
  const [pay, setPay] = useState<WorkerPayResponse | null>(null);
  const [slips, setSlips] = useState<WorkerPayslipSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  /** The count whose dates the sheet lists; null when it is closed. */
  const [datesOf, setDatesOf] = useState<DayRow | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const [p, s] = await Promise.all([deps.account.pay(), deps.account.payslips()]);
      if (live.current) {
        setPay(p);
        setSlips(s);
        setError(null);
      }
    } catch (e) {
      if (!shell.handleError(e) && live.current) {
        setError(accountErrorText(e, t('pay.notReachable')));
      }
    }
  }, [deps.account, shell]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    deps.authStore.hideAmounts().then(
      (stored) => {
        if (live.current) setHidden((current) => current ?? stored);
      },
      () => {
        if (live.current) setHidden((current) => current ?? false);
      },
    );
  }, [deps.authStore]);

  const toggle: TopBarAction = {
    icon: show ? 'eye' : 'eyeOff',
    label: show ? t('pay.hideAmounts') : t('pay.showAmounts'),
    onPress: () => {
      const hide = show;
      setHidden(hide);
      deps.authStore.setHideAmounts(hide).catch(() => undefined);
    },
    testID: 'pay-toggle-amounts',
  };
  const home = () => setView({ kind: 'home' });

  if (view.kind === 'slip') {
    return (
      <PayslipView
        deps={deps}
        shell={shell}
        lineId={view.id}
        show={show}
        toggle={toggle}
        onBack={home}
      />
    );
  }
  if (view.kind === 'advance' && pay?.advance) {
    return <AdvanceView rows={pay.advance.rows} show={show} toggle={toggle} onBack={home} />;
  }
  if (view.kind === 'query' && pay?.review) {
    return (
      <QueryView
        deps={deps}
        shell={shell}
        review={pay.review}
        onBack={home}
        onSent={() => {
          setSent(true);
          home();
        }}
      />
    );
  }

  return (
    <Screen
      title={t('pay.title')}
      scroll
      onBack={onBack}
      backTestID="pay-back"
      action={toggle}
      testID="screen-pay"
    >
      {error ? (
        <Section>
          <StatusCard title={error} tone="warning" testID="pay-error" />
        </Section>
      ) : null}
      {pay === null && !error ? <SkeletonList rows={4} testID="pay-loading" /> : null}

      {sent ? (
        <Section>
          <StatusCard title={t('pay.querySent')} tone="success" testID="pay-query-sent" />
        </Section>
      ) : null}
      {pay?.review ? (
        <Section>
          <StatusCard
            title={t('pay.reviewTitle', { month: monthTitle(pay.review.period) })}
            line={t('pay.reviewLine', { date: displayDate(pay.review.submitBy) })}
            tone="warning"
            action={
              <SecondaryButton
                label={t('pay.reviewAction')}
                onPress={() => setView({ kind: 'query' })}
                testID="pay-something-wrong"
              />
            }
            testID="pay-review"
          />
        </Section>
      ) : null}

      {pay?.month ? (
        <Section>
          <Heading text={t('pay.monthTitle')} />
          <AppText variant="secondary" color="textSecondary" testID="pay-month-range">
            {payRange(pay.month.fromDate, pay.month.toDate)}
          </AppText>
          {pay.month.days ? (
            <ListCard testID="pay-month-days">
              {dayRows(pay.month.days, pay.month.dates).map((r, i, all) => (
                <ListRow
                  key={r.id}
                  label={r.label}
                  trailing={<AppText variant="body">{r.value}</AppText>}
                  onPress={r.dates ? () => setDatesOf(r) : undefined}
                  last={i === all.length - 1}
                  testID={`pay-day-${r.id}`}
                />
              ))}
            </ListCard>
          ) : (
            <EmptyState sentence={t('pay.monthNone')} />
          )}
          <AppText variant="secondary" color="textSecondary">
            {t('pay.monthNote')}
          </AppText>
        </Section>
      ) : null}

      {slips ? (
        <Section>
          <Heading text={t('pay.payslipsTitle')} />
          {slips.length === 0 ? (
            <EmptyState sentence={t('pay.payslipsNone')} testID="pay-payslips-none" />
          ) : (
            <ListCard testID="pay-payslips">
              {slips.map((s, i) => (
                <ListRow
                  key={s.lineId}
                  icon="document"
                  label={monthTitle(s.period)}
                  line={
                    s.paymentStatus === 'PAID' && s.paidAt
                      ? t('pay.paidOn', { date: displayDate(s.paidAt) })
                      : t('pay.notPaid')
                  }
                  trailing={<AppText variant="body">{shownInr(s.net, show)}</AppText>}
                  onPress={() => setView({ kind: 'slip', id: s.lineId })}
                  last={i === slips.length - 1}
                  testID={`pay-slip-${s.lineId}`}
                />
              ))}
            </ListCard>
          )}
        </Section>
      ) : null}

      {pay ? (
        <Section>
          <Heading text={t('pay.salaryTitle')} />
          {pay.salary ? (
            <ListCard testID="pay-salary">
              <ListRow
                label={t('pay.salaryPayLabel')}
                line={t('pay.salaryFrom', { month: monthTitle(pay.salary.effectiveFrom) })}
                trailing={<AppText variant="body">{salaryText(pay.salary, show)}</AppText>}
                last={pay.salary.payType !== 'ANNUAL' && pay.salary.split.length === 0}
              />
              {pay.salary.payType === 'ANNUAL' ? (
                <ListRow
                  label={t('pay.salaryCtcMonth', {
                    amount: shownInr(pay.salary.monthly, show),
                  })}
                  last={pay.salary.split.length === 0}
                />
              ) : null}
              {pay.salary.split.map((p, i) => (
                <ListRow
                  key={p.label}
                  label={p.label}
                  trailing={<AppText variant="body">{shownInr(p.amount, show)}</AppText>}
                  last={i === (pay.salary?.split.length ?? 0) - 1}
                />
              ))}
            </ListCard>
          ) : (
            <EmptyState sentence={t('pay.salaryNone')} />
          )}
        </Section>
      ) : null}

      {pay?.statutory ? (
        <Section>
          <Heading text={t('pay.statutoryTitle')} />
          <ListCard testID="pay-statutory">
            <TakenRow label={t('pay.pf')} taken={pay.statutory.pf} />
            <TakenRow label={t('pay.esi')} taken={pay.statutory.esi} />
            <TakenRow label={t('pay.pt')} taken={pay.statutory.professionalTax} />
            <IdRow label={t('pay.uan')} value={pay.statutory.uan} />
            <IdRow label={t('pay.esiNumber')} value={pay.statutory.esiNumber} last />
          </ListCard>
          <AppText variant="secondary" color="textSecondary">
            {t('pay.copyHint')}
          </AppText>
          <SecondaryButton
            label={t('pay.openEpfo')}
            onPress={() => void deps.openUrl(EPFO_PASSBOOK_URL)}
            testID="pay-open-epfo"
          />
          <SecondaryButton
            label={t('pay.openEsic')}
            onPress={() => void deps.openUrl(ESIC_URL)}
            testID="pay-open-esic"
          />
        </Section>
      ) : null}

      {pay?.advance ? (
        <Section>
          <Heading text={t('pay.advanceTitle')} />
          <ListCard testID="pay-advance">
            <ListRow
              label={t('pay.advanceOwed')}
              trailing={<AppText variant="body">{shownInr(pay.advance.outstanding, show)}</AppText>}
            />
            <ListRow
              label={t('pay.advanceMonthly')}
              trailing={
                <AppText variant="body">{shownInr(pay.advance.monthlyDeduction, show)}</AppText>
              }
            />
            <ListRow
              label={t('pay.advanceAll')}
              onPress={() => setView({ kind: 'advance' })}
              last
              testID="pay-advance-all"
            />
          </ListCard>
        </Section>
      ) : null}
      <DatesSheet row={datesOf} onClose={() => setDatesOf(null)} />
    </Screen>
  );
}

// ---- the dates behind a count -------------------------------------------------------------------

interface DatesSheetProps {
  /** The count whose dates are listed; the sheet is closed while null. */
  row: DayRow | null;
  onClose: () => void;
}

/** A bottom sheet with the count's name and its dates, one row each, and Close (R11.2). */
function DatesSheet({ row, onClose }: DatesSheetProps) {
  const { tokens } = useTheme();
  const dates = row?.dates ?? [];
  return (
    <BottomSheet
      visible={row !== null}
      closeLabel={t('pay.datesClose')}
      onClose={onClose}
      testID="pay-dates-sheet"
    >
      <AppText variant="heading" accessibilityRole="header">
        {row?.label ?? ''}
      </AppText>
      <ScrollView style={{ marginTop: tokens.space.md }}>
        <ListCard testID="pay-dates-list">
          {dates.map((d, i) => (
            <ListRow
              key={`${d.date}-${i}`}
              label={displayDate(d.date)}
              line={d.line}
              last={i === dates.length - 1}
              testID={`pay-date-${d.date}`}
            />
          ))}
        </ListCard>
      </ScrollView>
      <View style={{ marginTop: tokens.space.md }}>
        <SecondaryButton label={t('pay.datesClose')} onPress={onClose} testID="pay-dates-close" />
      </View>
    </BottomSheet>
  );
}

// ---- a payslip --------------------------------------------------------------------------------

interface PayslipViewProps extends ShellScreenProps {
  lineId: string;
  show: boolean;
  toggle: TopBarAction;
  onBack: () => void;
}

function PayslipView({ deps, shell, lineId, show, toggle, onBack }: PayslipViewProps) {
  const [slip, setSlip] = useState<WorkerPayslipResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  useEffect(() => {
    // The copy on the phone first (R4.2), then the server's answer replaces it.
    let answered = false;
    deps.payslipCache.get(lineId).then(
      (cached) => {
        if (cached && !answered && live.current) setSlip(cached);
      },
      () => undefined,
    );
    deps.account
      .payslip(lineId)
      .then((answer) => {
        answered = true;
        if (live.current) {
          setSlip(answer);
          setError(null);
        }
        deps.payslipCache.put(answer).catch(() => undefined);
      })
      .catch((e: unknown) => {
        answered = true;
        if (!shell.handleError(e) && live.current) {
          setError(accountErrorText(e, t('pay.notReachable')));
        }
      });
  }, [deps.account, deps.payslipCache, lineId, shell]);

  const share = useCallback(async () => {
    if (!slip || busy) return;
    setBusy(true);
    setError(null);
    try {
      // Keyed by status too: a PDF saved before the salary was paid has no payment line.
      await deps.payslipFiles.share(
        `${slip.lineId}-${slip.paymentStatus}`,
        `payslip-${slip.period}.pdf`,
        () => deps.account.payslipPdfSource(slip.lineId),
      );
    } catch (e) {
      if (!shell.handleError(e) && live.current) {
        setError(t('pay.slipShareFailed'));
      }
    } finally {
      if (live.current) setBusy(false);
    }
  }, [busy, deps.account, deps.payslipFiles, shell, slip]);

  const days = slip?.dayCounts
    ? [
        ...(slip.dayCounts.employedDays != null
          ? [{ label: t('pay.dayEmployed'), value: dayCount(slip.dayCounts.employedDays) }]
          : []),
        ...dayRows(slip.dayCounts),
      ]
    : [];

  const st = slip?.statutory;
  const employer: { label: string; amount: number }[] = st
    ? [
        { label: t('pay.slipEmployerPension'), amount: st.pfEmployerPension },
        { label: t('pay.slipEmployerFund'), amount: st.pfEmployerFund },
        { label: t('pay.slipEmployerEsi'), amount: st.esiEmployer },
      ].filter((x) => x.amount > 0)
    : [];

  return (
    <Screen
      title={
        slip ? t('pay.slipTitleMonth', { month: monthTitle(slip.period) }) : t('pay.slipTitle')
      }
      scroll
      onBack={onBack}
      backTestID="payslip-back"
      action={toggle}
      footer={
        slip ? (
          <PrimaryButton
            label={t('pay.slipShare')}
            onPress={() => void share()}
            loading={busy}
            testID="payslip-share"
          />
        ) : undefined
      }
      testID="screen-payslip"
    >
      {error ? (
        <Section>
          <StatusCard title={error} tone="warning" testID="payslip-error" />
        </Section>
      ) : null}
      {slip === null && !error ? <SkeletonList rows={4} testID="payslip-loading" /> : null}
      {slip ? (
        <>
          <Section>
            <AppText variant="secondary" color="textSecondary" testID="payslip-period">
              {t('pay.slipPeriod', { range: payRange(slip.fromDate, slip.toDate) })}
            </AppText>
          </Section>
          {slip.dayCounts ? (
            <Section>
              <Heading text={t('pay.slipDays')} />
              <ListCard testID="payslip-days">
                {days.map((r) => (
                  <ListRow
                    key={r.label}
                    label={r.label}
                    trailing={<AppText variant="body">{r.value}</AppText>}
                  />
                ))}
                <ListRow
                  label={t('pay.dayPaid')}
                  trailing={
                    <AppText variant="body">
                      {slip.payType !== 'DAILY' && slip.dayCounts.basisDays
                        ? t('pay.dayPaidOf', {
                            paid: dayCount(slip.dayCounts.paidDays),
                            basis: String(slip.dayCounts.basisDays),
                          })
                        : dayCount(slip.dayCounts.paidDays)}
                    </AppText>
                  }
                  last
                />
              </ListCard>
            </Section>
          ) : null}
          <Section>
            <Heading text={t('pay.slipEarnings')} />
            <AmountCard
              items={slip.earnings}
              total={{ label: t('pay.slipGross'), amount: slip.gross }}
              show={show}
              testID="payslip-earnings"
            />
          </Section>
          <Section>
            <Heading text={t('pay.slipDeductions')} />
            {slip.deductions.length === 0 ? (
              <AppText variant="body">{t('pay.slipNoDeductions')}</AppText>
            ) : (
              <AmountCard
                items={slip.deductions}
                total={{ label: t('pay.slipTotalDeductions'), amount: slip.totalDeductions }}
                show={show}
                testID="payslip-deductions"
              />
            )}
          </Section>
          {employer.length > 0 ? (
            <Section>
              <Heading text={t('pay.slipEmployer')} />
              <AppText variant="secondary" color="textSecondary">
                {t('pay.slipEmployerLine')}
              </AppText>
              <AmountCard items={employer} show={show} testID="payslip-employer" />
            </Section>
          ) : null}
          <Section>
            <ListCard testID="payslip-net">
              {slip.rounding ? (
                <ListRow
                  label={t('pay.slipRounding')}
                  trailing={<AppText variant="body">{shownInr(slip.rounding, show)}</AppText>}
                />
              ) : null}
              <ListRow
                label={t('pay.slipNet')}
                line={
                  slip.paymentStatus === 'PAID' && slip.paidAt
                    ? t('pay.slipPaidBy', {
                        date: displayDate(slip.paidAt),
                        method: methodText(slip.paymentMethod),
                      })
                    : t('pay.notPaid')
                }
                trailing={
                  <AppText variant="heading" testID="payslip-net-amount">
                    {shownInr(slip.net, show)}
                  </AppText>
                }
                last
              />
            </ListCard>
            {slip.advanceOutstandingAfter ? (
              <AppText variant="secondary" color="textSecondary">
                {t('pay.slipAdvanceLeft', {
                  amount: shownInr(slip.advanceOutstandingAfter, show),
                })}
              </AppText>
            ) : null}
          </Section>
          {slip.uan || slip.esiNumber ? (
            <Section>
              <ListCard testID="payslip-ids">
                {slip.uan ? (
                  <IdRow label={t('pay.uan')} value={slip.uan} last={!slip.esiNumber} />
                ) : null}
                {slip.esiNumber ? (
                  <IdRow label={t('pay.esiNumber')} value={slip.esiNumber} last />
                ) : null}
              </ListCard>
            </Section>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

// ---- the advance statement --------------------------------------------------------------------

interface AdvanceViewProps {
  rows: WorkerAdvanceRow[];
  show: boolean;
  toggle: TopBarAction;
  onBack: () => void;
}

function AdvanceView({ rows, show, toggle, onBack }: AdvanceViewProps) {
  // newest first on the phone
  const ordered = [...rows].reverse();
  return (
    <Screen
      title={t('pay.advanceStatement')}
      scroll
      onBack={onBack}
      backTestID="advance-back"
      action={toggle}
      testID="screen-pay-advance"
    >
      <ListCard testID="pay-advance-rows">
        {ordered.map((r, i) => (
          <ListRow
            key={`${r.date}-${r.kind}-${r.advanceId ?? ''}-${i}`}
            label={
              r.kind === 'GIVEN'
                ? t('pay.advanceGiven')
                : t('pay.advanceRecovered', { month: r.period ? monthTitle(r.period) : '' })
            }
            line={
              r.cancelled
                ? `${displayDate(r.date)} · ${t('pay.advanceCancelled')}`
                : `${displayDate(r.date)} · ${t('pay.advanceAfter', {
                    amount: shownInr(r.balance, show),
                  })}`
            }
            trailing={<AppText variant="body">{shownInr(r.amount, show)}</AppText>}
            last={i === ordered.length - 1}
          />
        ))}
      </ListCard>
    </Screen>
  );
}

// ---- something wrong --------------------------------------------------------------------------

interface QueryViewProps extends ShellScreenProps {
  review: NonNullable<WorkerPayResponse['review']>;
  onBack: () => void;
  onSent: () => void;
}

function QueryView({ deps, shell, review, onBack, onSent }: QueryViewProps) {
  const [date, setDate] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const send = useCallback(async () => {
    if (busy) return;
    if (!note.trim()) {
      setMessage(t('pay.queryNoteNeeded'));
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await deps.account.payQuery({ period: review.period, date, note: note.trim() });
      onSent();
    } catch (e) {
      if (!shell.handleError(e) && live.current) {
        setMessage(accountErrorText(e, t('common.notReachable')));
      }
    } finally {
      if (live.current) setBusy(false);
    }
  }, [busy, date, deps.account, note, onSent, review.period, shell]);

  return (
    <Screen
      title={t('pay.queryTitle')}
      scroll
      onBack={onBack}
      backTestID="pay-query-back"
      footer={
        <PrimaryButton
          label={t('pay.querySend')}
          onPress={() => void send()}
          loading={busy}
          testID="pay-query-send"
        />
      }
      testID="screen-pay-query"
    >
      <Section>
        <AppText variant="body">
          {t('pay.queryIntro', { month: monthTitle(review.period) })}
        </AppText>
      </Section>
      <Section>
        <ListCard>
          <ListRow
            icon="calendar"
            label={t('pay.queryDay')}
            line={date ? displayDate(date) : t('pay.queryWholeMonth')}
            onPress={() => setPicking(true)}
            disabled={busy}
            last
            testID="pay-query-day"
          />
        </ListCard>
      </Section>
      <CalendarSheet
        visible={picking}
        title={t('pay.queryDayTitle')}
        from={date ?? review.fromDate}
        to={date ?? review.fromDate}
        min={review.fromDate}
        max={review.toDate}
        today={review.toDate}
        onDone={(f) => {
          setDate(f);
          setPicking(false);
        }}
        onCancel={() => setPicking(false)}
        testID="pay-query-calendar"
      />
      <FormField
        label={t('pay.queryNote')}
        value={note}
        onChangeText={setNote}
        maxLength={PAY_QUERY_MAX_NOTE}
        editable={!busy}
        testID="pay-query-note"
      />
      {message ? (
        <AppText
          variant="secondary"
          color="danger"
          accessibilityLiveRegion="polite"
          testID="pay-query-message"
        >
          {message}
        </AppText>
      ) : null}
    </Screen>
  );
}

// ---- small parts ------------------------------------------------------------------------------

interface SectionProps {
  children: ReactNode;
}

/** A block of My pay with the standard gap below it. */
function Section({ children }: SectionProps) {
  const { tokens } = useTheme();
  return <View style={{ marginBottom: tokens.space.md, gap: tokens.space.sm }}>{children}</View>;
}

interface HeadingProps {
  text: string;
}

function Heading({ text }: HeadingProps) {
  return (
    <AppText variant="heading" accessibilityRole="header">
      {text}
    </AppText>
  );
}

interface TakenRowProps {
  label: string;
  taken: boolean;
}

/** "Provident fund (PF) · Taken". */
function TakenRow({ label, taken }: TakenRowProps) {
  return (
    <ListRow
      label={label}
      trailing={
        <Chip
          label={taken ? t('pay.taken') : t('pay.notTaken')}
          tone={taken ? 'success' : 'neutral'}
        />
      }
    />
  );
}

interface IdRowProps {
  label: string;
  value?: string | null;
  last?: boolean;
}

/** A UAN or ESI number the worker can press and hold to copy (D8). */
function IdRow({ label, value, last }: IdRowProps) {
  return (
    <ListRow
      label={label}
      trailing={
        <AppText variant="body" selectable={Boolean(value)}>
          {value ?? t('pay.notAdded')}
        </AppText>
      }
      last={last}
    />
  );
}

interface AmountCardProps {
  items: { label: string; amount: number }[];
  total?: { label: string; amount: number };
  show: boolean;
  testID?: string;
}

/** Labelled amounts, and a total row when given. */
function AmountCard({ items, total, show, testID }: AmountCardProps) {
  return (
    <ListCard testID={testID}>
      {items.map((x, i) => (
        <ListRow
          key={`${x.label}-${i}`}
          label={x.label}
          trailing={<AppText variant="body">{shownInr(x.amount, show)}</AppText>}
          last={!total && i === items.length - 1}
        />
      ))}
      {total ? (
        <ListRow
          label={total.label}
          trailing={<AppText variant="heading">{shownInr(total.amount, show)}</AppText>}
          last
        />
      ) : null}
    </ListCard>
  );
}
