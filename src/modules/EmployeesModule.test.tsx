/**
 * Employees: the list with search, an employee's page with call and WhatsApp, the pairing code
 * with its QR and countdown, unpair after a confirm.
 *
 * **Validates: Requirements team-app-manager R5.1–R5.3, R7.2**
 */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { teamHarness, teamState } from '../../test-support/team-harness';
import { renderThemed } from '../../test-support/render';
import { STRINGS_EN } from '../i18n';
import {
  countdown,
  dialDigits,
  EMPLOYEE_SEARCH_DELAY_MS,
  EmployeesModule,
  spacedCode,
} from './EmployeesModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// 10:00 UTC; the harness code expires at 10:15.
const NOW = Date.UTC(2026, 11, 27, 10, 0, 0);

function render(permissions?: string[]) {
  const h = teamHarness();
  renderThemed(
    <EmployeesModule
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
  it('countdown, dial digits and the spaced code', () => {
    expect(countdown('2026-12-27T10:15:00Z', NOW)).toBe('15:00');
    expect(countdown('2026-12-27T09:00:00Z', NOW)).toBe('0:00');
    expect(dialDigits('+91 98765 00002')).toBe('9876500002');
    expect(dialDigits('12345')).toBeNull();
    expect(spacedCode('ABCD2345')).toBe('ABCD 2345');
  });
});

describe('EmployeesModule', () => {
  it('lists employees with their phone pairing, and searches after a pause', async () => {
    const h = render();
    expect((await screen.findByTestId('employee-e1')).textContent).toContain(
      STRINGS_EN['teamEmployees.paired'],
    );
    expect(screen.getByTestId('employee-e2').textContent).toContain(
      STRINGS_EN['teamEmployees.notPaired'],
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.change(screen.getByTestId('employees-search-input'), { target: { value: 'asha' } });
    await act(async () => {
      vi.advanceTimersByTime(EMPLOYEE_SEARCH_DELAY_MS);
    });
    expect(h.account.teamEmployees).toHaveBeenLastCalledWith('asha', 0);
  });

  it("an employee's page calls and opens WhatsApp, and shows the paired phone; no salary is shown", async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('employee-e1'));
    expect((await screen.findByTestId('employee-pairing')).textContent).toContain('Redmi Note 12');
    fireEvent.click(screen.getByTestId('employee-call'));
    fireEvent.click(screen.getByTestId('employee-whatsapp'));
    expect(h.openUrl).toHaveBeenCalledWith('tel:+919876500002');
    expect(h.openUrl).toHaveBeenCalledWith('https://wa.me/919876500002');
    expect(screen.getByTestId('screen-employee').textContent).not.toContain('₹');
  });

  it('pairing shows the code large and as a QR, with the time left', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('employee-e1'));
    fireEvent.click(await screen.findByTestId('employee-pair'));
    expect((await screen.findByTestId('pair-code-text')).textContent).toBe('ABCD 2345');
    expect(screen.getByTestId('pair-code-qr')).toBeTruthy();
    expect(screen.getByTestId('pair-code-expiry').textContent).toContain('15:00');
    fireEvent.click(screen.getByTestId('pair-code-new'));
    await waitFor(() => expect(h.account.teamPairingCode).toHaveBeenCalledTimes(2));
  });

  it('unpairs after a confirm', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('employee-e1'));
    fireEvent.click(await screen.findByTestId('employee-unpair'));
    expect(h.account.teamUnpair).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('employee-unpair-sheet-confirm'));
    await waitFor(() => expect(h.account.teamUnpair).toHaveBeenCalledWith('e1'));
    expect((await screen.findByTestId('employee-notice')).textContent).toBe(
      STRINGS_EN['teamEmployee.unpaired'],
    );
  });

  it('without ADD_EDIT_EMPLOYEES there is no pairing, unpairing or asking', async () => {
    render(['VIEW_EMPLOYEES']);
    fireEvent.click(await screen.findByTestId('employee-e1'));
    await screen.findByTestId('employee-pairing');
    expect(screen.queryByTestId('employee-pair')).toBeNull();
    expect(screen.queryByTestId('employee-unpair')).toBeNull();
    expect(screen.queryByTestId('employee-ask-details')).toBeNull();
  });
});
