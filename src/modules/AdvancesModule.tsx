/**
 * Advances (team-app-manager R12): the shop's advances still owed first, each with what is left
 * and the monthly cut; "Give advance" records one (the employee, the date on a calendar, the
 * amount, the monthly cut, cash / bank / UPI, a note), the web's own rules (`/hr/advances`,
 * MANAGE_ADVANCES). Cancelling an advance stays on the web, which asks for a reason.
 *
 * Views in one route: the list and the form. Errors go through `teamErrorText`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { ShellScreenProps } from '../app/screenProps';
import {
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
} from '../components';
import { t, type StringId } from '../i18n';
import { formatInr } from '../pay/money';
import { displayDate, kolkataDate } from '../punch/kolkata';
import { FilterChips } from '../team/FilterChips';
import { teamErrorText } from '../team/teamErrors';
import type { HrPaymentMethod, TeamAdvance, TeamEmployee } from '../team/types';
import { useTheme } from '../theme';

export interface AdvancesModuleProps extends ShellScreenProps {
  onBack: () => void;
  /** Phone clock in epoch milliseconds; `Date.now` on the phone. */
  now?: () => number;
}

const METHOD_LABEL: Record<HrPaymentMethod, StringId> = {
  CASH: 'paidBy.cash',
  BANK: 'paidBy.bank',
  UPI: 'paidBy.upi',
};

/** Still owed first, then the rest; newest first inside each. Pure. */
export function advanceOrder(items: readonly TeamAdvance[]): TeamAdvance[] {
  const owed = (a: TeamAdvance) => a.status === 'ACTIVE' && a.outstanding > 0;
  const byDate = (a: TeamAdvance, b: TeamAdvance) =>
    a.date < b.date ? 1 : a.date > b.date ? -1 : 0;
  return [...items.filter(owed).sort(byDate), ...items.filter((a) => !owed(a)).sort(byDate)];
}

/** A whole rupee amount from what was typed ("1,500" → 1500), or null. Pure. */
export function rupees(text: string): number | null {
  const clean = text.replace(/[,\s₹]/g, '');
  if (!/^\d+$/.test(clean)) {
    return null;
  }
  const n = Number(clean);
  return n > 0 ? n : null;
}

export function AdvancesModule({ deps, shell, onBack, now = Date.now }: AdvancesModuleProps) {
  const { tokens } = useTheme();
  const today = kolkataDate(new Date(now()));
  const [items, setItems] = useState<TeamAdvance[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [giving, setGiving] = useState(false);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const answer = await deps.account.teamAdvances();
      if (live.current) {
        setItems(advanceOrder(answer));
        setError(null);
      }
    } catch (e) {
      const sentence = teamErrorText(e, shell);
      if (sentence && live.current) {
        setError(sentence);
        setItems((current) => current ?? []);
      }
    }
  }, [deps.account, shell]);

  useEffect(() => {
    void load();
  }, [load]);

  if (giving) {
    return (
      <GiveAdvance
        deps={deps}
        shell={shell}
        today={today}
        onBack={() => setGiving(false)}
        onDone={() => {
          setGiving(false);
          setNotice(t('teamAdvances.recorded'));
          void load();
        }}
      />
    );
  }

  return (
    <Screen
      title={t('teamModule.advances')}
      scroll
      onBack={onBack}
      backTestID="advances-back"
      testID="screen-advances"
      footer={
        <PrimaryButton
          label={t('teamAdvances.give')}
          onPress={() => setGiving(true)}
          testID="advances-give"
        />
      }
    >
      {notice ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={notice} tone="success" testID="advances-notice" />
        </View>
      ) : null}
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="advances-error" />
        </View>
      ) : null}
      {items === null ? <SkeletonList rows={3} testID="advances-loading" /> : null}
      {items && items.length === 0 && !error ? (
        <EmptyState sentence={t('teamAdvances.none')} testID="advances-empty" />
      ) : null}
      {items && items.length > 0 ? (
        <ListCard testID="advances-list">
          {items.map((a, i) => (
            <ListRow
              key={a.id}
              label={a.employeeName ?? a.employeeCode ?? a.employeeId}
              line={[
                displayDate(a.date),
                t('teamAdvances.given', { amount: formatInr(a.amount) }),
                t('teamAdvances.cut', { amount: formatInr(a.monthlyDeduction) }),
              ].join(' · ')}
              trailing={
                a.status === 'CANCELLED' ? (
                  <Chip label={t('teamAdvances.cancelled')} tone="neutral" />
                ) : a.outstanding > 0 ? (
                  <Chip
                    label={t('teamAdvances.left', { amount: formatInr(a.outstanding) })}
                    tone="warning"
                  />
                ) : (
                  <Chip label={t('teamAdvances.repaid')} tone="success" />
                )
              }
              last={i === items.length - 1}
              testID={`advance-${a.id}`}
            />
          ))}
        </ListCard>
      ) : null}
    </Screen>
  );
}

