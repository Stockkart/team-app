/**
 * Payroll status (team-app-manager R11): each salary month's run, newest first, with where it
 * stands (Draft, Finalised; how many are paid), and for a draft month who still has days not
 * marked. On top, the workers' "Something wrong?" notes (the bell's PAY_QUERY rows), newest
 * first; opening one marks it read. Running, finalising and paying stay on the web (D7).
 *
 * Amounts (the month's net) show only with VIEW_SALARIES; otherwise counts only (R11, R7.2).
 *
 * Views in one route: the list and one month. Errors go through `teamErrorText`.
 */
import type { HrNotificationResponse } from '@stockkart/attendance-protocol';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
  Chip,
  EmptyState,
  ListCard,
  ListRow,
  Screen,
  SkeletonList,
  StatusCard,
  monthTitle,
} from '../components';
import { kolkataDate, parseInstant } from '../history/kolkataDates';
import { t, type StringId } from '../i18n';
import { formatInr } from '../pay/money';
import { displayDate } from '../punch/kolkata';
import type { StoredWorkerState } from '../state/authStore';
import { teamErrorText } from '../team/teamErrors';
import type { PayrollRunStatus, TeamPayrollRun, TeamUnmarkedDays } from '../team/types';
import { useTheme } from '../theme';
import { teamCan } from './teamRegistry';

export interface PayrollStatusModuleProps extends ShellScreenProps {
  state: StoredWorkerState;
  onBack: () => void;
}

const STATUS_LABEL: Record<PayrollRunStatus, StringId> = {
  DRAFT: 'payrollStatus.draft',
  FINALISING: 'payrollStatus.finalising',
  FINALISED: 'payrollStatus.finalised',
  REOPENING: 'payrollStatus.reopening',
};

/** "3 of 5 paid", from the run's lines; null when the run carries none. Pure. */
export function paidLine(run: TeamPayrollRun): string | null {
  if (!run.lines || run.lines.length === 0) {
    return null;
  }
  const paid = run.lines.filter((l) => l.paymentStatus === 'PAID').length;
  return t('teamPayroll.paidCount', { paid: String(paid), total: String(run.lines.length) });
}

function dateOf(iso: string): string {
  const ms = parseInstant(iso);
  return ms == null ? iso : displayDate(kolkataDate(ms));
}

export function PayrollStatusModule({ deps, shell, state, onBack }: PayrollStatusModuleProps) {
  const { tokens } = useTheme();
  const showAmounts = teamCan(state.team, 'VIEW_SALARIES');
  const [runs, setRuns] = useState<TeamPayrollRun[] | null>(null);
  const [questions, setQuestions] = useState<HrNotificationResponse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const [r, n] = await Promise.all([
        deps.account.teamPayrollRuns(),
        deps.account.notifications().catch(() => null),
      ]);
      if (!live.current) {
        return;
      }
      setRuns(r);
      setQuestions(n ? n.items.filter((x) => x.type === 'PAY_QUERY') : []);
      setError(null);
    } catch (e) {
      const sentence = teamErrorText(e, shell);
      if (sentence && live.current) {
        setError(sentence);
        setRuns((current) => current ?? []);
      }
    }
  }, [deps.account, shell]);

  useEffect(() => {
    void load();
  }, [load]);

  const readQuestion = useCallback(
    (q: HrNotificationResponse) => {
      if (q.read) {
        return;
      }
      setQuestions(
        (current) => current?.map((x) => (x.id === q.id ? { ...x, read: true } : x)) ?? current,
      );
      deps.account.markRead(q.id).catch((e: unknown) => {
        shell.handleError(e);
      });
    },
    [deps.account, shell],
  );

  const opened = openId ? runs?.find((r) => r.id === openId) : undefined;
  if (opened) {
    return (
      <PayrollMonth
        deps={deps}
        shell={shell}
        runId={opened.id}
        showAmounts={showAmounts}
        onBack={() => setOpenId(null)}
      />
    );
  }

  return (
    <Screen
      title={t('teamModule.payroll')}
      scroll
      onBack={onBack}
      backTestID="payroll-status-back"
      testID="screen-payroll-status"
    >
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="payroll-status-error" />
        </View>
      ) : null}
      {questions && questions.length > 0 ? (
        <View style={{ marginBottom: tokens.space.lg }}>
          <AppText
            variant="secondary"
            color="textSecondary"
            style={{ marginBottom: tokens.space.xs }}
          >
            {t('teamPayroll.questions')}
          </AppText>
          <ListCard testID="payroll-questions">
            {questions.map((q, i) => (
              <ListRow
                key={q.id}
                label={q.text}
                line={dateOf(q.createdAt)}
                trailing={q.read ? undefined : <Chip label={t('notices.new')} tone="accent" />}
                onPress={() => readQuestion(q)}
                last={i === questions.length - 1}
                testID={`payroll-question-${q.id}`}
              />
            ))}
          </ListCard>
        </View>
      ) : null}
      <AppText variant="secondary" color="textSecondary" style={{ marginBottom: tokens.space.xs }}>
        {t('teamPayroll.months')}
      </AppText>
      {runs === null ? <SkeletonList rows={3} testID="payroll-status-loading" /> : null}
      {runs && runs.length === 0 && !error ? (
        <EmptyState sentence={t('teamPayroll.none')} testID="payroll-status-empty" />
      ) : null}
      {runs && runs.length > 0 ? (
        <ListCard testID="payroll-runs">
          {runs.map((r, i) => (
            <ListRow
              key={r.id}
              label={monthTitle(r.period)}
              line={[
                t(STATUS_LABEL[r.status]),
                r.totals
                  ? t('teamPayroll.people', { count: String(r.totals.employeeCount) })
                  : null,
                showAmounts && r.totals ? formatInr(r.totals.net) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              trailing={
                <Chip
                  label={t(STATUS_LABEL[r.status])}
                  tone={r.status === 'FINALISED' ? 'success' : 'warning'}
                />
              }
              onPress={() => setOpenId(r.id)}
              last={i === runs.length - 1}
              testID={`payroll-run-${r.id}`}
            />
          ))}
        </ListCard>
      ) : null}
      <AppText variant="secondary" color="textSecondary" style={{ marginTop: tokens.space.md }}>
        {t('teamPayroll.webOnly')}
      </AppText>
    </Screen>
  );
}

