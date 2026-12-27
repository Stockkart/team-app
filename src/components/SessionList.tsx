/**
 * A day's check-in sessions (team-app-fixes R13.7), shared by the Today card and History's day
 * cards: one row per session, "IN 09:02 → OUT 13:01" with IN in `success`, OUT in `danger` and the
 * times in `textPrimary`; a session without a check-out reads "still in" (`open = 'current'`, the
 * person is checked in now) or "—" (`open = 'missing'`) in `textSecondary`. Then "Worked 7 h 59 m"
 * when the day has a complete session, and "Check-out missing" in `warning` when flagged. Each row
 * is one TalkBack element.
 */
import { View } from 'react-native';

import type { AttendanceSession } from '@stockkart/attendance-protocol';

import { t } from '../i18n';
import { formatDuration } from '../punch/punchScreen';
import { useTheme } from '../theme';
import { AppText } from './AppText';

export interface SessionListProps {
  sessions: readonly AttendanceSession[];
  /** Σ worked minutes of the day; `null` hides the footer. */
  workedMinutes: number | null;
  /** How a session without a check-out reads: "still in" now, or "—" on a finished day. */
  open: 'current' | 'missing';
  /** Shows "Check-out missing" under the total. */
  missingCheckOut?: boolean;
  /** Prefix of the rows' and footers' test ids (`-row-N`, `-worked`, `-missing-out`). */
  testID?: string;
}

export function SessionList({
  sessions,
  workedMinutes,
  open,
  missingCheckOut = false,
  testID,
}: SessionListProps) {
  const { tokens } = useTheme();
  return (
    <>
      {sessions.map((session, index) => (
        <SessionRow
          key={`${index}-${session.in}`}
          session={session}
          open={open}
          testID={testID ? `${testID}-row-${index}` : undefined}
        />
      ))}
      {workedMinutes !== null ? (
        <AppText
          color="textSecondary"
          style={{ marginTop: tokens.space.sm }}
          testID={testID ? `${testID}-worked` : undefined}
        >
          {t('punch.worked', { duration: formatDuration(workedMinutes) })}
        </AppText>
      ) : null}
      {missingCheckOut ? (
        <AppText
          variant="secondary"
          color="warning"
          style={{ marginTop: tokens.space.xs }}
          testID={testID ? `${testID}-missing-out` : undefined}
        >
          {t('punch.checkOutMissing')}
        </AppText>
      ) : null}
    </>
  );
}

interface SessionRowProps {
  session: AttendanceSession;
  open: SessionListProps['open'];
  testID?: string;
}

function SessionRow({ session, open, testID }: SessionRowProps) {
  const { tokens } = useTheme();
  const closed = session.out != null && session.out.length > 0;
  const outTime = closed
    ? (session.out as string)
    : open === 'current'
    ? t('punch.rowStillIn')
    : t('punch.rowMissingOut');
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={t('punch.rowLabel', { inTime: session.in, outTime })}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        marginTop: tokens.space.sm,
      }}
      testID={testID}
    >
      <AppText variant="secondary" color="success" style={{ marginRight: tokens.space.xs }}>
        {t('punch.rowIn')}
      </AppText>
      <AppText color="textPrimary" style={{ marginRight: tokens.space.sm }}>
        {session.in}
      </AppText>
      <AppText color="textSecondary" style={{ marginRight: tokens.space.sm }}>
        {t('punch.rowArrow')}
      </AppText>
      <AppText variant="secondary" color="danger" style={{ marginRight: tokens.space.xs }}>
        {t('punch.rowOut')}
      </AppText>
      <AppText
        color={closed ? 'textPrimary' : 'textSecondary'}
        testID={testID ? `${testID}-out` : undefined}
      >
        {outTime}
      </AppText>
    </View>
  );
}