function GiveAdvance({
  deps,
  shell,
  today,
  onBack,
  onDone,
}: ShellScreenProps & { today: string; onBack: () => void; onDone: () => void }) {
  const { tokens } = useTheme();
  const [people, setPeople] = useState<TeamEmployee[] | null>(null);
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const [date, setDate] = useState(today);
  const [picking, setPicking] = useState(false);
  const [amount, setAmount] = useState('');
  const [cut, setCut] = useState('');
  const [method, setMethod] = useState<HrPaymentMethod>('CASH');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    deps.account.teamEmployees('', 0).then(
      (page) => setPeople(page.items),
      (e: unknown) => setError(teamErrorText(e, shell)),
    );
  }, [deps.account, shell]);

  const save = useCallback(async () => {
    if (busy) {
      return;
    }
    const total = rupees(amount);
    const monthly = rupees(cut);
    if (!employeeId) {
      setError(t('teamAdvances.pickPerson'));
      return;
    }
    if (total === null || monthly === null || monthly > total) {
      setError(t('teamAdvances.badAmounts'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deps.account.teamRecordAdvance({
        employeeId,
        date,
        amount: total,
        monthlyDeduction: monthly,
        paidBy: method,
        note: note.trim() || null,
      });
      onDone();
    } catch (e) {
      setBusy(false);
      setError(teamErrorText(e, shell));
    }
  }, [amount, busy, cut, date, deps.account, employeeId, method, note, onDone, shell]);

  return (
    <Screen
      title={t('teamAdvances.give')}
      scroll
      onBack={onBack}
      backTestID="give-advance-back"
      testID="screen-give-advance"
      footer={
        <PrimaryButton
          label={t('teamAdvances.save')}
          onPress={() => void save()}
          loading={busy}
          testID="give-advance-save"
        />
      }
    >
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="give-advance-error" />
        </View>
      ) : null}
      {people === null ? <SkeletonList rows={3} testID="give-advance-people-loading" /> : null}
      {people ? (
        <ListCard testID="give-advance-people">
          {people.map((p, i) => (
            <ListRow
              key={p.id}
              label={p.name}
              line={p.code}
              trailing={
                employeeId === p.id ? (
                  <Chip label={t('team.selected')} tone="success" icon="check" />
                ) : undefined
              }
              onPress={() => setEmployeeId(p.id)}
              last={i === people.length - 1}
              testID={`give-advance-person-${p.id}`}
            />
          ))}
        </ListCard>
      ) : null}
      <View style={{ marginTop: tokens.space.lg }}>
        <ListCard>
          <ListRow
            icon="calendar"
            label={displayDate(date)}
            line={t('teamAdvances.date')}
            onPress={() => setPicking(true)}
            last
            testID="give-advance-date"
          />
        </ListCard>
      </View>
      <View style={{ marginTop: tokens.space.lg }}>
        <FormField
          label={t('teamAdvances.amount')}
          value={amount}
          onChangeText={setAmount}
          keyboardType="number-pad"
          testID="give-advance-amount"
        />
        <FormField
          label={t('teamAdvances.monthlyCut')}
          helper={t('teamAdvances.monthlyCutHelper')}
          value={cut}
          onChangeText={setCut}
          keyboardType="number-pad"
          testID="give-advance-cut"
        />
      </View>
      <FilterChips
        options={(['CASH', 'BANK', 'UPI'] as const).map((m) => ({
          key: m,
          label: t(METHOD_LABEL[m]),
        }))}
        selected={method}
        onSelect={setMethod}
        testID="give-advance-method"
      />
      <FormField
        label={t('teamAdvances.note')}
        value={note}
        onChangeText={setNote}
        maxLength={500}
        testID="give-advance-note"
      />
      <CalendarSheet
        visible={picking}
        title={t('teamAdvances.date')}
        from={date}
        to={date}
        min={`${Number(today.slice(0, 4)) - 1}-01-01`}
        max={today}
        today={today}
        onDone={(from) => {
          setPicking(false);
          setDate(from);
        }}
        onCancel={() => setPicking(false)}
        testID="give-advance-sheet"
      />
    </Screen>
  );
}
