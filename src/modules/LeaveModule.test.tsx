/**
 * The Leave module (team-app-requests-notices R1): balances and requests from
 * `GET /hr/worker/leave-requests`, cancelling an own request after the confirm sheet, and the ask
 * form with its preview and the server's refusals word for word.
 *
 * **Validates: Requirements R1.2, R1.3, R1.4, R1.6; team-app-ux U1, U2, U3**
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  LeavePreviewResponse,
  LeaveRequestResponse,
  MyLeaveResponse,
} from '@stockkart/attendance-protocol';

import { renderThemed } from '../../test-support/render';
import { NotReachable, ServerRefusal } from '../api/transport';
import type { AppDeps } from '../app/deps';
import type { ShellActions } from '../app/useAppState';
import { t } from '../i18n';
import {
  actionFor,
  balanceLine,
  daysText,
  LeaveModule,
  rangeText,
  workingDaysText,
} from './LeaveModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

/** 2026-12-08 10:00 IST. */
const NOW = Date.UTC(2026, 11, 8, 4, 30, 0);

function request(id: string, extra: Partial<LeaveRequestResponse> = {}): LeaveRequestResponse {
  return {
    id,
    employeeId: 'e1',
    leaveTypeId: 'casual',
    leaveTypeName: 'Casual',
    fromDate: '2026-12-10',
    toDate: '2026-12-11',
    halfDay: false,
    days: 2,
    status: 'PENDING',
    ...extra,
  };
}

const LEAVE: MyLeaveResponse = {
  balances: {
    employeeId: 'e1',
    code: 'EMP-015',
    name: 'Priya Sharma',
    leaveYear: '2026',
    balances: [
      {
        leaveTypeId: 'casual',
        leaveTypeName: 'Casual',
        paid: true,
        quota: 1,
        used: 0,
        available: 1,
      },
      { leaveTypeId: 'unpaid', leaveTypeName: 'Unpaid leave', paid: false, used: 0 },
    ],
  },
  requests: [
    request('r1'),
    request('r2', {
      status: 'REJECTED',
      fromDate: '2026-11-03',
      toDate: '2026-11-03',
      days: 1,
      decisionNote: 'Stock count that day',
    }),
  ],
};

function harness(
  options: {
    leave?: MyLeaveResponse | Error;
    preview?: LeavePreviewResponse | Error;
    send?: LeaveRequestResponse | Error;
    confirm?: boolean;
  } = {},
) {
  const answer = <T,>(value: T | Error) =>
    vi.fn(async () => {
      if (value instanceof Error) {
        throw value;
      }
      return value;
    });
  const account = {
    myLeave: answer(options.leave ?? LEAVE),
    previewLeave: answer(
      options.preview ?? {
        days: 1,
        paid: true,
        available: 1,
        exceedsBalance: false,
        leaveYear: '2026',
      },
    ),
    requestLeave: answer(options.send ?? request('r3')),
    cancelLeave: vi.fn(async (id: string) => request(id, { status: 'CANCELLED' })),
    withdrawLeaveCancel: vi.fn(async (id: string) => request(id, { status: 'APPROVED' })),
  };
  const deps = { account } as unknown as AppDeps;
  const shell: ShellActions = {
    refresh: vi.fn(async () => undefined),
    apply: vi.fn(async () => undefined),
    handleError: vi.fn(() => false),
    confirm: vi.fn(async () => options.confirm ?? true),
  };
  const onBack = vi.fn();
  renderThemed(<LeaveModule deps={deps} shell={shell} onBack={onBack} now={() => NOW} />);
  return { account, shell, onBack };
}

describe('helpers', () => {
  it('words days, balances and ranges plainly', () => {
    expect([daysText(0.5), daysText(1), daysText(2.5)]).toEqual(['Half day', '1 day', '2.5 days']);
    expect([workingDaysText(1), workingDaysText(0.5), workingDaysText(3)]).toEqual([
      '1 working day',
      '0.5 working days',
      '3 working days',
    ]);
    expect(
      balanceLine({ leaveTypeId: 'c', leaveTypeName: 'C', paid: true, used: 0, available: 3 }),
    ).toBe('Paid · 3 days left');
    expect(balanceLine({ leaveTypeId: 'c', leaveTypeName: 'C', paid: true, used: 0 })).toBe(
      'Paid · no limit',
    );
    expect(balanceLine({ leaveTypeId: 'u', leaveTypeName: 'U', paid: false, used: 0 })).toBe(
      'Unpaid · no limit',
    );
    expect(rangeText('2026-12-10', '2026-12-10')).not.toContain('–');
    expect(rangeText('2026-12-10', '2026-12-11')).toContain('–');
  });
});

