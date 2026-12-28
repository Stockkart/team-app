/**
 * Employees (team-app-manager R5): the shop's active employees, searched by name, code or phone,
 * 20 at a time, each with whether a phone is paired. An employee's page has the phone (call or
 * WhatsApp), designation, join date and the paired phone. With ADD_EDIT_EMPLOYEES: "Pair a phone"
 * shows a fresh 8-character code large and as a QR code for 15 minutes with a countdown and "New
 * code"; "Unpair phone" and "Ask to fill details" after a confirm. No salary or bank detail is
 * read or shown (R7.2).
 *
 * Views in one route: the list, one employee, the pairing code. Errors go through `teamErrorText`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { PairingCodeResponse, PairingStateResponse } from '@stockkart/attendance-protocol';

import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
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
} from '../components';
import { kolkataDate, parseInstant } from '../history/kolkataDates';
import { t } from '../i18n';
import { displayDate } from '../punch/kolkata';
import type { StoredWorkerState } from '../state/authStore';
import { QrCode } from '../team/QrCode';
import { teamErrorText } from '../team/teamErrors';
import type { TeamEmployee } from '../team/types';
import { useTheme } from '../theme';
import { teamCan } from './teamRegistry';

export interface EmployeesModuleProps extends ShellScreenProps {
  state: StoredWorkerState;
  onBack: () => void;
  /** Phone clock in epoch milliseconds; `Date.now` on the phone. */
  now?: () => number;
}

/** The search waits this long after the last key before asking the server. */
export const EMPLOYEE_SEARCH_DELAY_MS = 300;

