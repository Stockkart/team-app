/**
 * The Notices module (team-app-requests-notices R3.3): the notices the owner or a manager sent to
 * this worker, newest first, with an important one not read yet kept at the top. Unread ones are
 * marked **New** and counted in the header ("2 unread"); opening one shows the whole text and
 * marks it read (on the web's read count too, and its Home banner goes), and both the header and
 * Home's Notices badge (`deps.unreadNotices`, team-app-fixes R3) drop at once. Everything comes
 * from the account client (`/hr/worker/notices/**`); nothing is kept on the phone, so offline the
 * list says it cannot reach Stockkart. Placeholder rows pulse while it loads (team-app-ux U2).
 *
 * Two views in one route: the list, and one notice (the top bar's back arrow returns to the
 * list). Errors: a 401 goes to the shell first (`shell.handleError`, R9.3).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { WorkerNoticeResponse } from '@stockkart/attendance-protocol';

import { accountErrorText } from '../account/session';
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
} from '../components';
import { kolkataDate, kolkataTime, parseInstant } from '../history/kolkataDates';
import { t } from '../i18n';
import { displayDate } from '../punch/kolkata';
import { unreadNoticeCount } from '../state/UnreadNotices';
import { useTheme } from '../theme';

export interface NoticesModuleProps extends ShellScreenProps {
  onBack: () => void;
}

/**
 * The list order: important notices not read yet first, then the rest; each group keeps the
 * server's newest-first order. Pure.
 */
export function noticeOrder(items: readonly WorkerNoticeResponse[]): WorkerNoticeResponse[] {
  const pinned = (n: WorkerNoticeResponse) => n.important && !n.read;
  return [...items.filter(pinned), ...items.filter((n) => !pinned(n))];
}

/** "Thu, 3 Dec 2026 · 11:00" in Indian time; the raw value when it is not an instant. */
export function sentAtText(createdAt: string): string {
  const ms = parseInstant(createdAt);
  return ms == null ? createdAt : `${displayDate(kolkataDate(ms))} · ${kolkataTime(ms)}`;
}

/** "From Ravi Sharma · Thu, 3 Dec 2026 · 11:00", or just the time when the sender is unknown. */
export function noticeLine(n: Pick<WorkerNoticeResponse, 'sentByName' | 'createdAt'>): string {
  const when = sentAtText(n.createdAt);
  return n.sentByName ? t('notices.from', { name: n.sentByName, when }) : when;
}

export function NoticesModule({ deps, shell, onBack }: NoticesModuleProps) {
  const { tokens } = useTheme();
  const [items, setItems] = useState<WorkerNoticeResponse[] | null>(null);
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
      const answer = await deps.account.notices();
      deps.unreadNotices.setFrom(answer);
      if (live.current) {
        setItems(answer);
        setError(null);
      }
    } catch (e) {
      if (!shell.handleError(e) && live.current) {
        setError(accountErrorText(e, t('notices.notReachable')));
      }
    }
  }, [deps.account, deps.unreadNotices, shell]);

  useEffect(() => {
    void load();
  }, [load]);

  const open = useCallback(
    (n: WorkerNoticeResponse) => {
      setOpenId(n.id);
      if (n.read) {
        return;
      }
      // Shown as read at once; the server call is best effort (the next load corrects it).
      const next = (items ?? []).map((x) => (x.id === n.id ? { ...x, read: true } : x));
      setItems(next);
      deps.unreadNotices.setFrom(next);
      deps.account.readNotice(n.id).catch((e: unknown) => {
        shell.handleError(e);
      });
    },
    [deps.account, deps.unreadNotices, items, shell],
  );

  const opened = openId ? items?.find((n) => n.id === openId) : undefined;
  if (opened) {
    return (
      <Screen
        title={t('notices.one')}
        scroll
        onBack={() => setOpenId(null)}
        backTestID="notice-back"
        testID="screen-notice"
      >
        {opened.important ? (
          <View style={{ flexDirection: 'row', marginBottom: tokens.space.sm }}>
            <Chip label={t('notices.important')} tone="warning" icon="warning" />
          </View>
        ) : null}
        <AppText variant="heading" accessibilityRole="header" testID="notice-title">
          {opened.title}
        </AppText>
        <AppText
          variant="secondary"
          color="textSecondary"
          style={{ marginTop: tokens.space.xs, marginBottom: tokens.space.md }}
          testID="notice-line"
        >
          {noticeLine(opened)}
        </AppText>
        <AppText variant="body" testID="notice-body">
          {opened.body}
        </AppText>
      </Screen>
    );
  }

  const ordered = items ? noticeOrder(items) : [];
  const unread = items ? unreadNoticeCount(items) : 0;
  return (
    <Screen
      title={t('notices.title')}
      scroll
      onBack={onBack}
      backTestID="notices-back"
      testID="screen-notices"
    >
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="warning" testID="notices-error" />
        </View>
      ) : null}
      {unread > 0 ? (
        <AppText
          variant="secondary"
          color="textSecondary"
          style={{ marginBottom: tokens.space.sm }}
          testID="notices-unread"
        >
          {t('notices.unreadCount', { count: unread })}
        </AppText>
      ) : null}
      {items === null && !error ? <SkeletonList rows={3} testID="notices-loading" /> : null}
      {items && items.length === 0 ? (
        <EmptyState sentence={t('notices.none')} testID="notices-empty" />
      ) : null}
      {ordered.length > 0 ? (
        <ListCard testID="notices-list">
          {ordered.map((n, i) => (
            <ListRow
              key={n.id}
              label={n.title}
              line={noticeLine(n)}
              trailing={<NoticeChips notice={n} />}
              accessibilityLabel={[
                n.title,
                n.important ? t('notices.important') : null,
                n.read ? null : t('notices.new'),
                noticeLine(n),
              ]
                .filter(Boolean)
                .join(', ')}
              onPress={() => open(n)}
              last={i === ordered.length - 1}
              testID={`notice-${n.id}`}
            />
          ))}
        </ListCard>
      ) : null}
    </Screen>
  );
}

/** "New" while unread, "Important" when marked so; nothing for a read, ordinary notice. */
function NoticeChips({ notice }: { notice: WorkerNoticeResponse }) {
  const { tokens } = useTheme();
  if (notice.read && !notice.important) {
    return null;
  }
  return (
    <View style={{ alignItems: 'flex-end', gap: tokens.space.xs }}>
      {notice.read ? null : <Chip label={t('notices.new')} tone="accent" />}
      {notice.important ? <Chip label={t('notices.important')} tone="warning" /> : null}
    </View>
  );
}
