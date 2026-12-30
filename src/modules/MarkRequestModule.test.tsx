/**
 * Ask to mark attendance (team-app-requests-notices R2): the worker's requests with status and
 * the manager's note, withdrawing a waiting one, and the form's checks before anything is sent.
 *
 * **Validates: Requirements R2.1, R2.6; team-app-ux U2, U3.4**
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { AttendanceRequestResponse, WorkerNightDay } from '@stockkart/attendance-protocol';

import { renderThemed } from '../../test-support/render';
import { ServerRefusal } from '../api/transport';
import type { AppDeps } from '../app/deps';
import type { ShellActions } from '../app/useAppState';
import { t } from '../i18n';
import {
  checkOutIsNextMorning,
  dayButtonText,
  MarkRequestModule,
  normaliseTime,
  outBeforeIn,
  requestDays,
  timesText,
} from './MarkRequestModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

/** 2026-12-10 14:00 IST. */
const NOW = Date.UTC(2026, 11, 10, 8, 30, 0);

const WAITING: AttendanceRequestResponse = {
  id: 'r1',
  employeeId: 'e1',
  date: '2026-12-09',
  checkIn: '09:10',
  checkOut: null,
  reason: 'NO_INTERNET',
  status: 'PENDING',
};
const APPROVED: AttendanceRequestResponse = {
  ...WAITING,
  id: 'r2',
  date: '2026-12-08',
  status: 'APPROVED',
  approvedCheckIn: '09:15',
  decisionNote: 'Fixed the time',
};

function harness(
  options: {
    send?: AttendanceRequestResponse | Error;
    confirm?: boolean;
    nightDays?: WorkerNightDay[];
  } = {},
) {
  const account = {
    attendanceRequests: vi.fn(async () => [WAITING, APPROVED]),
    askAttendance: vi.fn(async () => {
      if (options.send instanceof Error) {
        throw options.send;
      }
      return options.send ?? WAITING;
    }),
    withdrawAttendance: vi.fn(async (id: string) => ({ ...WAITING, id, status: 'WITHDRAWN' })),
  };
  const shell: ShellActions = {
    refresh: vi.fn(async () => undefined),
    apply: vi.fn(async () => undefined),
    handleError: vi.fn(() => false),
    confirm: vi.fn(async () => options.confirm ?? true),
  };
  renderThemed(
    <MarkRequestModule
      deps={{ account } as unknown as AppDeps}
      shell={shell}
      onBack={vi.fn()}
      nightDays={options.nightDays}
      now={() => NOW}
    />,
  );
  return { account, shell };
}

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(`${testID}-input`), { target: { value } });

describe('helpers', () => {
  it('offers today and the 7 days before it, newest first, with short labels', () => {
    const days = requestDays('2026-12-01');
    expect(days).toEqual([
      '2026-12-01',
      '2026-11-30',
      '2026-11-29',
      '2026-11-28',
      '2026-11-27',
      '2026-11-26',
      '2026-11-25',
      '2026-11-24',
    ]);
    expect(days.slice(0, 3).map((d) => dayButtonText(d, '2026-12-01'))).toEqual([
      'Today',
      'Yesterday',
      'Sun 29',
    ]);
  });

  it('reads times the way people type them', () => {
    expect(['9:05', '09.05', ' 18:30 ', '', '25:00', '9', 'nine'].map(normaliseTime)).toEqual([
      '09:05',
      '09:05',
      '18:30',
      '',
      null,
      null,
      null,
    ]);
    expect(timesText('09:10', '18:30')).toBe('in 09:10 · out 18:30');
    expect(timesText(null, '18:30')).toBe('out 18:30');
  });
});