describe('LeaveModule list', () => {
  it('pulses placeholder rows until the list arrives, with the back arrow in the top bar', async () => {
    let answer: (value: MyLeaveResponse) => void = () => undefined;
    const h = harness();
    cleanup();
    h.account.myLeave.mockImplementation(
      () => new Promise<MyLeaveResponse>((resolve) => (answer = resolve)),
    );
    const onBack = vi.fn();
    renderThemed(
      <LeaveModule
        deps={{ account: h.account } as unknown as AppDeps}
        shell={h.shell}
        onBack={onBack}
        now={() => NOW}
      />,
    );
    expect(screen.getByTestId('leave-balances-loading')).toBeTruthy();
    expect(screen.getByTestId('leave-requests-loading')).toBeTruthy();
    expect(screen.queryByTestId('leave-empty')).toBeNull();
    fireEvent.click(within(screen.getByTestId('screen-leave-top-bar')).getByTestId('leave-back'));
    expect(onBack).toHaveBeenCalledTimes(1);
    answer(LEAVE);
    expect(await screen.findByTestId('leave-balances')).toBeTruthy();
    expect(screen.queryByTestId('leave-balances-loading')).toBeNull();
    expect(screen.queryByTestId('leave-requests-loading')).toBeNull();
  });

  it('shows the balances and each request with its status and the manager note', async () => {
    harness();
    expect(await screen.findByText('Paid · 1 day left')).toBeTruthy();
    expect(screen.getByText('Unpaid · no limit')).toBeTruthy();
    const rows = screen.getByTestId('leave-requests');
    expect(within(rows).getByText(t('leave.statusPending'))).toBeTruthy();
    expect(within(rows).getByText(t('leave.statusRejected'))).toBeTruthy();
    expect(within(rows).getByText(/Note: Stock count that day/)).toBeTruthy();
  });

  it('cancels a pending request after the confirm sheet and reads the list again', async () => {
    const h = harness();
    fireEvent.click(await screen.findByTestId('leave-request-r1'));
    await waitFor(() => expect(h.account.cancelLeave).toHaveBeenCalledWith('r1'));
    expect(h.shell.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ question: t('leave.cancelQuestion') }),
    );
    await waitFor(() => expect(h.account.myLeave).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(t('leave.cancelled'))).toBeTruthy();
  });

  it('does nothing when the worker keeps it, and a rejected request cannot be cancelled', async () => {
    const h = harness({ confirm: false });
    fireEvent.click(await screen.findByTestId('leave-request-r1'));
    await waitFor(() => expect(h.shell.confirm).toHaveBeenCalled());
    fireEvent.click(screen.getByTestId('leave-request-r2'));
    expect(h.shell.confirm).toHaveBeenCalledTimes(1);
    expect(h.account.cancelLeave).not.toHaveBeenCalled();
  });

  it('maps each status to what a tap does (team-app-fixes R8)', () => {
    expect(actionFor('PENDING')).toBe('cancel');
    expect(actionFor('APPROVED')).toBe('askCancel');
    expect(actionFor('CANCEL_REQUESTED')).toBe('withdraw');
    expect(actionFor('REJECTED')).toBeNull();
    expect(actionFor('CANCELLED')).toBeNull();
  });

  it('asks to cancel approved leave, and the list shows "Cancellation requested" (R8.2)', async () => {
    const approved = request('r5', { status: 'APPROVED' });
    const h = harness({ leave: { ...LEAVE, requests: [approved] } });
    h.account.cancelLeave.mockImplementation(async (id: string) =>
      request(id, { status: 'CANCEL_REQUESTED' }),
    );
    fireEvent.click(await screen.findByTestId('leave-request-r5'));
    await waitFor(() => expect(h.account.cancelLeave).toHaveBeenCalledWith('r5'));
    expect(h.shell.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        question: t('leave.askCancelQuestion'),
        confirmLabel: t('leave.askCancelConfirm'),
      }),
    );
    expect(await screen.findByText(t('leave.cancelRequested'))).toBeTruthy();
  });

  it('withdraws a cancellation request; the approver note on a kept leave is shown (R8.4, R8.5)', async () => {
    const asked = request('r6', { status: 'CANCEL_REQUESTED', cancelReason: 'Trip off' });
    const kept = request('r7', {
      status: 'APPROVED',
      cancelDecisionNote: 'Stock count week',
      fromDate: '2026-12-20',
      toDate: '2026-12-20',
      days: 1,
    });
    const h = harness({ leave: { ...LEAVE, requests: [asked, kept] } });
    const row = await screen.findByTestId('leave-request-r6');
    expect(within(row).getByText(t('leave.statusCancelRequested'))).toBeTruthy();
    expect(
      within(screen.getByTestId('leave-request-r7')).getByText(/Note: Stock count week/),
    ).toBeTruthy();
    fireEvent.click(row);
    await waitFor(() => expect(h.account.withdrawLeaveCancel).toHaveBeenCalledWith('r6'));
    expect(h.account.cancelLeave).not.toHaveBeenCalled();
    expect(h.shell.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ question: t('leave.withdrawCancelQuestion') }),
    );
    expect(await screen.findByText(t('leave.cancelWithdrawn'))).toBeTruthy();
  });

  it('says so when the server cannot be reached', async () => {
    harness({ leave: new NotReachable('CONNECTION') });
    expect(await screen.findByText(t('leave.notReachable'))).toBeTruthy();
  });
});

