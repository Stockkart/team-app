/**
 * The bottom sheet `ConfirmSheet` is drawn in: `bgElevated` with a 20 dp top radius
 * (`radius.card`), over a dimmed backdrop; tapping the backdrop or pressing hardware back closes
 * it (`onClose`; the backdrop's TalkBack text is `closeLabel`). The content is the caller's.
 *
 * Built on React Native's `Modal` (no extra dependency). The sheet slides up over
 * `useMotionDuration()` ms: 200 ms by default, 0 when the phone's "reduce motion" is on (R12.7).
 * `Modal`'s own animation is off so this is the only motion.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';

import { duration, easing, useMotionDuration, useTheme } from '../theme';

export interface BottomSheetProps {
  visible: boolean;
  /** TalkBack text of the backdrop, which closes the sheet. */
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
  testID?: string;
}

/** How far below the screen's edge the sheet starts its slide, in dp. */
const SHEET_TRAVEL = 320;

export function BottomSheet({ visible, closeLabel, onClose, children, testID }: BottomSheetProps) {
  const { tokens } = useTheme();
  const motion = useMotionDuration(duration.standard);
  const slide = useRef(new Animated.Value(SHEET_TRAVEL)).current;

  useEffect(() => {
    if (!visible) {
      slide.setValue(SHEET_TRAVEL);
      return;
    }
    const animation = Animated.timing(slide, {
      toValue: 0,
      duration: motion,
      easing,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [visible, motion, slide]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
      testID={testID}
    >
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
          onPress={onClose}
          style={[styles.backdrop, { backgroundColor: tokens.color.textPrimary }]}
          testID={testID ? `${testID}-backdrop` : undefined}
        />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: tokens.color.bgElevated,
              borderTopLeftRadius: tokens.radius.card,
              borderTopRightRadius: tokens.radius.card,
              padding: tokens.space.lg,
              transform: [{ translateY: slide }],
            },
          ]}
          testID={testID ? `${testID}-panel` : undefined}
        >
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}

/** Backdrop dim: dark enough to read as a layer, light enough that the screen behind stays visible. */
const BACKDROP_OPACITY = 0.4;

/** The sheet never covers the whole screen: the dimmed screen behind stays in view. */
const SHEET_MAX_HEIGHT = '85%';

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, opacity: BACKDROP_OPACITY },
  sheet: { width: '100%', maxHeight: SHEET_MAX_HEIGHT },
});