describe('MarkRequestModule', () => {
  it('pulses placeholder rows until the list arrives', async () => {
    let answer: (value: AttendanceRequestResponse[]) => void = () => undefined;
    const h = harness();
    cleanup();
    h.account.attendanceRequests.mockImplementation(
      () => new Promise<AttendanceRequestResponse[]>((resolve) => (answer = resolve)),
    );
    renderThemed(
      <MarkRequestModule
        deps={{ account: h.account } as unknown as AppDeps}
        shell={h.shell}
        onBack={vi.fn()}
        now={() => NOW}
      />,
    );
    expect(screen.getByTestId('mark-loading')).toBeTruthy();
    expect(screen.queryByTestId('mark-empty')).toBeNull();
    answer([]);
    expect(await screen.findByTestId('mark-empty')).toBeTruthy();
    expect(screen.queryByTestId('mark-loading')).toBeNull();
  });

  it('lists requests with status, the corrected times and the manager note', async () => {
    harness();
    const rows = await screen.findByTestId('mark-requests');
    expect(within(rows).getByText(t('markRequest.statusPending'))).toBeTruthy();
    expect(within(rows).getByText(t('markRequest.statusApproved'))).toBeTruthy();
    expect(within(rows).getByText(/Marked in 09:15/)).toBeTruthy();
    expect(within(rows).getByText(/Note: Fixed the time/)).toBeTruthy();
  });

  it('withdraws a waiting request after the confirm sheet; a decided one cannot be', async () => {
    const h = harness();
    fireEvent.click(await screen.findByTestId('mark-request-r1'));
    await waitFor(() => expect(h.account.withdrawAttendance).toHaveBeenCalledWith('r1'));
    fireEvent.click(screen.getByTestId('mark-request-r2'));
    expect(h.shell.confirm).toHaveBeenCalledTimes(1);
  });

  it('checks the form, then sends the request for the chosen day', async () => {
    const h = harness();
    fireEvent.click(await screen.findByTestId('mark-new'));
    fireEvent.click(screen.getByTestId('mark-send'));
    expect(await screen.findByText(t('markRequest.needTime'))).toBeTruthy();

    type('ask-mark-in', '9.5');
    fireEvent.click(screen.getByTestId('mark-send'));
    expect(await screen.findByText(t('markRequest.badTime'))).toBeTruthy();

    type('ask-mark-in', '18:00');
    type('ask-mark-out', '9:00');
    fireEvent.click(screen.getByTestId('mark-send'));
    expect(await screen.findByText(t('markRequest.outBeforeIn'))).toBeTruthy();

    type('ask-mark-in', '9:05');
    type('ask-mark-out', '18:30');
    fireEvent.click(screen.getByTestId('mark-send'));
    expect(await screen.findByText(t('markRequest.pickReason'))).toBeTruthy();

    fireEvent.click(screen.getByTestId('ask-mark-reason-OTHER'));
    fireEvent.click(screen.getByTestId('mark-send'));
    expect(await screen.findByText(t('markRequest.needNote'))).toBeTruthy();
    type('ask-mark-note', 'Battery died');

    // One button per day, today back to 7 days; Yesterday is picked.
    expect(screen.getByTestId('ask-mark-day-2026-12-10').textContent).toBe(
      t('markRequest.dayToday'),
    );
    expect(screen.getByTestId('ask-mark-day-2026-12-03')).toBeTruthy();
    expect(screen.queryByTestId('ask-mark-day-2026-12-02')).toBeNull();
    expect(screen.queryByTestId('ask-mark-day-2026-12-11')).toBeNull();
    fireEvent.click(screen.getByTestId('ask-mark-day-2026-12-09'));
    expect(screen.getByTestId('ask-mark-day-value').textContent).toBe('Wed, 9 Dec 2026');
    fireEvent.click(screen.getByTestId('mark-send'));
    await waitFor(() =>
      expect(h.account.askAttendance).toHaveBeenCalledWith({
        date: '2026-12-09',
        checkIn: '09:05',
        checkOut: '18:30',
        reason: 'OTHER',
        note: 'Battery died',
      }),
    );
    expect(await screen.findByText(t('markRequest.sent'))).toBeTruthy();
  });

  // employee-shifts S6.3, S6.5: on a night shift's day a check-out earlier than the check-in is
  // the next morning; other days keep the same-day rule
  it('accepts a night correction with a check-out on the next morning and says so', async () => {
    const h = harness({ nightDays: [{ date: '2026-12-09', nextMorningBefore: '14:00' }] });
    fireEvent.click(await screen.findByTestId('mark-new'));
    type('ask-mark-in', '22:00');
    type('ask-mark-out', '06:00');
    fireEvent.click(screen.getByTestId('ask-mark-reason-FORGOT'));
    // today (the 10th) has same-day hours: refused as before
    expect(screen.getByText(t('markRequest.timesHelper'))).toBeTruthy();
    fireEvent.click(screen.getByTestId('mark-send'));
    expect(await screen.findByText(t('markRequest.outBeforeIn'))).toBeTruthy();
    expect(h.account.askAttendance).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId('ask-mark-day-2026-12-09'));
    expect(
      screen.getByText(t('markRequest.outNextMorning', { date: 'Thu, 10 Dec 2026' })),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId('mark-send'));
    await waitFor(() =>
      expect(h.account.askAttendance).toHaveBeenCalledWith({
        date: '2026-12-09',
        checkIn: '22:00',
        checkOut: '06:00',
        reason: 'FORGOT',
        note: '',
      }),
    );
  });

  it('reads a night day\u2019s times like the server', () => {
    expect(outBeforeIn('22:00', '06:00', null)).toBe(true);
    expect(outBeforeIn('22:00', '06:00', '14:00')).toBe(false);
    expect(outBeforeIn('22:00', '22:00', '14:00')).toBe(true);
    expect(outBeforeIn('06:00', '05:00', '14:00')).toBe(true);
    expect(outBeforeIn('', '06:00', '14:00')).toBe(false);
    expect(checkOutIsNextMorning('22:00', '6:00', '14:00')).toBe(true);
    expect(checkOutIsNextMorning('22:00', '23:30', '14:00')).toBe(false);
    expect(checkOutIsNextMorning('', '06:00', '14:00')).toBe(true);
    expect(checkOutIsNextMorning('22:00', '06:00', null)).toBe(false);
  });

  it("shows the server's refusal word for word", async () => {
    harness({ send: new ServerRefusal(400, 'A time today cannot be later than now') });
    fireEvent.click(await screen.findByTestId('mark-new'));
    type('ask-mark-in', '15:00');
    fireEvent.click(screen.getByTestId('ask-mark-reason-FORGOT'));
    fireEvent.click(screen.getByTestId('mark-send'));
    expect(await screen.findByText('A time today cannot be later than now')).toBeTruthy();
  });
});