describe('LeaveModule ask form', () => {
  it('previews the chosen type and sends the request, then the list says it was sent', async () => {
    const h = harness();
    fireEvent.click(await screen.findByTestId('leave-ask'));
    fireEvent.click(await screen.findByTestId('ask-leave-type-casual'));
    await waitFor(() =>
      expect(h.account.previewLeave).toHaveBeenLastCalledWith({
        leaveTypeId: 'casual',
        fromDate: '2026-12-08',
        toDate: '2026-12-08',
        halfDay: false,
      }),
    );
    // Two days on the calendar: nothing changes until Done, then the preview follows and Half
    // day is no longer offered.
    fireEvent.click(screen.getByTestId('ask-leave-dates'));
    expect(screen.getByTestId('ask-leave-calendar-hint').textContent).toBe(t('calendar.tapFirst'));
    fireEvent.click(screen.getByTestId('ask-leave-calendar-day-2026-12-08'));
    expect(screen.getByTestId('ask-leave-calendar-hint').textContent).toBe(t('calendar.tapLast'));
    fireEvent.click(screen.getByTestId('ask-leave-calendar-day-2026-12-09'));
    expect(screen.getByTestId('ask-leave-calendar-summary').textContent).toContain(
      t('calendar.days', { count: '2' }),
    );
    expect(h.account.previewLeave).not.toHaveBeenLastCalledWith(
      expect.objectContaining({ toDate: '2026-12-09' }),
    );
    fireEvent.click(screen.getByTestId('ask-leave-calendar-done'));
    expect(screen.getByTestId('ask-leave-dates-value').textContent).toBe(
      'Tue, 8 Dec 2026 – Wed, 9 Dec 2026',
    );
    await waitFor(() =>
      expect(h.account.previewLeave).toHaveBeenLastCalledWith(
        expect.objectContaining({ toDate: '2026-12-09' }),
      ),
    );
    expect(screen.getByText(t('leave.halfDayOnlyOneDay'))).toBeTruthy();

    fireEvent.change(screen.getByTestId('ask-leave-reason-input'), {
      target: { value: 'Wedding' },
    });
    fireEvent.click(screen.getByTestId('leave-send'));
    await waitFor(() =>
      expect(h.account.requestLeave).toHaveBeenCalledWith({
        leaveTypeId: 'casual',
        fromDate: '2026-12-08',
        toDate: '2026-12-09',
        halfDay: false,
        reason: 'Wedding',
      }),
    );
    expect(await screen.findByText(t('leave.sent'))).toBeTruthy();
  });

  it('stops a paid type over its balance and points to unpaid leave', async () => {
    const h = harness({
      preview: { days: 2, paid: true, available: 1, exceedsBalance: true, leaveYear: '2026' },
    });
    fireEvent.click(await screen.findByTestId('leave-ask'));
    fireEvent.click(await screen.findByTestId('ask-leave-type-casual'));
    expect(await screen.findByText(/Not enough Casual left/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('leave-send'));
    expect(h.account.requestLeave).not.toHaveBeenCalled();
  });

  it('stops a run over "max days in a row" with the preview\'s sentence (team-app-fixes R9.3)', async () => {
    const h = harness({
      preview: {
        days: 2,
        paid: true,
        available: 9,
        exceedsBalance: false,
        leaveYear: '2026',
        maxConsecutiveDays: 3,
        consecutiveDays: 4,
        blocked: true,
        blockedCode: 'HR_LEAVE_MAX_CONSECUTIVE',
        blockedMessage: 'Casual leave: at most 3 days in a row',
      },
    });
    fireEvent.click(await screen.findByTestId('leave-ask'));
    fireEvent.click(await screen.findByTestId('ask-leave-type-casual'));
    expect((await screen.findByTestId('ask-leave-preview')).textContent).toContain(
      'Casual leave: at most 3 days in a row',
    );
    fireEvent.click(screen.getByTestId('leave-send'));
    expect(h.account.requestLeave).not.toHaveBeenCalled();
  });

  it("shows the server's refusal word for word", async () => {
    harness({ send: new ServerRefusal(409, 'You already have leave on these dates') });
    fireEvent.click(await screen.findByTestId('leave-ask'));
    fireEvent.click(await screen.findByTestId('ask-leave-type-unpaid'));
    fireEvent.click(screen.getByTestId('leave-send'));
    expect(await screen.findByText('You already have leave on these dates')).toBeTruthy();
  });

  it('asks for a type before sending', async () => {
    const h = harness();
    fireEvent.click(await screen.findByTestId('leave-ask'));
    await screen.findByTestId('ask-leave-type-casual');
    fireEvent.click(screen.getByTestId('leave-send'));
    expect(await screen.findByText(t('leave.pickType'))).toBeTruthy();
    expect(h.account.requestLeave).not.toHaveBeenCalled();
  });
});
