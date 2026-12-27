/**
 * A small red count (team-app-fixes R2.1, R3.1): the unread notifications on Home's bell and the
 * unread notices on the Notices tile. A `danger` pill with the number in `textInverse`; nothing at
 * all for 0, "9+" above 9 ({@link badgeText}). The badge is decoration: the control it sits on
 * says the count to TalkBack, so the badge itself is hidden from accessibility.
 */
import { View } from 'react-native';

import { t } from '../i18n';
import { useTheme } from '../theme';
import { AppText } from './AppText';

export interface BadgeProps {
  count: number;
  testID?: string;
}

/** The badge's smallest height and width; it grows for "9+" and larger text. */
export const BADGE_SIZE = 20;
/** The largest number shown as is. */
export const BADGE_MAX = 9;

/** "3", "9", "9+"; null when there is nothing to show. Pure. */
export function badgeText(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) {
    return null;
  }
  return count > BADGE_MAX ? t('badge.overMax') : String(Math.floor(count));
}

export function Badge({ count, testID }: BadgeProps) {
  const { tokens } = useTheme();
  const text = badgeText(count);
  if (text === null) {
    return null;
  }
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        minWidth: BADGE_SIZE,
        minHeight: BADGE_SIZE,
        borderRadius: BADGE_SIZE / 2,
        paddingHorizontal: tokens.space.xs,
        backgroundColor: tokens.color.danger,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      testID={testID}
    >
      <AppText variant="secondary" color="textInverse" align="center">
        {text}
      </AppText>
    </View>
  );
}
