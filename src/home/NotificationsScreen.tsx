/**
 * Notifications (team-app-fixes R2.2, R2.3): every notification the server last listed, newest
 * first, opened from the bell on Home. An unread row has a dot at its end and "Unread" in its
 * TalkBack text. Tapping a row marks it read and opens what it is about (`notificationTarget`,
 * the same rule as Home's banners); a row about nothing this app has a screen for re-reads the
 * state. **Mark all read** (shown while something is unread) marks every unread row read in one
 * call (`POST /hr/worker/notifications/read-all`).
 *
 * The list is `useInbox`: the phone's copy first, then the server's. Placeholder rows pulse until
 * the first answer; the empty line shows only after it. A 401 goes to the shell (R9.3).
 */
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import type { ModuleKey, TeamModuleKey } from '@stockkart/attendance-protocol';

import type { ShellScreenProps } from '../app/screenProps';
import { EmptyState, ListCard, ListRow, PrimaryButton, Screen, SkeletonList } from '../components';
import { t } from '../i18n';
import { useInbox } from '../join/useInbox';
import { sentAtText } from '../modules/NoticesModule';
import type { CachedNotification } from '../state/NotificationsCache';
import { useTheme } from '../theme';
import { attendanceDayOf, notificationTarget, openTarget } from './notificationTarget';

export interface NotificationsScreenProps extends ShellScreenProps {
  onBack: () => void;
  onOpenModule: (key: ModuleKey | TeamModuleKey) => void;
  onOpenMarkRequest: () => void;
  /** \"Your attendance was marked\": the Timesheet on that day. */
  onOpenTimesheetDay: (date: string) => void;
}

/** The unread dot at the end of a row. */
export const UNREAD_DOT_SIZE = 10;

export function NotificationsScreen({
  deps,
  shell,
  onBack,
  onOpenModule,
  onOpenTimesheetDay,
  onOpenMarkRequest,
}: NotificationsScreenProps) {
  const inbox = useInbox(deps, shell);
  const [marking, setMarking] = useState(false);

  const open = useCallback(
    (item: CachedNotification) => {
      void inbox.markRead(item.id).then(() => {
        const day = attendanceDayOf(item);
        if (day !== null) {
          onOpenTimesheetDay(day);
          return;
        }
        const target = notificationTarget(item.type);
        if (target === null) {
          void shell.refresh();
          return;
        }
        openTarget(target, onOpenModule, onOpenMarkRequest);
      });
    },
    [inbox, onOpenModule, onOpenTimesheetDay, onOpenMarkRequest, shell],
  );

  const markAll = useCallback(async () => {
    if (marking) return;
    setMarking(true);
    await inbox.markAllRead();
    setMarking(false);
  }, [inbox, marking]);

  const { items, loaded } = inbox;
  return (
    <Screen
      title={t('notifications.title')}
      scroll
      onBack={onBack}
      backTestID="notifications-back"
      footer={
        inbox.unread > 0 ? (
          <PrimaryButton
            label={t('notifications.markAllRead')}
            onPress={() => void markAll()}
            loading={marking}
            testID="notifications-mark-all"
          />
        ) : undefined
      }
      testID="screen-notifications"
    >
      {!loaded && items.length === 0 ? (
        <SkeletonList rows={4} testID="notifications-loading" />
      ) : null}
      {loaded && items.length === 0 ? (
        <EmptyState sentence={t('notifications.none')} testID="notifications-empty" />
      ) : null}
      {items.length > 0 ? (
        <ListCard testID="notifications-list">
          {items.map((item, i) => (
            <ListRow
              key={item.id}
              label={item.text}
              line={sentAtText(item.createdAt)}
              trailing={
                item.read ? undefined : <UnreadDot testID={`notification-${item.id}-dot`} />
              }
              accessibilityLabel={[
                item.text,
                item.read ? null : t('notifications.unread'),
                sentAtText(item.createdAt),
              ]
                .filter(Boolean)
                .join(', ')}
              onPress={() => open(item)}
              last={i === items.length - 1}
              testID={`notification-${item.id}`}
            />
          ))}
        </ListCard>
      ) : null}
    </Screen>
  );
}

interface UnreadDotProps {
  testID?: string;
}

function UnreadDot({ testID }: UnreadDotProps) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        width: UNREAD_DOT_SIZE,
        height: UNREAD_DOT_SIZE,
        borderRadius: UNREAD_DOT_SIZE / 2,
        backgroundColor: tokens.color.brand,
      }}
      testID={testID}
    />
  );
}
