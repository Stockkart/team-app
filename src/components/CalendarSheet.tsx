/**
 * Pick a date range on a month calendar (team-app-ux U3): a bottom sheet like `ConfirmSheet`
 * (`bgElevated`, `radius.card` top corners, dimmed backdrop; backdrop or hardware back cancels),
 * with the title, a hint ("Tap the first day" / "Now tap the last day…"), the month with previous /
 * next arrows, the weekday initials (Monday first) and the days. The first tap sets a one-day
 * range, the second its last day (`calendarGrid.tapDay`); the picked days are drawn as a `brand`
 * circle at each end joined by a `brandSoft` band. Days before `min` or after `max` are greyed
 * and cannot be tapped; today has a `brand` ring. **Done** hands the range back; nothing changes
 * until then.
 *
 * Every day is a 48 dp tall button that TalkBack reads as "Sat, 12 Dec 2026, selected" (R12.3).
 * The sheet slides up over `useMotionDuration()` ms, 0 with "reduce motion" on (R12.7).
 */
import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, Pressable, StyleSheet, View } from 'react-native';

import { t, type StringId } from '../i18n';
import { displayDate } from '../punch/kolkata';
import { duration, easing, useMotionDuration, useTheme } from '../theme';
import { AppText } from './AppText';
import { BaseButton } from './Button';
import {
  addMonths,
  daysInRange,
  monthGrid,
  monthNumber,
  monthOf,
  placeOf,
  tapDay,
  yearOf,
  type RangePick,
} from './calendarGrid';
import { Icon } from './Icon';
import { MIN_TOUCH } from './layout';

export interface CalendarSheetProps {
  visible: boolean;
  title: string;
  /** The range shown when the sheet opens, `yyyy-MM-dd`, `from <= to`. */
  from: string;
  to: string;
  /** The earliest and latest day that can be picked. */
  min: string;
  max: string;
  /** Today, ringed. */
  today: string;
  onDone: (from: string, to: string) => void;
  onCancel: () => void;
  testID?: string;
}

const MONTH_IDS: readonly StringId[] = [
  'calendar.month1',
  'calendar.month2',
  'calendar.month3',
  'calendar.month4',
  'calendar.month5',
  'calendar.month6',
  'calendar.month7',
  'calendar.month8',
  'calendar.month9',
  'calendar.month10',
  'calendar.month11',
  'calendar.month12',
];

export const WEEKDAY_IDS: readonly StringId[] = [
  'calendar.weekMon',
  'calendar.weekTue',
  'calendar.weekWed',
  'calendar.weekThu',
  'calendar.weekFri',
  'calendar.weekSat',
  'calendar.weekSun',
];

/** "December 2026". */
export function monthTitle(month: string): string {
  return t('calendar.monthYear', {
    month: t(MONTH_IDS[monthNumber(month) - 1]),
    year: String(yearOf(month)),
  });
}

/** "12 Dec – 14 Dec 2026 · 3 days" style summary under the calendar. */
export function rangeSummary(from: string, to: string): string {
  const days = daysInRange(from, to);
  const range = from === to ? displayDate(from) : `${displayDate(from)} – ${displayDate(to)}`;
  return t('calendar.summary', {
    range,
    days: days === 1 ? t('calendar.oneDay') : t('calendar.days', { count: String(days) }),
  });
}

/** How far below the screen's edge the sheet starts its slide, in dp. */
const SHEET_TRAVEL = 520;
/** The filled circle at each end of the range, inside the 48 dp cell. */
const DAY_CIRCLE = 40;
/** Greyed days and disabled arrows. */
const DISABLED_OPACITY = 0.35;
const BACKDROP_OPACITY = 0.4;

