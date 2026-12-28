/**
 * Leave calendar: who is off each day from today, this month or next, and recording leave with
 * the server's preview.
 *
 * **Validates: Requirements team-app-manager R9**
 */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MONTH, teamHarness, teamState } from '../../test-support/team-harness';
import { renderThemed } from '../../test-support/render';
import { STRINGS_EN } from '../i18n';
import { LeaveCalendarModule, monthOf, nextMonth, offDays } from './LeaveCalendarModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

// 27 Dec 2026, 15:30 IST.
const NOW = Date.UTC(2026, 11, 27, 10, 0, 0);

function render(permissions?: string[]) {
  const h = teamHarness();
  renderThemed(
    <LeaveCalendarModule
      deps={h.deps}
      shell={h.shell}
      state={teamState(permissions)}
      onBack={vi.fn()}
      now={() => NOW}
    />,
  );
  return h;
}

describe('helpers', () => {
  it('months and the days someone is off', () => {
    expect(monthOf('2026-12-27')).toBe('2026-12');
    expect(nextMonth('2026-12')).toBe('2027-01');
    expect(nextMonth('2027-01')).toBe('2027-02');
    expect(offDays(MONTH, '2026-12-27')).toEqual([
      { date: '2026-12-28', people: [{ employeeId: 'e1', name: 'Ravi Kumar', halfDay: false }] },
      { date: '2026-12-29', people: [{ employeeId: 'e1', name: 'Ravi Kumar', halfDay: false }] },
      { date: '2026-12-30', people: [{ employeeId: 'e2', name: 'Asha Devi', halfDay: true }] },
    ]);
  });
});

describe('LeaveCalendarModule', () => {
  it('lists the days from today with who is off, and reads next month on its pill', async () => {
    const h = render();
    expect(await screen.findByTestId('leave-day-2026-12-28')).toBeTruthy();
    expect(screen.queryByTestId('leave-day-2026-12-26')).toBeNull();
    expect(screen.getByTestId('leave-day-2026-12-30').textContent).toContain(
      STRINGS_EN['teamLeave.halfDay'],
    );
    expect(h.account.teamMonth).toHaveBeenCalledWith('2026-12');
    fireEvent.click(screen.getByTestId('leave-calendar-month-next'));
    await waitFor(() => expect(h.account.teamMonth).toHaveBeenCalledWith('2027-01'));
  });

  it('records leave after the preview, approved at once', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('leave-calendar-record'));
    fireEvent.click(await screen.findByTestId('record-leave-person-e2'));
    fireEvent.click(await screen.findByTestId('record-leave-type-t1'));
    expect((await screen.findByTestId('record-leave-preview')).textContent).toBe('2 working days');
    fireEvent.click(screen.getByTestId('record-leave-save'));
    await waitFor(() =>
      expect(h.account.teamRecordLeave).toHaveBeenCalledWith({
        employeeId: 'e2',
        leaveTypeId: 't1',
        fromDate: '2026-12-27',
        toDate: '2026-12-27',
        halfDay: false,
        reason: null,
      }),
    );
    expect((await screen.findByTestId('leave-calendar-notice')).textContent).toBe(
      STRINGS_EN['teamLeave.recorded'],
    );
  });

  it("a blocked preview shows the server's sentence and stops Save", async () => {
    const h = render();
    h.account.teamLeavePreview.mockResolvedValue({
      days: 4,
      paid: true,
      available: 11,
      exceedsBalance: false,
      blocked: true,
      blockedMessage: 'Casual leave: at most 3 days in a row',
    });
    fireEvent.click(await screen.findByTestId('leave-calendar-record'));
    fireEvent.click(await screen.findByTestId('record-leave-person-e1'));
    fireEvent.click(await screen.findByTestId('record-leave-type-t1'));
    expect((await screen.findByTestId('record-leave-preview')).textContent).toBe(
      'Casual leave: at most 3 days in a row',
    );
    fireEvent.click(screen.getByTestId('record-leave-save'));
    expect(h.account.teamRecordLeave).not.toHaveBeenCalled();
  });

  it('without MARK_ATTENDANCE there is no Record leave', async () => {
    render(['VIEW_ATTENDANCE']);
    await screen.findByTestId('leave-day-2026-12-28');
    expect(screen.queryByTestId('leave-calendar-record')).toBeNull();
  });
});
