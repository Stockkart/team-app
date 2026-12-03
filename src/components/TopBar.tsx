/**
 * The bar at the top of every screen below Home (team-app-ux U1): a back arrow at the left and the
 * screen's title next to it, flat on `bgCanvas` with a 1 dp `borderDefault` line underneath. It
 * carries the status-bar inset itself and stays put while the body scrolls (`Screen` draws it
 * outside the scroll view). The back arrow is a 48 × 48 dp button that TalkBack reads as "Back";
 * the title is the screen's header and wraps rather than being cut (R12.11). The phone's own back
 * gesture is handled by the navigator (`backAction`), not here.
 */
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { t } from '../i18n';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { MIN_TOUCH, SCREEN_PADDING } from './layout';

export interface TopBarProps {
  title?: string;
  onBack: () => void;
  /** The back button's test id; the screens keep the ids their "Back" text buttons had. */
  backTestID?: string;
  testID?: string;
}

/** The back arrow's glyph size inside its 48 dp button. */
export const TOP_BAR_ICON_SIZE = 22;
/** Pressed: the arrow's circle tints, like a pressed row. */
const PRESSED_OPACITY = 0.6;

export function TopBar({ title, onBack, backTestID, testID }: TopBarProps) {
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
        paddingRight: insets.right + SCREEN_PADDING,
        flexDirection: 'row',
        alignItems: 'center',
      }}
      testID={testID}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        onPress={onBack}
        style={({ pressed }) => ({
          width: MIN_TOUCH,
          height: MIN_TOUCH,
          borderRadius: MIN_TOUCH / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pressed ? tokens.color.bgMuted : 'transparent',
          opacity: pressed ? PRESSED_OPACITY : 1,
        })}
        testID={backTestID}
      >
        <Icon name="back" size={TOP_BAR_ICON_SIZE} color="textPrimary" />
      </Pressable>
      {title ? (
        <AppText
          variant="heading"
          accessibilityRole="header"
          style={{ flex: 1, marginLeft: tokens.space.xs }}
          testID={testID ? `${testID}-title` : undefined}
        >
          {title}
        </AppText>
      ) : null}
    </View>
  );
}