/** "14:32" left until `expiresAt`; "0:00" once past. Pure. */
export function countdown(expiresAt: string, nowMs: number): string {
  const end = parseInstant(expiresAt);
  const left = end == null ? 0 : Math.max(0, Math.floor((end - nowMs) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}

/** The ten digits for tel: / wa.me links, or null when the number is not usable. Pure. */
export function dialDigits(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return ten.length === 10 ? ten : null;
}

/** "ABCD EFGH": the code in two groups of four, easier to type. Pure. */
export function spacedCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)} ${code.slice(4)}` : code;
}

export function EmployeesModule({
  deps,
  shell,
  state,
  onBack,
  now = Date.now,
}: EmployeesModuleProps) {
  const { tokens } = useTheme();
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<TeamEmployee[] | null>(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const fetchPage = useCallback(
    async (q: string, p: number) => {
      try {
        const answer = await deps.account.teamEmployees(q, p);
        if (!live.current) {
          return;
        }
        setItems((current) =>
          p === 0 || current === null ? answer.items : [...current, ...answer.items],
        );
        setPage(p);
        setPages(answer.page.totalPages);
        setError(null);
      } catch (e) {
        const sentence = teamErrorText(e, shell);
        if (sentence && live.current) {
          setError(sentence);
          setItems((current) => current ?? []);
        }
      } finally {
        if (live.current) {
          setMore(false);
        }
      }
    },
    [deps.account, shell],
  );

  // First page at once, then again after the person stops typing.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      void fetchPage('', 0);
      return undefined;
    }
    const timer = setTimeout(() => void fetchPage(query, 0), EMPLOYEE_SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [fetchPage, query]);

  if (openId) {
    return (
      <EmployeeView
        deps={deps}
        shell={shell}
        employeeId={openId}
        canEdit={teamCan(state.team, 'ADD_EDIT_EMPLOYEES')}
        now={now}
        onBack={() => {
          setOpenId(null);
          void fetchPage(query, 0);
        }}
      />
    );
  }

  return (
    <Screen
      title={t('teamModule.employees')}
      scroll
      onBack={onBack}
      backTestID="employees-back"
      testID="screen-employees"
    >
      <FormField
        label={t('teamEmployees.search')}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        testID="employees-search"
      />
      <View style={{ height: tokens.space.md }} />
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="employees-error" />
        </View>
      ) : null}
      {items === null ? <SkeletonList rows={5} testID="employees-loading" /> : null}
      {items && items.length === 0 && !error ? (
        <EmptyState
          sentence={query.trim() ? t('teamEmployees.noMatch') : t('teamEmployees.none')}
          testID="employees-empty"
        />
      ) : null}
      {items && items.length > 0 ? (
        <ListCard testID="employees-list">
          {items.map((e, i) => (
            <ListRow
              key={e.id}
              label={e.name}
              line={[e.code, e.designation].filter(Boolean).join(' · ')}
              trailing={
                <Chip
                  label={e.appPaired ? t('teamEmployees.paired') : t('teamEmployees.notPaired')}
                  tone={e.appPaired ? 'success' : 'neutral'}
                />
              }
              onPress={() => setOpenId(e.id)}
              last={i === items.length - 1}
              testID={`employee-${e.id}`}
            />
          ))}
        </ListCard>
      ) : null}
      {items && page + 1 < pages ? (
        <View style={{ marginTop: tokens.space.md }}>
          <SecondaryButton
            label={t('teamEmployees.more')}
            loading={more}
            onPress={() => {
              setMore(true);
              void fetchPage(query, page + 1);
            }}
            testID="employees-more"
          />
        </View>
      ) : null}
    </Screen>
  );
}

// ---- one employee -----------------------------------------------------------------------------

function EmployeeView({
  deps,
  shell,
  employeeId,
  canEdit,
  now,
  onBack,
}: ShellScreenProps & {
  employeeId: string;
  canEdit: boolean;
  now: () => number;
  onBack: () => void;
}) {
  const { tokens } = useTheme();
  const [employee, setEmployee] = useState<TeamEmployee | null>(null);
  const [pairing, setPairing] = useState<PairingStateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState<PairingCodeResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  const load = useCallback(async () => {
    try {
      const [e, p] = await Promise.all([
        deps.account.teamEmployee(employeeId),
        deps.account.teamPairing(employeeId).catch(() => null),
      ]);
      if (live.current) {
        setEmployee(e);
        setPairing(p);
        setError(null);
      }
    } catch (e) {
      const sentence = teamErrorText(e, shell);
      if (sentence && live.current) {
        setError(sentence);
      }
    }
  }, [deps.account, employeeId, shell]);

  useEffect(() => {
    void load();
  }, [load]);

  const newCode = useCallback(async () => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      const answer = await deps.account.teamPairingCode(employeeId);
      if (live.current) {
        setCode(answer);
        setError(null);
      }
    } catch (e) {
      const sentence = teamErrorText(e, shell);
      if (sentence && live.current) {
        setError(sentence);
      }
    } finally {
      if (live.current) {
        setBusy(false);
      }
    }
  }, [busy, deps.account, employeeId, shell]);

  const act = useCallback(
    async (what: 'unpair' | 'request') => {
      try {
        if (what === 'unpair') {
          setPairing(await deps.account.teamUnpair(employeeId));
          if (live.current) {
            setNotice(t('teamEmployee.unpaired'));
          }
        } else {
          const e = await deps.account.teamRequestProfile(employeeId);
          if (live.current) {
            setEmployee(e);
            setNotice(t('teamEmployee.requested'));
          }
        }
      } catch (e) {
        const sentence = teamErrorText(e, shell);
        if (sentence && live.current) {
          setError(sentence);
        }
      }
    },
    [deps.account, employeeId, shell],
  );

  if (code && employee) {
    return (
      <PairCode
        name={employee.name}
        code={code}
        now={now}
        busy={busy}
        onNewCode={() => void newCode()}
        onBack={() => {
          setCode(null);
          void load();
        }}
      />
    );
  }

  const phone = dialDigits(employee?.phone);
  const paired = pairing?.state === 'PAIRED';
  return (
    <Screen
      title={employee?.name ?? t('teamModule.employees')}
      scroll
      onBack={onBack}
      backTestID="employee-back"
      testID="screen-employee"
    >
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="employee-error" />
        </View>
      ) : null}
      {notice ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={notice} tone="success" testID="employee-notice" />
        </View>
      ) : null}
      {employee === null && !error ? <SkeletonList rows={4} testID="employee-loading" /> : null}
      {employee ? (
        <>
          <ListCard testID="employee-facts">
            <ListRow label={employee.code} line={t('teamEmployee.code')} />
            {employee.designation ? (
              <ListRow label={employee.designation} line={t('teamEmployee.designation')} />
            ) : null}
            {employee.joinDate ? (
              <ListRow label={displayDate(employee.joinDate)} line={t('teamEmployee.joined')} />
            ) : null}
            <ListRow
              label={employee.phone || t('teamEmployee.noPhone')}
              line={t('teamEmployee.phone')}
              last
            />
          </ListCard>
          {phone ? (
            <View
              style={{ marginTop: tokens.space.md, flexDirection: 'row', gap: tokens.space.sm }}
            >
              <View style={{ flex: 1 }}>
                <SecondaryButton
                  label={t('teamEmployee.call')}
                  onPress={() => void deps.openUrl(`tel:+91${phone}`)}
                  testID="employee-call"
                />
              </View>
              <View style={{ flex: 1 }}>
                <SecondaryButton
                  label={t('teamEmployee.whatsapp')}
                  onPress={() => void deps.openUrl(`https://wa.me/91${phone}`)}
                  testID="employee-whatsapp"
                />
              </View>
            </View>
          ) : null}

          <AppText
            variant="secondary"
            color="textSecondary"
            style={{ marginTop: tokens.space.lg, marginBottom: tokens.space.xs }}
          >
            {t('teamEmployee.attendanceApp')}
          </AppText>
          <ListCard testID="employee-pairing">
            <ListRow
              label={
                paired
                  ? pairing?.phoneModel || t('teamEmployees.paired')
                  : t('teamEmployees.notPaired')
              }
              line={
                paired && pairing?.pairedAt
                  ? t('teamEmployee.pairedSince', { date: dateOf(pairing.pairedAt) })
                  : undefined
              }
              last={!canEdit}
            />
            {canEdit && paired ? (
              <ListRow
                label={t('teamEmployee.unpair')}
                tone="danger"
                confirm={{
                  question: t('teamEmployee.unpairQuestion', { name: employee.name }),
                  explanation: t('teamEmployee.unpairExplanation'),
                  confirmLabel: t('teamEmployee.unpair'),
                  cancelLabel: t('common.cancel'),
                }}
                onPress={() => void act('unpair')}
                testID="employee-unpair"
              />
            ) : null}
            {canEdit ? (
              <ListRow
                label={t('teamEmployee.askDetails')}
                line={
                  employee.profileRequestedAt
                    ? t('teamEmployee.askedOn', { date: dateOf(employee.profileRequestedAt) })
                    : undefined
                }
                confirm={{
                  question: t('teamEmployee.askQuestion', { name: employee.name }),
                  confirmLabel: t('teamEmployee.askDetails'),
                  cancelLabel: t('common.cancel'),
                }}
                onPress={() => void act('request')}
                last
                testID="employee-ask-details"
              />
            ) : null}
          </ListCard>
          {canEdit ? (
            <View style={{ marginTop: tokens.space.lg }}>
              <PrimaryButton
                label={paired ? t('teamEmployee.pairNew') : t('teamEmployee.pair')}
                onPress={() => void newCode()}
                loading={busy}
                testID="employee-pair"
              />
            </View>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function dateOf(iso: string): string {
  const ms = parseInstant(iso);
  return ms == null ? iso : displayDate(kolkataDate(ms));
}

// ---- the pairing code -------------------------------------------------------------------------

/** QR width in dp: wide enough for a camera at arm's length on a small phone. */
const QR_SIZE = 240;

function PairCode({
  name,
  code,
  now,
  busy,
  onNewCode,
  onBack,
}: {
  name: string;
  code: PairingCodeResponse;
  now: () => number;
  busy: boolean;
  onNewCode: () => void;
  onBack: () => void;
}) {
  const { tokens } = useTheme();
  const [tick, setTick] = useState(now());
  useEffect(() => {
    const timer = setInterval(() => setTick(now()), 1000);
    return () => clearInterval(timer);
  }, [now]);
  const left = countdown(code.expiresAt, tick);
  const expired = left === '0:00';
  return (
    <Screen
      title={t('teamPair.title')}
      scroll
      onBack={onBack}
      backTestID="pair-code-back"
      testID="screen-pair-code"
      footer={
        <PrimaryButton
          label={t('teamPair.newCode')}
          onPress={onNewCode}
          loading={busy}
          testID="pair-code-new"
        />
      }
    >
      <AppText variant="body" style={{ marginBottom: tokens.space.lg }} testID="pair-code-how">
        {t('teamPair.how', { name })}
      </AppText>
      <View style={{ alignItems: 'center', opacity: expired ? 0.3 : 1 }}>
        <QrCode
          value={code.qrPayload}
          size={QR_SIZE}
          accessibilityLabel={t('teamPair.qr')}
          testID="pair-code-qr"
        />
        <AppText
          variant="title"
          selectable
          style={{ marginTop: tokens.space.lg, letterSpacing: 4 }}
          accessibilityLabel={code.code.split('').join(' ')}
          testID="pair-code-text"
        >
          {spacedCode(code.code)}
        </AppText>
      </View>
      <AppText
        variant="secondary"
        color={expired ? 'warning' : 'textSecondary'}
        style={{ marginTop: tokens.space.md, textAlign: 'center' }}
        accessibilityLiveRegion="polite"
        testID="pair-code-expiry"
      >
        {expired ? t('teamPair.expired') : t('teamPair.expiresIn', { time: left })}
      </AppText>
    </Screen>
  );
}