function PayrollMonth({
  deps,
  shell,
  runId,
  showAmounts,
  onBack,
}: ShellScreenProps & { runId: string; showAmounts: boolean; onBack: () => void }) {
  const { tokens } = useTheme();
  const [run, setRun] = useState<TeamPayrollRun | null>(null);
  const [unmarked, setUnmarked] = useState<TeamUnmarkedDays | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    deps.account.teamPayrollRun(runId).then(
      (r) => {
        if (!current) {
          return;
        }
        setRun(r);
        if (r.status === 'DRAFT') {
          deps.account.teamPayrollUnmarked(runId).then(
            (u) => current && setUnmarked(u),
            () => undefined,
          );
        }
      },
      (e: unknown) => current && setError(teamErrorText(e, shell)),
    );
    return () => {
      current = false;
    };
  }, [deps.account, runId, shell]);

  const lines = run?.lines ?? [];
  return (
    <Screen
      title={run ? monthTitle(run.period) : t('teamModule.payroll')}
      scroll
      onBack={onBack}
      backTestID="payroll-month-back"
      testID="screen-payroll-month"
    >
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="payroll-month-error" />
        </View>
      ) : null}
      {run === null && !error ? <SkeletonList rows={4} testID="payroll-month-loading" /> : null}
      {run ? (
        <>
          <ListCard testID="payroll-month-facts">
            <ListRow label={t(STATUS_LABEL[run.status])} line={t('teamPayroll.state')} />
            {run.fromDate && run.toDate ? (
              <ListRow
                label={`${displayDate(run.fromDate)} – ${displayDate(run.toDate)}`}
                line={t('teamPayroll.dates')}
              />
            ) : null}
            {paidLine(run) ? (
              <ListRow label={paidLine(run) ?? ''} line={t('teamPayroll.payments')} />
            ) : null}
            {showAmounts && run.totals ? (
              <ListRow label={formatInr(run.totals.net)} line={t('teamPayroll.net')} last />
            ) : null}
          </ListCard>
          {unmarked && unmarked.employees.length > 0 ? (
            <View style={{ marginTop: tokens.space.lg }}>
              <AppText
                variant="secondary"
                color="warning"
                style={{ marginBottom: tokens.space.xs }}
              >
                {t('teamPayroll.unmarked')}
              </AppText>
              <ListCard testID="payroll-month-unmarked">
                {unmarked.employees.map((e, i) => (
                  <ListRow
                    key={e.employeeId}
                    label={e.name}
                    line={e.dates.map(displayDate).join(', ')}
                    last={i === unmarked.employees.length - 1}
                  />
                ))}
              </ListCard>
            </View>
          ) : null}
          {lines.length > 0 ? (
            <View style={{ marginTop: tokens.space.lg }}>
              <ListCard testID="payroll-month-lines">
                {lines.map((l, i) => (
                  <ListRow
                    key={l.id}
                    label={l.employeeSnapshot.name}
                    line={showAmounts ? formatInr(l.net) : l.employeeSnapshot.code}
                    trailing={
                      <Chip
                        label={
                          l.paymentStatus === 'PAID'
                            ? t('teamPayroll.paid')
                            : t('teamPayroll.notPaid')
                        }
                        tone={l.paymentStatus === 'PAID' ? 'success' : 'neutral'}
                      />
                    }
                    last={i === lines.length - 1}
                  />
                ))}
              </ListCard>
            </View>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}
