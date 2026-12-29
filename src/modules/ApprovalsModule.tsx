/**
 * Approvals (team-app-manager R2): one inbox of everything this owner or manager may decide, from
 * the web's own lists, oldest first, with a pill per kind and its count. A row opens its detail
 * with Approve and Reject (an optional note); a join request also picks the employee to link or
 * "New employee", as the web's inbox does. After a decision the row leaves the list, and the state
 * is read again so Home's count and the bell follow. A refusal (someone decided first, a closed
 * month, over the balance...) shows the server's sentence and the list is read again.
 *
 * Two views in one route; the top bar's back arrow returns to the list. Errors: 401 → shell,
 * 403 → the state is read again (the permission went), `teamErrorText`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { JoinRequestDetail } from '@stockkart/attendance-protocol';

import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
  Chip,
  DangerButton,
  EmptyState,
  FormField,
  ListCard,
  ListRow,
  PrimaryButton,
  Screen,
  SkeletonList,
  StatusCard,
} from '../components';
import { kolkataDate, parseInstant } from '../history/kolkataDates';
import { t, type StringId } from '../i18n';
import { displayDate } from '../punch/kolkata';
import type { StoredWorkerState } from '../state/authStore';
import {
  approvalCounts,
  approvalItems,
  approvalKindsFor,
  filtered,
  filtersFor,
  type ApprovalFilter,
  type ApprovalItem,
  type ApprovalLists,
} from '../team/approvals';
import { FilterChips } from '../team/FilterChips';
import { teamErrorText } from '../team/teamErrors';
import { sessionsText } from '../team/today';
import { useTheme } from '../theme';

export interface ApprovalsModuleProps extends ShellScreenProps {
  state: StoredWorkerState;
  onBack: () => void;
}

const FILTER_LABEL: Record<ApprovalFilter, StringId> = {
  ALL: 'approvalsFilter.all',
  LEAVE: 'approvalsFilter.leave',
  ATTENDANCE: 'approvalsFilter.attendance',
  PROFILE: 'approvalsFilter.profile',
  JOIN: 'approvalsFilter.join',
};

/** Up to the web's limit for a decision note. */
const NOTE_MAX = 200;

/** "3 Dec 2026"-style date of an ISO instant; empty when it is not one. */
function askedOn(iso: string): string {
  const ms = parseInstant(iso);
  return ms == null ? '' : displayDate(kolkataDate(ms));
}

function rangeText(from: string, to: string): string {
  return from === to ? displayDate(from) : `${displayDate(from)} – ${displayDate(to)}`;
}

/** What a row asks for, in one line ("Casual · 4–5 Jan · 2 days"). */
export function approvalLine(item: ApprovalItem): string {
  switch (item.kind) {
    case 'leave':
    case 'leaveCancel': {
      const l = item.leave;
      const days = l.halfDay
        ? t('teamApprovals.halfDay')
        : l.days === 1
        ? t('calendar.oneDay')
        : t('calendar.days', { count: l.days });
      return [l.leaveTypeName, rangeText(l.fromDate, l.toDate), days].filter(Boolean).join(' · ');
    }
    case 'attendance': {
      const r = item.request;
      const times =
        r.sessions && r.sessions.length > 0
          ? sessionsText(r.sessions)
          : [r.checkIn, r.checkOut].filter(Boolean).join('–');
      return [displayDate(r.date), times].filter(Boolean).join(' · ');
    }
    case 'profile': {
      const c = item.change;
      const parts: string[] = [];
      if (c.requested.name != null && c.requested.name !== c.before.name) {
        parts.push(`${c.before.name ?? '—'} → ${c.requested.name}`);
      }
      if (c.requested.phone != null && c.requested.phone !== c.before.phone) {
        parts.push(`${c.before.phone ?? '—'} → ${c.requested.phone}`);
      }
      return parts.join(' · ');
    }
    case 'join':
      return item.join.phone;
  }
}

