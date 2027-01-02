/**
 * The Timesheet (server module key `HISTORY`): the worker's own month as the shop's register has it,
 * so a day the manager marked by hand shows like a day with check-ins. Six totals, the month
 * calendar (`TimesheetCalendar`), then the chosen day and the two before it with their sessions,
 * worked time and flags. Everything comes from `GET /hr/worker/attendance?period=` with the Bearer
 * token; no total or minute is worked out on the phone. A day nobody marked stays blank.
 *
 * The month of the newest answers is kept in `HistoryCache`: with no network it is shown with a
 * notice and "Last updated 09:40" (R6.7). A 401 goes to the shell (R9.3); any other refusal is shown
 * word for word above what was saved.
 *
 * `date` (an "attendance marked" notification) opens that day's month with the day chosen.
 */
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';

import {
  flagSentence,
  type TimesheetDay,
  type WorkerTimesheetResponse,
} from '@stockkart/attendance-protocol';

import { accountErrorText } from '../account/session';
import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
  Chip,
  elevatedCard,
  EmptyState,
  Screen,
  SessionList,
  SkeletonDayCards,
  StatusCard,
  TextButton,
  TimesheetCalendar,
} from '../components';
import { addMonths, monthOf } from '../components/calendarGrid';
import { StatusLetter } from '../components/TimesheetCalendar';
import { addDays, kolkataDate, kolkataTime } from '../history/kolkataDates';
import { DAY_STATUS, lookOf, TOTALS_ORDER } from '../history/timesheet';
import { t } from '../i18n';
import { displayDate } from '../punch/kolkata';
import { useTheme } from '../theme';

export interface HistoryModuleProps extends ShellScreenProps {
  onBack: () => void;
  /** The first day in the shop, `yyyy-MM-dd`: months before it cannot be opened. */
  joinDate?: string | null;
  /** Open on this day, `yyyy-MM-dd`; today when left out. */
  date?: string;
  /** Phone clock in epoch milliseconds; `Date.now` on the phone. */
  now?: () => number;
  /** "Couldn't check in? Ask your manager": the attendance request screen (phase 2). */
  onAskMark?: () => void;
}

/** What is on the screen for the month being shown. */
interface Shown {
  sheet: WorkerTimesheetResponse | null;
  /** Why this is not a fresh answer. */
  notice: string | null;
  lastUpdated: string | null;
}

/** The chosen day's card and the ones before it. */
const DAY_CARDS = 3;

export function HistoryModule({
  deps,
  shell,
  onBack,
  joinDate,
  date,
  now = Date.now,
  onAskMark,
}: HistoryModuleProps) {
  const { tokens } = useTheme();
  const today = kolkataDate(now());
  const [selected, setSelected] = useState(date ?? today);
  const [month, setMonth] = useState(monthOf(date ?? today));
  const [shown, setShown] = useState<Shown | null>(null);
  /** The newest read: an answer for a month the worker has left is dropped. */
  const newest = useRef(0);
  const { account, historyCache } = deps;

  const load = useCallback(async () => {
    const read = ++newest.current;
    const show = (next: Shown) => {
      if (read === newest.current) {
        setShown(next);
      }
    };
    try {
      const sheet = await account.timesheet(month);
      show({ sheet, notice: null, lastUpdated: null });
      // The saved copy is a convenience for reading without network.
      await historyCache.saveTimesheet(sheet).catch(() => undefined);
    } catch (error) {
      if (shell.handleError(error)) {
        return;
      }
      const saved = await historyCache.timesheet(month).catch(() => null);
      show({
        sheet: saved?.sheet ?? null,
        notice: accountErrorText(
          error,
          saved ? t('timesheet.showingSaved') : t('common.notReachable'),
        ),
        lastUpdated: saved ? t('history.lastUpdated', { time: kolkataTime(saved.savedAt) }) : null,
      });
    }
  }, [account, historyCache, month, shell]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        newest.current += 1;
      };
    }, [load]),
  );

  const openMonth = (next: string) => {
    setShown(null);
    setMonth(next);
    setSelected(next === monthOf(today) ? today : addDays(`${addMonths(next, 1)}-01`, -1));
  };

  const sheet = shown?.sheet ?? null;
  const at = sheet?.days.findIndex((day) => day.date === selected) ?? -1;
  const cards = sheet ? sheet.days.slice(Math.max(0, at - DAY_CARDS + 1), at + 1).reverse() : [];

  return (
    <Screen
      title={t('history.title')}
      scroll
      onBack={onBack}
      backTestID="history-back"
      testID="screen-history"
    >
      {shown?.notice ? (
        <View style={{ marginBottom: tokens.space.sm }}>
          <StatusCard title={shown.notice} tone="warning" testID="history-notice" />
        </View>
      ) : null}
      {shown?.lastUpdated ? (
        <AppText
          variant="secondary"
          color="textSecondary"
          style={{ marginBottom: tokens.space.md }}
          testID="history-last-updated"
        >
          {shown.lastUpdated}
        </AppText>
      ) : null}
      {sheet ? <Totals sheet={sheet} /> : null}
      <TimesheetCalendar
        month={month}
        days={sheet?.days ?? []}
        selected={selected}
        onSelect={setSelected}
        onPrevious={
          !joinDate || month > monthOf(joinDate) ? () => openMonth(addMonths(month, -1)) : undefined
        }
        onNext={month < monthOf(today) ? () => openMonth(addMonths(month, 1)) : undefined}
        testID="timesheet-calendar"
      />
      {shown === null ? <SkeletonDayCards days={2} testID="history-loading" /> : null}
      {sheet?.days.length === 0 ? <EmptyState sentence={t('timesheet.empty')} /> : null}
      {cards.map((day) => (
        <DayCard key={day.date} day={day} today={today} />
      ))}
      {onAskMark ? (
        <TextButton
          link
          label={t('markRequest.open')}
          onPress={onAskMark}
          testID="history-ask-mark"
        />
      ) : null}
    </Screen>
  );
}

