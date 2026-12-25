/**
 * The Today card of the check-in screen (design "Check-in screen", R7.12, R12.15; team-app-fixes
 * R13.7): an elevated card (`radius.card`, light shadow / dark edge) headed "Today" with every
 * check-in session of the day as a `SessionList` — "IN 09:02 → OUT 13:01", "IN 13:48 → OUT still
 * in" — and the footer "Worked 3 h 59 m" (the server's worked minutes, the break rule applied).
 * With no session the card shows the one sentence "No check-in yet today".
 */
import { View } from 'react-native';

import type { AttendanceSession } from '@stockkart/attendance-protocol';

import { t } from '../i18n';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { SessionList } from './SessionList';
import { elevatedCard } from './surfaces';

export interface TodayCardProps {
  sessions: readonly AttendanceSession[];
  /** Today's worked minutes; `null` = no complete session (no footer). */
  workedMinutes: number | null;
  testID?: string;
}

export function TodayCard({ sessions, workedMinutes, testID }: TodayCardProps) {
  const { tokens, scheme } = useTheme();

  return (
    <View style={{ ...elevatedCard(tokens, scheme), padding: tokens.space.md }} testID={testID}>
      <AppText variant="heading" color="textPrimary" accessibilityRole="header">
        {t('punch.todayTitle')}
      </AppText>
      {sessions.length === 0 ? (
        <AppText
          color="textSecondary"
          style={{ marginTop: tokens.space.sm }}
          testID={testID ? `${testID}-empty` : undefined}
        >
          {t('punch.noCheckInYetToday')}
        </AppText>
      ) : (
        <SessionList
          sessions={sessions}
          workedMinutes={workedMinutes}
          open="current"
          testID={testID}
        />
      )}
    </View>
  );
}