const KIND_LABEL: Record<ApprovalItem['kind'], StringId> = {
  leave: 'approvalsKind.leave',
  leaveCancel: 'approvalsKind.leaveCancel',
  attendance: 'approvalsKind.attendance',
  profile: 'approvalsKind.profile',
  join: 'approvalsKind.join',
};

export function ApprovalsModule({ deps, shell, state, onBack }: ApprovalsModuleProps) {
  const { tokens } = useTheme();
  const permissions = state.team?.permissions ?? [];
  const kinds = approvalKindsFor(permissions);
  const [items, setItems] = useState<ApprovalItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The server's sentence for a refused decision; kept while the lists are read again. */
  const [refusal, setRefusal] = useState<string | null>(null);
  const [filter, setFilter] = useState<ApprovalFilter>('ALL');
  const [openId, setOpenId] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );
  const kindsKey = kinds.join(',');

  const load = useCallback(async () => {
    const want = new Set(kindsKey.split(',').filter(Boolean));
    const lists: ApprovalLists = {
      leave: null,
      leaveCancel: null,
      attendance: null,
      profile: null,
      join: null,
    };
    const calls: Promise<unknown>[] = [];
    let failure: unknown = null;
    const keep = <T,>(p: Promise<T>, put: (value: T) => void) =>
      calls.push(
        p.then(put, (e: unknown) => {
          failure ??= e;
        }),
      );
    if (want.has('leave')) {
      keep(deps.account.teamLeaveRequests('PENDING'), (v) => (lists.leave = v.items));
      keep(
        deps.account.teamLeaveRequests('CANCEL_REQUESTED'),
        (v) => (lists.leaveCancel = v.items),
      );
    }
    if (want.has('attendance')) {
      keep(deps.account.teamAttendanceRequests(), (v) => (lists.attendance = v.items));
    }
    if (want.has('profile')) {
      keep(deps.account.teamProfileChanges(), (v) => (lists.profile = v));
      keep(deps.account.teamJoinRequests(), (v) => (lists.join = v.items));
    }
    await Promise.all(calls);
    if (!live.current) {
      return;
    }
    setItems(approvalItems(lists));
    setError(failure == null ? null : teamErrorText(failure, shell));
  }, [deps.account, kindsKey, shell]);

  useEffect(() => {
    void load();
  }, [load]);

  const decided = useCallback(
    (id: string) => {
      setItems((current) => (current ? current.filter((i) => i.id !== id) : current));
      setOpenId(null);
      setRefusal(null);
      // Home's count and the bell come with the state (R2.4).
      void shell.refresh();
    },
    [shell],
  );

  const refused = useCallback(
    (sentence: string) => {
      setOpenId(null);
      setRefusal(sentence);
      void load();
    },
    [load],
  );

  const opened = openId ? items?.find((i) => i.id === openId) : undefined;
  if (opened) {
    return (
      <ApprovalDetail
        deps={deps}
        shell={shell}
        item={opened}
        onBack={() => setOpenId(null)}
        onDecided={() => decided(opened.id)}
        onRefused={refused}
      />
    );
  }

  const counts = items ? approvalCounts(items) : null;
  const shown = items ? filtered(items, filter) : [];
  return (
    <Screen
      title={t('teamModule.approvals')}
      scroll
      onBack={onBack}
      backTestID="approvals-back"
      testID="screen-approvals"
    >
      {refusal || error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard
            title={(refusal ?? error) as string}
            tone="warning"
            testID="approvals-error"
          />
        </View>
      ) : null}
      {counts ? (
        <FilterChips
          options={filtersFor(kinds).map((f) => ({
            key: f,
            label: t(FILTER_LABEL[f]),
            count: counts[f],
          }))}
          selected={filter}
          onSelect={setFilter}
          testID="approvals-filter"
        />
      ) : null}
      {items === null ? <SkeletonList rows={4} testID="approvals-loading" /> : null}
      {items && shown.length === 0 ? (
        <EmptyState sentence={t('teamApprovals.none')} testID="approvals-empty" />
      ) : null}
      {shown.length > 0 ? (
        <ListCard testID="approvals-list">
          {shown.map((item, i) => (
            <ListRow
              key={`${item.kind}-${item.id}`}
              label={`${item.name} · ${t(KIND_LABEL[item.kind])}`}
              line={[
                approvalLine(item),
                askedOn(item.askedAt) && t('teamApprovals.asked', { date: askedOn(item.askedAt) }),
              ]
                .filter(Boolean)
                .join(' · ')}
              onPress={() => setOpenId(item.id)}
              last={i === shown.length - 1}
              testID={`approval-${item.id}`}
            />
          ))}
        </ListCard>
      ) : null}
    </Screen>
  );
}