export function CalendarSheet({
  visible,
  title,
  from,
  to,
  min,
  max,
  today,
  onDone,
  onCancel,
  testID,
}: CalendarSheetProps) {
  const { tokens } = useTheme();
  const motion = useMotionDuration(duration.standard);
  const slide = useRef(new Animated.Value(SHEET_TRAVEL)).current;
  const [pick, setPick] = useState<RangePick>({ from, to, next: 'from' });
  const [month, setMonth] = useState(monthOf(from));

  // Every opening starts from the range the screen holds.
  useEffect(() => {
    if (visible) {
      setPick({ from, to, next: 'from' });
      setMonth(monthOf(from));
    }
  }, [visible, from, to]);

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

  const canPrevious = month > monthOf(min);
  const canNext = month < monthOf(max);
  const id = (part: string) => (testID ? `${testID}-${part}` : undefined);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onCancel}
      testID={testID}
    >
      <View style={styles.root}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('common.cancel')}
          onPress={onCancel}
          style={[styles.backdrop, { backgroundColor: tokens.color.textPrimary }]}
          testID={id('backdrop')}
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
              paddingHorizontal: tokens.space.md,
              transform: [{ translateY: slide }],
            },
          ]}
          testID={id('panel')}
        >
          <View style={{ paddingHorizontal: tokens.space.sm }}>
            <AppText variant="heading" accessibilityRole="header">
              {title}
            </AppText>
            <AppText
              variant="secondary"
              color="textSecondary"
              accessibilityLiveRegion="polite"
              style={{ marginTop: tokens.space.xs }}
              testID={id('hint')}
            >
              {pick.next === 'to' ? t('calendar.tapLast') : t('calendar.tapFirst')}
            </AppText>
          </View>

          <View style={[styles.row, { marginTop: tokens.space.md }]}>
            <ArrowButton
              label={t('calendar.previousMonth')}
              flip
              disabled={!canPrevious}
              onPress={() => setMonth((m) => addMonths(m, -1))}
              testID={id('previous')}
            />
            <AppText
              variant="body"
              style={{ flex: 1, textAlign: 'center' }}
              accessibilityLiveRegion="polite"
              testID={id('month')}
            >
              {monthTitle(month)}
            </AppText>
            <ArrowButton
              label={t('calendar.nextMonth')}
              disabled={!canNext}
              onPress={() => setMonth((m) => addMonths(m, 1))}
              testID={id('next')}
            />
          </View>

          <View style={[styles.row, { marginTop: tokens.space.sm }]}>
            {WEEKDAY_IDS.map((w, i) => (
              <AppText
                key={i}
                variant="secondary"
                color="textSecondary"
                style={styles.weekday}
                importantForAccessibility="no"
              >
                {t(w)}
              </AppText>
            ))}
          </View>

          {monthGrid(month).map((week, w) => (
            <View key={w} style={styles.row}>
              {week.map((day, d) =>
                day ? (
                  <DayCell
                    key={day}
                    day={day}
                    from={pick.from}
                    to={pick.to}
                    today={day === today}
                    disabled={day < min || day > max}
                    onPress={() => setPick((p) => tapDay(p, day))}
                    testID={id(`day-${day}`)}
                  />
                ) : (
                  <View key={`empty-${w}-${d}`} style={styles.cell} />
                ),
              )}
            </View>
          ))}

          <AppText
            variant="body"
            align="center"
            accessibilityLiveRegion="polite"
            style={{ marginTop: tokens.space.md }}
            testID={id('summary')}
          >
            {rangeSummary(pick.from, pick.to)}
          </AppText>
          <View style={{ marginTop: tokens.space.md, paddingHorizontal: tokens.space.sm }}>
            <BaseButton
              variant="primary"
              label={t('calendar.done')}
              onPress={() => onDone(pick.from, pick.to)}
              testID={id('done')}
            />
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

export interface ArrowButtonProps {
  label: string;
  /** Point left. */
  flip?: boolean;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}

/** The month arrows, shared with `TimesheetCalendar`. */
export function ArrowButton({ label, flip = false, disabled, onPress, testID }: ArrowButtonProps) {
  const { tokens } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: MIN_TOUCH,
        height: MIN_TOUCH,
        borderRadius: MIN_TOUCH / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? tokens.color.bgMuted : 'transparent',
        opacity: disabled ? DISABLED_OPACITY : 1,
      })}
      testID={testID}
    >
      <Icon name={flip ? 'back' : 'chevron'} size={18} color="textPrimary" />
    </Pressable>
  );
}

interface DayCellProps {
  day: string;
  from: string;
  to: string;
  today: boolean;
  disabled: boolean;
  onPress: () => void;
  testID?: string;
}

function DayCell({ day, from, to, today, disabled, onPress, testID }: DayCellProps) {
  const { tokens } = useTheme();
  const place = placeOf(day, from, to);
  const end = place === 'single' || place === 'start' || place === 'end';
  const band = tokens.color.brandSoft;
  const state =
    end || place === 'inside' ? t('calendar.stateSelected') : today ? t('calendar.stateToday') : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('calendar.dayLabel', { date: displayDate(day), state })}
      accessibilityState={{ disabled, selected: place !== 'outside' }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.cell, { opacity: disabled ? DISABLED_OPACITY : 1 }]}
      testID={testID}
    >
      {/* the band joining the ends: full width inside, half width at an end */}
      {place === 'inside' ? <View style={[styles.band, { backgroundColor: band }]} /> : null}
      {place === 'start' ? (
        <View style={[styles.band, styles.bandRight, { backgroundColor: band }]} />
      ) : null}
      {place === 'end' ? (
        <View style={[styles.band, styles.bandLeft, { backgroundColor: band }]} />
      ) : null}
      <View
        style={{
          width: DAY_CIRCLE,
          height: DAY_CIRCLE,
          borderRadius: DAY_CIRCLE / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: end ? tokens.color.brand : 'transparent',
          borderWidth: today && !end ? 2 : 0,
          borderColor: tokens.color.brand,
        }}
      >
        <AppText variant="body" color={end ? 'textInverse' : 'textPrimary'}>
          {String(Number(day.slice(8, 10)))}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, opacity: BACKDROP_OPACITY },
  sheet: { width: '100%' },
  row: { flexDirection: 'row', alignItems: 'center' },
  weekday: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center' },
  band: {
    position: 'absolute',
    top: (MIN_TOUCH - DAY_CIRCLE) / 2,
    height: DAY_CIRCLE,
    left: 0,
    right: 0,
  },
  bandLeft: { right: '50%' },
  bandRight: { left: '50%' },
});
