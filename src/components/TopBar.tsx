/**
 * The bar at the top of every screen below Home (team-app-ux U1): a back arrow at the left and the
 * screen's title next to it, flat on `bgCanvas` with a 1 dp `borderDefault` line underneath. It
 * carries the status-bar inset itself and stays put while the body scrolls (`Screen` draws it
 * outside the scroll view). The back arrow is a 48 × 48 dp button that TalkBack reads as "Back";
 * the title is the screen's header and wraps rather than being cut (R12.11). An optional `action`
 * is one more 48 × 48 dp icon button at the right (My pay's show / hide amounts eye), read by its
 * label. The phone's own back gesture is handled by the navigator (`backAction`), not here.
 */
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../i18n';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import type { IconName } from './Icon';
import { IconButton } from './IconButton';
import { SCREEN_PADDING } from './layout';

/** The icon button at the right of the bar. */
export interface TopBarAction {
  icon: IconName;
  /** TalkBack text: what a tap does ("Hide amounts"). */
  label: string;
  onPress: () => void;
  testID?: string;
}

export interface TopBarProps {
  title?: string;
  onBack: () => void;
  action?: TopBarAction;
  /** The back button's test id; the screens keep the ids their "Back" text buttons had. */
  backTestID?: string;
  testID?: string;
}

/** The back arrow's glyph size inside its 48 dp button. */
export const TOP_BAR_ICON_SIZE = 22;

export function TopBar({ title, onBack, action, backTestID, testID }: TopBarProps) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        backgroundColor: tokens.color.bgCanvas,
        borderBottomWidth: 1,
        borderBottomColor: tokens.color.borderDefault,
        paddingTop: insets.top + tokens.space.xs,
        paddingBottom: tokens.space.xs,
        paddingLeft: insets.left + SCREEN_PADDING - tokens.space.sm,
        paddingRight: insets.right + SCREEN_PADDING - (action ? tokens.space.sm : 0),
        flexDirection: 'row',
        alignItems: 'center',
      }}
      testID={testID}
    >
      <IconButton
        icon="back"
        label={t('common.back')}
        onPress={onBack}
        size={TOP_BAR_ICON_SIZE}
        testID={backTestID}
      />
      {title ? (
        <AppText
          variant="heading"
          accessibilityRole="header"
          style={{ flex: 1, marginLeft: tokens.space.xs }}
          testID={testID ? `${testID}-title` : undefined}
        >
          {title}
        </AppText>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {action ? (
        <IconButton
          icon={action.icon}
          label={action.label}
          onPress={action.onPress}
          size={TOP_BAR_ICON_SIZE}
          testID={action.testID}
        />
      ) : null}
    </View>
  );
}
