/**
 * Team today: the register with sessions and flags, the pills, the 60-second refresh, a person's
 * day, Mark day with sessions and the reason, and Mark all not-in as present.
 *
 * **Validates: Requirements team-app-manager R3.1–R3.4, R4.1–R4.3**
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { teamHarness, teamState } from '../../test-support/team-harness';
import { renderThemed } from '../../test-support/render';
import { ServerRefusal } from '../api/transport';
import { STRINGS_EN } from '../i18n';
import { dayLine, TEAM_TODAY_REFRESH_MS, TeamTodayModule } from './TeamTodayModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const FOCUS = vi.hoisted(() => ({ effects: [] as (() => void | (() => void))[] }));
vi.mock('@react-navigation/native', async () => {
  const { useEffect } = await import('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => {
      useEffect(() => effect(), [effect]);
    },
  };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  FOCUS.effects.length = 0;
});

// 27 Dec 2026, 15:30 IST.
const NOW = Date.UTC(2026, 11, 27, 10, 0, 0);

function render(permissions?: string[]) {
  const h = teamHarness();
  renderThemed(
    <TeamTodayModule
      deps={h.deps}
      shell={h.shell}
      state={teamState(permissions)}
      onBack={vi.fn()}
      now={() => NOW}
    />,
  );
  return h;
}

describe('TeamTodayModule', () => {
  it("shows each person's day, sessions and flags, with counts on the pills", async () => {
    render();
    expect(screen.getByTestId('team-today-loading')).toBeTruthy();
    expect((await screen.findByTestId('team-day-e1')).textContent).toContain('09:00–13:05, 14:00–');
    expect(screen.getByTestId('team-day-e1').textContent).toContain(
      STRINGS_EN['teamToday.chipLate'],
    );
    expect(screen.getByTestId('team-day-e2').textContent).toContain(
      STRINGS_EN['teamToday.chipMissing'],
    );
    expect(screen.getByTestId('team-day-e3').textContent).toContain(
      STRINGS_EN['teamToday.notInYet'],
    );
    expect(screen.getByTestId('team-today-filter-in').textContent).toBe(
      `${STRINGS_EN['todayFilter.in']} 1`,
    );
    fireEvent.click(screen.getByTestId('team-today-filter-missing'));
    expect(screen.queryByTestId('team-day-e1')).toBeNull();
    expect(screen.getByTestId('team-day-e2')).toBeTruthy();
  });

  it('reads today again every 60 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const h = render();
    await screen.findByTestId('team-day-e1');
    expect(h.account.teamDaily).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(TEAM_TODAY_REFRESH_MS);
    });
    expect(h.account.teamDaily).toHaveBeenCalledTimes(2);
    expect(h.account.teamDaily).toHaveBeenLastCalledWith(null);
  });

  it('marks a day with two sessions and the reason the shop requires', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('team-day-e3'));
    fireEvent.click(screen.getByTestId('team-day-mark'));
    fireEvent.change(screen.getByTestId('team-mark-in-0-input'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByTestId('team-mark-out-0-input'), { target: { value: '13:00' } });
    fireEvent.click(screen.getByTestId('team-mark-add-session'));
    fireEvent.change(screen.getByTestId('team-mark-in-1-input'), { target: { value: '14:00' } });
    fireEvent.change(screen.getByTestId('team-mark-out-1-input'), { target: { value: '18:00' } });
    fireEvent.click(screen.getByTestId('team-mark-save'));
    expect((await screen.findByTestId('team-mark-error')).textContent).toBe(
      STRINGS_EN['teamMark.reasonNeeded'],
    );
    expect(h.account.teamSaveDays).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('team-reason-forgot_phone'));
    fireEvent.click(screen.getByTestId('team-mark-save'));
    await waitFor(() =>
      expect(h.account.teamSaveDays).toHaveBeenCalledWith([
        {
          employeeId: 'e3',
          date: '2026-12-27',
          status: 'PRESENT',
          sessions: [
            { in: '09:00', out: '13:00' },
            { in: '14:00', out: '18:00' },
          ],
          note: null,
          reason: 'FORGOT_PHONE',
          reasonText: null,
        },
      ]),
    );
    expect(await screen.findByTestId('screen-team-day')).toBeTruthy();
  });

  it('refuses times out of order before sending', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('team-day-e1'));
    fireEvent.click(screen.getByTestId('team-day-mark'));
    fireEvent.change(screen.getByTestId('team-mark-out-0-input'), { target: { value: '08:00' } });
    fireEvent.click(screen.getByTestId('team-mark-save'));
    expect((await screen.findByTestId('team-mark-error')).textContent).toBe(
      STRINGS_EN['teamMark.badTimes'],
    );
    expect(h.account.teamSaveDays).not.toHaveBeenCalled();
  });

  it("a closed month refuses with the server's sentence", async () => {
    const h = render();
    h.account.teamSaveDays.mockRejectedValueOnce(
      new ServerRefusal(409, 'December 2026 is closed for payroll'),
    );
    fireEvent.click(await screen.findByTestId('team-day-e1'));
    fireEvent.click(screen.getByTestId('team-day-mark'));
    fireEvent.click(screen.getByTestId('team-mark-save'));
    expect((await screen.findByTestId('team-mark-error')).textContent).toContain(
      'December 2026 is closed for payroll',
    );
  });

  it('Mark all not-in as present, with the reason, for the shown date', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('team-today-mark-all'));
    expect(screen.getByTestId('team-bulk-question').textContent).toContain('(1)');
    fireEvent.click(screen.getByTestId('team-reason-no_network'));
    fireEvent.click(screen.getByTestId('team-bulk-confirm'));
    await waitFor(() =>
      expect(h.account.teamMarkUnmarkedPresent).toHaveBeenCalledWith('2026-12-27', {
        reason: 'NO_NETWORK',
        reasonText: null,
      }),
    );
  });

  it('without MARK_ATTENDANCE there is no marking', async () => {
    render(['VIEW_ATTENDANCE']);
    fireEvent.click(await screen.findByTestId('team-day-e1'));
    expect(screen.queryByTestId('team-day-mark')).toBeNull();
    fireEvent.click(screen.getByTestId('team-day-back'));
    expect(screen.queryByTestId('team-today-mark-all')).toBeNull();
  });

  it('dayLine: sessions and total, Not in yet today, the status on another day', () => {
    const base = {
      employeeId: 'x',
      code: 'C',
      name: 'N',
      date: '2026-12-27',
      halfDayLeave: false,
      late: false,
      locked: false,
    };
    expect(
      dayLine(
        {
          ...base,
          status: 'PRESENT',
          sessions: [{ in: '09:00', out: '18:00' }],
          workedMinutes: 540,
        },
        true,
      ),
    ).toBe('09:00–18:00 · 9 h');
    expect(dayLine({ ...base, status: 'UNMARKED' }, true)).toBe(STRINGS_EN['teamToday.notInYet']);
    expect(dayLine({ ...base, status: 'UNMARKED' }, false)).toBe(STRINGS_EN['teamStatus.unmarked']);
  });
});
