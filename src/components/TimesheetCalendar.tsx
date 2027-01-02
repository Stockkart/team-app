/**
 * The Timesheet's month: previous / next arrows, weekday initials (Monday first, as in
 * `CalendarSheet`) and a cell per day with its number and, when the day is marked, the status
 * letter on its tint (`history/timesheet.ts`). A `warning` dot marks a late day or a missing
 * check-out, the chosen day has a `brand` ring. TalkBack reads a day as "Fri, 1 Jan 2027, Half day,
 * Late, selected".
 */
import { Pressable, StyleSheet, View } from 'react-native';

import type { TimesheetDay } from '@stockkart/attendance-protocol';

import { lookOf, type DayStatusLook } from '../history/timesheet';
import { t } from '../i18n';
import { displayDate } from '../punch/kolkata';
import { useTheme } from '../theme';
import { AppText } from './AppText';
import { ArrowButton, monthTitle, WEEKDAY_IDS } from './CalendarSheet';
import { monthGrid } from './calendarGrid';
import { elevatedCard } from './surfaces';

export interface TimesheetCalendarProps {
  /** `yyyy-MM`. */
  month: string;
  days: readonly TimesheetDay[];
  /** The chosen day, `yyyy-MM-dd`. */
  selected: string | null;
  onSelect: (date: string) => void;
  /** Left out at the first and last month that can be shown. */
  onPrevious?: () => void;
  onNext?: () => void;
  testID?: string;
}

const CELL_HEIGHT = 56;
const DOT_SIZE = 8;

export function TimesheetCalendar({
  month,
  days,
  selected,
  onSelect,
  onPrevious,
  onNext,
  testID,
}: TimesheetCalendarProps) {
  const { tokens, scheme } = useTheme();
  const byDate = new Map(days.map((day) => [day.date, day]));
  return (
    <View
      style={{
        ...elevatedCard(tokens, scheme),
        padding: tokens.space.sm,
        marginBottom: tokens.space.md,
      }}
      testID={testID}
    >
      <View style={styles.row}>
        <ArrowButton
          label={t('calendar.previousMonth')}
          flip
          disabled={!onPrevious}
          onPress={() => onPrevious?.()}
        />
        <AppText
          accessibilityRole="header"
          accessibilityLiveRegion="polite"
          style={{ flex: 1, textAlign: 'center' }}
        >
          {monthTitle(month)}
        </AppText>
        <ArrowButton
          label={t('calendar.nextMonth')}
          disabled={!onNext}
          onPress={() => onNext?.()}
        />
      </View>
      <View style={styles.row}>
        {WEEKDAY_IDS.map((id, i) => (
          <AppText
            key={i}
            variant="secondary"
            color="textSecondary"
            style={styles.weekday}
            importantForAccessibility="no"
          >
            {t(id)}
          </AppText>
        ))}
      </View>
      {monthGrid(month).map((week, w) => (
        <View key={w} style={styles.row}>
          {week.map((date, d) =>
            date ? (
              <DayCell
                key={date}
                date={date}
                day={byDate.get(date)}
                selected={date === selected}
                onPress={() => onSelect(date)}
              />
            ) : (
              <View key={`empty-${d}`} style={styles.cell} />
            ),
          )}
        </View>
      ))}
      <AppText variant="secondary" color="textSecondary" style={{ margin: tokens.space.sm }}>
        {t('timesheet.dotLegend')}
      </AppText>
    </View>
  );
}

interface DayCellProps {
  date: string;
  /** Undefined for a day the server did not send. */
  day?: TimesheetDay;
  selected: boolean;
  onPress: () => void;
}

function DayCell({ date, day, selected, onPress }: DayCellProps) {
  const { tokens } = useTheme();
  const look = lookOf(day?.status);
  const label = [
    displayDate(date),
    look ? t(look.label) : t('timesheet.notMarked'),
    day?.late ? t('teamToday.chipLate') : null,
    day?.missingCheckOut ? t('punch.checkOutMissing') : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.cell,
        {
          borderRadius: tokens.radius.field,
          borderWidth: 2,
          borderColor: selected ? tokens.color.brand : 'transparent',
        },
      ]}
    >
      <AppText variant="secondary" color="textPrimary">
        {String(Number(date.slice(8, 10)))}
      </AppText>
      {look ? <StatusLetter look={look} /> : null}
      {day?.late || day?.missingCheckOut ? (
        <View style={[styles.dot, { backgroundColor: tokens.color.warning }]} />
      ) : null}
    </Pressable>
  );
}

interface StatusLetterProps {
  look: DayStatusLook;
}

/** The status letter on its tint, in the calendar and beside each total. */
export function StatusLetter({ look }: StatusLetterProps) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        minWidth: 26,
        paddingHorizontal: tokens.space.xs,
        borderRadius: tokens.radius.md,
        backgroundColor: tokens.color[look.fill],
        alignItems: 'center',
      }}
    >
      <AppText variant="secondary" color={look.text}>
        {t(look.letter)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  weekday: { flex: 1, textAlign: 'center' },
  cell: { flex: 1, minHeight: CELL_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  dot: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
  },
});