// ---- one request ------------------------------------------------------------------------------

interface ApprovalDetailProps extends ShellScreenProps {
  item: ApprovalItem;
  onBack: () => void;
  onDecided: () => void;
  onRefused: (sentence: string) => void;
}

function ApprovalDetail({ deps, shell, item, onBack, onDecided, onRefused }: ApprovalDetailProps) {
  const { tokens } = useTheme();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const [join, setJoin] = useState<JoinRequestDetail | null>(null);
  const [linkTo, setLinkTo] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  // A join request: its possible match decides the choice (R2.3).
  useEffect(() => {
    if (item.kind !== 'join') {
      return;
    }
    deps.account.teamJoinRequest(item.id).then(
      (detail) => {
        if (!live.current) {
          return;
        }
        setJoin(detail);
        const match = detail.possibleMatch;
        setLinkTo(match && !match.linked && match.status === 'ACTIVE' ? match.employeeId : null);
      },
      (e: unknown) => {
        const sentence = teamErrorText(e, shell);
        if (sentence && live.current) {
          onRefused(sentence);
        }
      },
    );
  }, [deps.account, item, onRefused, shell]);

  const decide = useCallback(
    async (approve: boolean) => {
      if (busy) {
        return;
      }
      setBusy(approve ? 'approve' : 'reject');
      const text = note.trim() || null;
      try {
        switch (item.kind) {
          case 'leave':
            await deps.account.teamDecideLeave(item.id, approve ? 'approve' : 'reject', text);
            break;
          case 'leaveCancel':
            await deps.account.teamDecideLeave(
              item.id,
              approve ? 'cancel/approve' : 'cancel/keep',
              text,
            );
            break;
          case 'attendance':
            await deps.account.teamDecideAttendanceRequest(
              item.id,
              approve ? 'approve' : 'reject',
              { note: text },
            );
            break;
          case 'profile':
            await deps.account.teamDecideProfileChange(
              item.id,
              approve ? 'approve' : 'reject',
              text,
            );
            break;
          case 'join':
            if (approve) {
              await deps.account.teamApproveJoin(
                item.id,
                linkTo ? { mode: 'LINK', employeeId: linkTo } : { mode: 'CREATE' },
              );
            } else {
              await deps.account.teamRejectJoin(item.id, text);
            }
            break;
        }
        if (live.current) {
          onDecided();
        }
      } catch (e) {
        const sentence = teamErrorText(e, shell);
        if (live.current) {
          setBusy(null);
          if (sentence) {
            onRefused(sentence);
          }
        }
      }
    },
    [busy, deps.account, item, linkTo, note, onDecided, onRefused, shell],
  );

  const cancel = item.kind === 'leaveCancel';
  const match = join?.possibleMatch;
  return (
    <Screen
      title={t(KIND_LABEL[item.kind])}
      scroll
      onBack={onBack}
      backTestID="approval-back"
      testID="screen-approval"
    >
      <AppText variant="heading" accessibilityRole="header" testID="approval-name">
        {item.name}
      </AppText>
      <AppText
        variant="secondary"
        color="textSecondary"
        style={{ marginTop: tokens.space.xs, marginBottom: tokens.space.md }}
        testID="approval-line"
      >
        {approvalLine(item)}
      </AppText>
      <ApprovalFacts item={item} />

      {item.kind === 'join' ? (
        join === null ? (
          <SkeletonList rows={2} testID="approval-join-loading" />
        ) : (
          <View style={{ marginTop: tokens.space.md }}>
            <AppText
              variant="secondary"
              color="textSecondary"
              style={{ marginBottom: tokens.space.xs }}
            >
              {t('teamApprovals.joinAs')}
            </AppText>
            <ListCard testID="approval-join-choice">
              {match && !match.linked && match.status === 'ACTIVE' ? (
                <ListRow
                  label={t('teamApprovals.linkTo', { name: match.name, code: match.code })}
                  trailing={
                    linkTo === match.employeeId ? (
                      <Chip label={t('team.selected')} tone="success" icon="check" />
                    ) : undefined
                  }
                  onPress={() => setLinkTo(match.employeeId)}
                  testID="approval-join-link"
                />
              ) : null}
              <ListRow
                label={t('teamApprovals.newEmployee')}
                trailing={
                  linkTo === null ? (
                    <Chip label={t('team.selected')} tone="success" icon="check" />
                  ) : undefined
                }
                onPress={() => setLinkTo(null)}
                last
                testID="approval-join-create"
              />
            </ListCard>
          </View>
        )
      ) : null}

      <View style={{ marginTop: tokens.space.lg }}>
        <FormField
          label={item.kind === 'join' ? t('teamApprovals.rejectReason') : t('teamApprovals.note')}
          value={note}
          onChangeText={setNote}
          maxLength={NOTE_MAX}
          helper={t('teamApprovals.noteHelper')}
          testID="approval-note"
        />
      </View>
      <View style={{ marginTop: tokens.space.lg, gap: tokens.space.sm }}>
        <PrimaryButton
          label={cancel ? t('teamApprovals.approveCancel') : t('teamApprovals.approve')}
          onPress={() => void decide(true)}
          loading={busy === 'approve'}
          disabled={busy !== null || (item.kind === 'join' && join === null)}
          testID="approval-approve"
        />
        <DangerButton
          label={cancel ? t('teamApprovals.keepLeave') : t('teamApprovals.reject')}
          question={
            cancel
              ? t('teamApprovals.keepQuestion', { name: item.name })
              : t('teamApprovals.rejectQuestion', { name: item.name })
          }
          cancelLabel={t('common.cancel')}
          onConfirm={() => void decide(false)}
          loading={busy === 'reject'}
          disabled={busy !== null}
          testID="approval-reject"
        />
      </View>
    </Screen>
  );
}

/** The request's own words: reason, note, sessions asked, the old and new values. */
function ApprovalFacts({ item }: { item: ApprovalItem }) {
  const rows: { label: string; value: string }[] = [];
  switch (item.kind) {
    case 'leave':
    case 'leaveCancel':
      if (item.leave.reason) {
        rows.push({ label: t('teamApprovals.reason'), value: item.leave.reason });
      }
      break;
    case 'attendance':
      if (item.request.note) {
        rows.push({ label: t('teamApprovals.note'), value: item.request.note });
      }
      break;
    case 'profile':
      if (item.change.requested.name != null) {
        rows.push({ label: t('teamApprovals.newName'), value: item.change.requested.name });
      }
      if (item.change.requested.phone != null) {
        rows.push({ label: t('teamApprovals.newPhone'), value: item.change.requested.phone });
      }
      break;
    case 'join':
      rows.push({ label: t('teamApprovals.email'), value: item.join.email });
      break;
  }
  if (rows.length === 0) {
    return null;
  }
  return (
    <ListCard testID="approval-facts">
      {rows.map((r, i) => (
        <ListRow key={r.label} label={r.value} line={r.label} last={i === rows.length - 1} />
      ))}
    </ListCard>
  );
}
