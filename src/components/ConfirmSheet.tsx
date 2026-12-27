/**
 * The confirmation every destructive action goes through (R12.5): a `BottomSheet` (`bgElevated`,
 * 20 dp top radius) with the question, an optional explanation, a `danger` filled pill confirm
 * button (`textInverse` label) and a secondary cancel button. Tapping the dimmed backdrop or
 * pressing hardware back cancels.
 */
import { View } from 'react-native';

import { useTheme } from '../theme';
import { AppText } from './AppText';
import { BottomSheet } from './BottomSheet';
import { BaseButton } from './Button';

export interface ConfirmSheetProps {
  visible: boolean;
  question: string;
  explanation?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
}

export function ConfirmSheet({
  visible,
  question,
  explanation,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  testID,
}: ConfirmSheetProps) {
  const { tokens } = useTheme();
  return (
    <BottomSheet visible={visible} closeLabel={cancelLabel} onClose={onCancel} testID={testID}>
      <AppText variant="heading" accessibilityRole="header">
        {question}
      </AppText>
      {explanation ? (
        <AppText color="textSecondary" style={{ marginTop: tokens.space.sm }}>
          {explanation}
        </AppText>
      ) : null}
      <View style={{ marginTop: tokens.space.lg }}>
        <BaseButton
          variant="dangerFilled"
          label={confirmLabel}
          onPress={onConfirm}
          testID={testID ? `${testID}-confirm` : undefined}
        />
      </View>
      <View style={{ marginTop: tokens.space.sm }}>
        <BaseButton
          variant="secondary"
          label={cancelLabel}
          onPress={onCancel}
          testID={testID ? `${testID}-cancel` : undefined}
        />
      </View>
    </BottomSheet>
  );
}
