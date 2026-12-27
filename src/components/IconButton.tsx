/**
 * A round 48 × 48 dp button that is only an icon (team-app-ux U1; team-app-fixes R2, R5): the top
 * bar's back arrow and action, and Home's bell. TalkBack reads `label`. Pressed, the circle tints
 * `bgMuted` and dims. `children` are drawn over the icon (the bell's `Badge`).
 */
import type { ReactNode } from 'react';
import { Pressable } from 'react-native';

import { useTheme, type ColorToken } from '../theme';
import { Icon, type IconName } from './Icon';
import { MIN_TOUCH } from './layout';

export interface IconButtonProps {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** The glyph's size inside the 48 dp circle. */
  size: number;
  color?: ColorToken;
  testID?: string;
  children?: ReactNode;
}

/** Pressed: the circle tints, like a pressed row. */
const PRESSED_OPACITY = 0.6;

export function IconButton({
  icon,
  label,
  onPress,
  size,
  color = 'textPrimary',
  testID,
  children,
}: IconButtonProps) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: MIN_TOUCH,
        height: MIN_TOUCH,
        borderRadius: MIN_TOUCH / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? tokens.color.bgMuted : 'transparent',
        opacity: pressed ? PRESSED_OPACITY : 1,
      })}
      testID={testID}
    >
      <Icon name={icon} size={size} color={color} />
      {children}
    </Pressable>
  );
}
