/**
 * Home's Attendance card: the tile's icon, label and status line (tap: the Attendance screen), the
 * day's check-in and check-out times, and one pill button, **Check in** in `success` or **Check
 * out** in `danger`, like the round button of the check-in screen. The button only says which punch
 * the worker wants; the Attendance screen asks for the fingerprint and sends it.
 *
 * TalkBack: the top row is one button ("Attendance. Checked in 09:12"), each time one element.
 */
import { Pressable, View } from 'react-native';

import type { PunchDirection } from '@stockkart/attendance-protocol';

import { t } from '../i18n';
import { useTheme } from '../theme';
import { talkbackLabel } from './a11y';
import { AppText } from './AppText';
import { BaseButton } from './Button';
import { Icon } from './Icon';
import { ROW_CHEVRON_SIZE, TILE_ICON_CIRCLE, TILE_ICON_SIZE } from './layout';
import { elevatedCard } from './surfaces';

export interface AttendanceCardProps {
  statusLine: string;
  /** `HH:mm`; nothing yet shows "--:--". */
  checkIn?: string | null;
  checkOut?: string | null;
  /** What the button does next. */
  direction: PunchDirection;
  onOpen: () => void;
  onPunch: (direction: PunchDirection) => void;
  testID?: string;
}

const PRESSED_OPACITY = 0.85;

export function AttendanceCard({
  statusLine,
  checkIn,
  checkOut,
  direction,
  onOpen,
  onPunch,
  testID,
}: AttendanceCardProps) {
  const { tokens, scheme } = useTheme();
  return (
    <View style={{ ...elevatedCard(tokens, scheme), padding: tokens.space.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={talkbackLabel(t('module.attendance'), statusLine)}
        onPress={onOpen}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          opacity: pressed ? PRESSED_OPACITY : 1,
        })}
        testID={testID}
      >
        <View
          style={{
            width: TILE_ICON_CIRCLE,
            height: TILE_ICON_CIRCLE,
            borderRadius: TILE_ICON_CIRCLE / 2,
            backgroundColor: tokens.color.brandSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="fingerprint" size={TILE_ICON_SIZE} color="brand" />
        </View>
        <View style={{ flex: 1, marginHorizontal: tokens.space.md }}>
          <AppText color="textPrimary">{t('module.attendance')}</AppText>
          <AppText
            variant="secondary"
            color="textSecondary"
            accessibilityLiveRegion="polite"
            testID={testID ? `${testID}-status` : undefined}
          >
            {statusLine}
          </AppText>
        </View>
        <Icon name="chevron" size={ROW_CHEVRON_SIZE} color="textSecondary" />
      </Pressable>

      <View
        style={{
          flexDirection: 'row',
          backgroundColor: tokens.color.bgSurface,
          borderRadius: tokens.radius.field,
          paddingVertical: tokens.space.sm + tokens.space.xs,
          marginVertical: tokens.space.md,
        }}
      >
        <TimeCell label={t('punch.checkIn')} time={checkIn} />
        <View style={{ width: 1, backgroundColor: tokens.color.borderDefault }} />
        <TimeCell label={t('punch.checkOut')} time={checkOut} />
      </View>

      <BaseButton
        variant={direction === 'IN' ? 'successFilled' : 'dangerFilled'}
        label={direction === 'IN' ? t('punch.checkIn') : t('punch.checkOut')}
        onPress={() => onPunch(direction)}
      />
    </View>
  );
}

interface TimeCellProps {
  label: string;
  time?: string | null;
}

function TimeCell({ label, time }: TimeCellProps) {
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={talkbackLabel(label, time || t('home.noTimeLabel'))}
      style={{ flex: 1, alignItems: 'center' }}
    >
      <AppText variant="secondary" color="textSecondary" align="center">
        {label}
      </AppText>
      <AppText
        variant="heading"
        color="textPrimary"
        align="center"
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {time || t('home.noTime')}
      </AppText>
    </View>
  );
}
