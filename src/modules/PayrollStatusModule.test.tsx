/**
 * Payroll status: the months with their state, pay questions on top (opening one marks it read),
 * a draft month's days not marked, and amounts only with VIEW_SALARIES.
 *
 * **Validates: Requirements team-app-manager R11**
 */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RUN_DETAIL, teamHarness, teamState } from '../../test-support/team-harness';
import { renderThemed } from '../../test-support/render';
import { STRINGS_EN } from '../i18n';
import { formatInr } from '../pay/money';
import { paidLine, PayrollStatusModule } from './PayrollStatusModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

function render(permissions?: string[]) {
  const h = teamHarness();
  renderThemed(
    <PayrollStatusModule
      deps={h.deps}
      shell={h.shell}
      state={teamState(permissions)}
      onBack={vi.fn()}
    />,
  );
  return h;
}

describe('PayrollStatusModule', () => {
  it('paidLine counts the paid lines', () => {
    expect(paidLine(RUN_DETAIL)).toBe('1 of 2 paid');
    expect(paidLine({ ...RUN_DETAIL, lines: [] })).toBeNull();
  });

  it('shows the months and the pay questions; opening a question marks it read', async () => {
    const h = render();
    expect((await screen.findByTestId('payroll-run-r12')).textContent).toContain(
      STRINGS_EN['payrollStatus.draft'],
    );
    expect(screen.getByTestId('payroll-run-r11').textContent).toContain(formatInr(35100));
    fireEvent.click(screen.getByTestId('payroll-question-q1'));
    await waitFor(() => expect(h.account.markRead).toHaveBeenCalledWith('q1'));
  });

  it('a draft month lists who still has days not marked', async () => {
    render();
    fireEvent.click(await screen.findByTestId('payroll-run-r12'));
    expect((await screen.findByTestId('payroll-month-unmarked')).textContent).toContain(
      'Asha Devi',
    );
  });

  it('a finalised month shows who is paid; no amounts without VIEW_SALARIES', async () => {
    render(['RUN_PAYROLL']);
    expect(screen.queryByText(formatInr(35100), { exact: false })).toBeNull();
    fireEvent.click(await screen.findByTestId('payroll-run-r11'));
    const lines = await screen.findByTestId('payroll-month-lines');
    expect(lines.textContent).toContain(STRINGS_EN['teamPayroll.paid']);
    expect(lines.textContent).not.toContain('₹');
  });
});