interface TotalsProps {
  sheet: WorkerTimesheetResponse;
}

/** The six totals, three to a row: the days and the letter the calendar uses for them. */
function Totals({ sheet }: TotalsProps) {
  const { tokens, scheme } = useTheme();
  return (
    <>
      {[TOTALS_ORDER.slice(0, 3), TOTALS_ORDER.slice(3)].map((row) => (
        <View
          key={row[0]}
          style={{ flexDirection: 'row', gap: tokens.space.sm, marginBottom: tokens.space.sm }}
        >
          {row.map((status) => {
            const look = DAY_STATUS[status];
            const days = String(sheet.totals[look.total]);
            return (
              <View
                key={status}
                accessible
                accessibilityRole="text"
                accessibilityLabel={`${t(look.label)}, ${days}`}
                style={{
                  ...elevatedCard(tokens, scheme),
                  borderRadius: tokens.radius.field,
                  flex: 1,
                  padding: tokens.space.sm + tokens.space.xs,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                  }}
                >
                  <AppText variant="heading" color="textPrimary">
                    {days}
                  </AppText>
                  <StatusLetter look={look} />
                </View>
                <AppText variant="secondary" color="textSecondary">
                  {t(look.label)}
                </AppText>
              </View>
            );
          })}
        </View>
      ))}
    </>
  );
}

interface DayCardProps {
  day: TimesheetDay;
  /** Today's `yyyy-MM-dd` (Asia/Kolkata): an open session today is "still in", earlier "missing". */
  today: string;
}

function DayCard({ day, today }: DayCardProps) {
  const { tokens, scheme } = useTheme();
  const look = lookOf(day.status);
  const otherHalf = lookOf(day.otherHalf);
  return (
    <View
      style={{
        ...elevatedCard(tokens, scheme),
        padding: tokens.space.md,
        marginBottom: tokens.space.sm,
      }}
      testID={`history-day-${day.date}`}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: tokens.space.sm,
        }}
      >
        <AppText variant="secondary" color="textSecondary" accessibilityRole="header">
          {displayDate(day.date)}
        </AppText>
        <Chip label={look ? t(look.label) : t('timesheet.notMarked')} tone={look?.tone} />
      </View>
      {otherHalf ? (
        <AppText color="textSecondary" style={{ marginTop: tokens.space.sm }}>
          {t('timesheet.otherHalf', { status: t(otherHalf.label) })}
        </AppText>
      ) : null}
      <SessionList
        sessions={day.sessions}
        workedMinutes={day.workedMinutes ?? null}
        open={day.date === today ? 'current' : 'missing'}
        missingCheckOut={day.missingCheckOut}
      />
      {day.late ? <Note text={t('teamToday.chipLate')} /> : null}
      {day.flags.map((flag) => (
        <Note key={flag} text={flagSentence(flag)} />
      ))}
      {day.markedByHand ? (
        <AppText variant="secondary" color="textSecondary" style={{ marginTop: tokens.space.xs }}>
          {t('timesheet.markedByManager')}
        </AppText>
      ) : null}
    </View>
  );
}

interface NoteProps {
  text: string;
}

function Note({ text }: NoteProps) {
  const { tokens } = useTheme();
  return (
    <AppText variant="secondary" color="warning" style={{ marginTop: tokens.space.xs }}>
      {text}
    </AppText>
  );
}
