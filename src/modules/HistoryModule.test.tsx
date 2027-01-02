/** The Timesheet: totals, calendar, day cards, months, the saved copy without network. */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { TimesheetDay, WorkerTimesheetResponse } from '@stockkart/attendance-protocol';

import { renderThemed } from '../../test-support/render';
import { NotAuthenticated, NotReachable, ServerRefusal } from '../api/transport';
import type { AppDeps } from '../app/deps';
import type { ShellActions } from '../app/useAppState';
import { HistoryCache } from '../history/HistoryCache';
import { STRINGS_EN } from '../i18n';
import { MemoryDatabase } from '../queue/memoryDb';
import { HistoryModule } from './HistoryModule';

vi.mock('@react-navigation/native', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => {
    useEffect(() => effect(), [effect]);
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

// 2 Jan 2027, 09:41 IST.
const NOW = Date.UTC(2027, 0, 2, 4, 11, 0);

function day(date: string, extra: Partial<TimesheetDay> = {}): TimesheetDay {
  return {
    date,
    status: 'UNMARKED',
    future: false,
    late: false,
    missingCheckOut: false,
    markedByHand: false,
    sessions: [],
    flags: [],
    ...extra,
  };
}

const JANUARY: WorkerTimesheetResponse = {
  period: '2027-01',
  totals: { present: 1, halfDays: 1, absent: 0, leave: 0, weekOff: 0, holiday: 0 },
  days: [
    day('2027-01-01', {
      status: 'HALF_DAY',
      markedByHand: true,
      sessions: [
        { in: '10:33', out: '10:59' },
        { in: '11:02', out: '14:00' },
      ],
      workedMinutes: 204,
    }),
    day('2027-01-02', { status: 'PRESENT', sessions: [{ in: '09:41', out: null }] }),
    day('2027-01-03', { future: true }),
  ],
};
const DECEMBER: WorkerTimesheetResponse = {
  period: '2026-12',
  totals: { present: 20, halfDays: 0, absent: 1, leave: 2.5, weekOff: 4, holiday: 1 },
  days: [
    day('2026-12-11', { status: 'PRESENT', late: true, missingCheckOut: true }),
    day('2026-12-31', { status: 'LEAVE', otherHalf: 'PRESENT' }),
  ],
};

function setup(answer: (period: string) => WorkerTimesheetResponse | Error) {
  const timesheet = vi.fn(async (period: string) => {
    const next = answer(period);
    if (next instanceof Error) {
      throw next;
    }
    return next;
  });
  const historyCache = new HistoryCache(new MemoryDatabase(), { now: () => NOW });
  const shell: ShellActions = {
    refresh: vi.fn(async () => undefined),
    apply: vi.fn(async () => undefined),
    handleError: vi.fn((error) => error instanceof NotAuthenticated),
    confirm: vi.fn(async () => true),
  };
  const deps = { account: { timesheet }, historyCache } as unknown as AppDeps;
  const show = (props: { date?: string; joinDate?: string } = {}) =>
    renderThemed(
      <HistoryModule deps={deps} shell={shell} onBack={vi.fn()} now={() => NOW} {...props} />,
    );
  return { timesheet, historyCache, shell, show };
}

const byPeriod = (period: string) => (period === '2027-01' ? JANUARY : DECEMBER);

describe('Timesheet', () => {
  it('shows the month as the shop has it: totals, letters, and a day the manager marked', async () => {
    const h = setup(byPeriod);
    h.show();
    const marked = await screen.findByTestId('history-day-2027-01-01');
    expect(h.timesheet).toHaveBeenCalledWith('2027-01');
    expect(marked.textContent).toContain('Half day');
    expect(marked.textContent).toContain('Worked 3 h 24 m');
    expect(marked.textContent).toContain(STRINGS_EN['timesheet.markedByManager']);
    expect(screen.getByLabelText('IN 10:33 → OUT 10:59')).toBeTruthy();
    expect(screen.getByLabelText('IN 09:41 → OUT still in')).toBeTruthy();
    expect(screen.getByLabelText('Half day, 1')).toBeTruthy();
    expect(screen.getByLabelText('Holiday, 0')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Fri, 1 Jan 2027, Half day' }).textContent).toBe(
      '1HD',
    );
    // A day nobody marked stays blank.
    expect(
      screen.getByRole('button', { name: 'Sun, 3 Jan 2027, Not marked yet' }).textContent,
    ).toBe('3');
  });

  it('opens on the day a notification names, in its month', async () => {
    const h = setup(byPeriod);
    h.show({ date: '2026-12-11' });
    const card = await screen.findByTestId('history-day-2026-12-11');
    expect(h.timesheet).toHaveBeenCalledWith('2026-12');
    expect(card.textContent).toContain('Check-out missing');
    expect(
      screen.getByRole('button', { name: 'Fri, 11 Dec 2026, Present, Late, Check-out missing' }),
    ).toBeTruthy();
  });

  it('moves between months, not past today or before the joining month', async () => {
    const h = setup(byPeriod);
    h.show({ joinDate: '2026-12-10' });
    await screen.findByTestId('history-day-2027-01-02');
    expect(screen.getByRole('button', { name: 'Next month' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    const last = await screen.findByTestId('history-day-2026-12-31');
    expect(last.textContent).toContain('Other half: Present');
    expect(screen.getByLabelText('Leave, 2.5')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Previous month' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: /^Fri, 11 Dec 2026/ }));
    expect(screen.getByTestId('history-day-2026-12-11')).toBeTruthy();
    expect(screen.queryByTestId('history-day-2026-12-31')).toBeNull();
  });

  it('a slow answer for a month already left is dropped', async () => {
    const h = setup(byPeriod);
    let answer: (sheet: WorkerTimesheetResponse) => void = () => undefined;
    h.timesheet.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    h.show();
    fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
    await screen.findByTestId('history-day-2026-12-31');
    answer(JANUARY);
    await waitFor(() => expect(screen.getByLabelText('Present, 20')).toBeTruthy());
  });

  it('without network shows the saved month and when it is from (R6.7)', async () => {
    const h = setup(() => new NotReachable('TIMEOUT'));
    await h.historyCache.saveTimesheet(JANUARY);
    h.show();
    expect((await screen.findByTestId('history-notice')).textContent).toBe(
      STRINGS_EN['timesheet.showingSaved'],
    );
    expect(screen.getByTestId('history-last-updated').textContent).toBe('Last updated 09:41');
    expect(screen.getByTestId('history-day-2027-01-01')).toBeTruthy();
  });

  it('shows a refusal word for word; with nothing saved there are no totals', async () => {
    setup(() => new ServerRefusal(422, 'Not allowed now')).show();
    expect((await screen.findByTestId('history-notice')).textContent).toBe('Not allowed now');
    expect(screen.queryByLabelText('Present, 0')).toBeNull();
  });

  it('a session that ended goes to the shell (R9.3)', async () => {
    const h = setup(() => new NotAuthenticated('Token expired'));
    h.show();
    await waitFor(() => expect(h.shell.handleError).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('history-notice')).toBeNull();
  });

  it('a month before the worker joined says so', async () => {
    setup((period) => ({ ...JANUARY, period, days: [] })).show();
    expect(await screen.findByText(STRINGS_EN['timesheet.empty'])).toBeTruthy();
  });
});
