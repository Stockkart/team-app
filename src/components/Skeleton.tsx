/**
 * Loading placeholders (team-app-ux U2): grey shapes in the layout of the content that is on its
 * way, so a screen never sits blank while the server answers. Each `Skeleton` pulses its shapes
 * together (opacity 1 → 0.45 → 1, {@link SKELETON_PULSE_MS} each way, looping); with the phone's
 * "reduce motion" on they stand still (R12.7). The loop is a waiting indicator, not a transition,
 * so R12.7's 300 ms cap on transitions does not apply to it (team-app-ux design).
 *
 * The shapes are `bgMuted` on a card, or `bgSurface` on the canvas: decoration, exempt from the
 * contrast gate like a card edge (R12.4). The whole placeholder is one TalkBack element, "Loading".
 *
 * - `SkeletonBlock`: one bar or circle of a given size.
 * - `SkeletonList`: a `ListCard` look-alike with `rows` rows (a title bar and a shorter line).
 * - `SkeletonDayCards`: History's day cards (a date, then punch rows with their icon circle).
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, View, type DimensionValue } from 'react-native';

import { t } from '../i18n';
import { easing, useReducedMotion, useTheme } from '../theme';
import { ROW_HEIGHT, ROW_ICON_CIRCLE } from './layout';
import { elevatedCard } from './surfaces';

/** One half of the pulse, in ms. */
export const SKELETON_PULSE_MS = 700;
/** The faintest point of the pulse. */
export const SKELETON_MIN_OPACITY = 0.45;
/** Height of a placeholder text bar: a little under a line of body text. */
const BAR_HEIGHT = 14;

interface SkeletonProps {
  children?: ReactNode;
  testID?: string;
}

/** Pulses its children together; the TalkBack element "Loading". */
export function Skeleton({ children, testID }: SkeletonProps) {
  const reduced = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduced) {
      opacity.setValue(1);
      return;
    }
    const half = (toValue: number) =>
      Animated.timing(opacity, {
        toValue,
        duration: SKELETON_PULSE_MS,
        easing,
        useNativeDriver: true,
      });
    const loop = Animated.loop(Animated.sequence([half(SKELETON_MIN_OPACITY), half(1)]));
    loop.start();
    return () => loop.stop();
  }, [reduced, opacity]);

  return (
    <Animated.View
      accessible
      accessibilityLabel={t('common.loading')}
      accessibilityState={{ busy: true }}
      style={{ opacity }}
      testID={testID}
    >
      {children}
    </Animated.View>
  );
}

export interface SkeletonBlockProps {
  width: DimensionValue;
  height: number;
  /** Half the height (a pill) when omitted; `height / 2` with a square block draws a circle. */
  radius?: number;
  /** `bgMuted` (on a card, the default) or `bgSurface` (on the canvas). */
  onCanvas?: boolean;
}

export function SkeletonBlock({ width, height, radius, onCanvas = false }: SkeletonBlockProps) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius ?? height / 2,
        backgroundColor: onCanvas ? tokens.color.bgSurface : tokens.color.bgMuted,
      }}
    />
  );
}

/** Widths of the title bars, row by row, so the rows do not look stamped out. */
const TITLE_WIDTHS: readonly DimensionValue[] = ['58%', '44%', '66%', '50%'];
const LINE_WIDTHS: readonly DimensionValue[] = ['34%', '40%', '28%', '36%'];

function PlaceholderRow({ index, last }: { index: number; last: boolean }) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        minHeight: ROW_HEIGHT + tokens.space.md,
        paddingHorizontal: tokens.space.md,
        paddingVertical: tokens.space.md,
        justifyContent: 'center',
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: tokens.color.borderDefault,
      }}
    >
      <SkeletonBlock width={TITLE_WIDTHS[index % TITLE_WIDTHS.length]} height={BAR_HEIGHT} />
      <View style={{ height: tokens.space.sm }} />
      <SkeletonBlock width={LINE_WIDTHS[index % LINE_WIDTHS.length]} height={BAR_HEIGHT - 2} />
    </View>
  );
}

export interface SkeletonListProps {
  rows: number;
  testID?: string;
}

/** A list card that is still loading. */
export function SkeletonList({ rows, testID }: SkeletonListProps) {
  const { tokens, scheme } = useTheme();
  return (
    <Skeleton testID={testID}>
      <View style={elevatedCard(tokens, scheme)}>
        {Array.from({ length: rows }, (_, i) => (
          <PlaceholderRow key={i} index={i} last={i === rows - 1} />
        ))}
      </View>
    </Skeleton>
  );
}

export interface SkeletonDayCardsProps {
  /** How many day cards; each has two punch rows. */
  days: number;
  testID?: string;
}

/** History's day cards while the punches load. */
export function SkeletonDayCards({ days, testID }: SkeletonDayCardsProps) {
  const { tokens, scheme } = useTheme();
  return (
    <Skeleton testID={testID}>
      {Array.from({ length: days }, (_, d) => (
        <View
          key={d}
          style={{
            ...elevatedCard(tokens, scheme),
            padding: tokens.space.md,
            marginBottom: tokens.space.md,
          }}
        >
          <SkeletonBlock width={TITLE_WIDTHS[d % TITLE_WIDTHS.length]} height={BAR_HEIGHT - 2} />
          {[0, 1].map((r) => (
            <View
              key={r}
              style={{ flexDirection: 'row', alignItems: 'center', marginTop: tokens.space.md }}
            >
              <SkeletonBlock width={ROW_ICON_CIRCLE} height={ROW_ICON_CIRCLE} />
              <View style={{ width: tokens.space.md }} />
              <SkeletonBlock
                width={LINE_WIDTHS[(d + r) % LINE_WIDTHS.length]}
                height={BAR_HEIGHT}
              />
            </View>
          ))}
        </View>
      ))}
    </Skeleton>
  );
}
