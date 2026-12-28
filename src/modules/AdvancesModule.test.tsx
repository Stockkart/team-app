/**
 * Advances: still owed first with what is left, and giving one with the amounts checked.
 *
 * **Validates: Requirements team-app-manager R12**
 */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ADVANCES, teamHarness } from '../../test-support/team-harness';
import { renderThemed } from '../../test-support/render';
import { STRINGS_EN } from '../i18n';
import { advanceOrder, AdvancesModule, rupees } from './AdvancesModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

const NOW = Date.UTC(2026, 11, 27, 10, 0, 0);

function render() {
  const h = teamHarness();
  renderThemed(<AdvancesModule deps={h.deps} shell={h.shell} onBack={vi.fn()} now={() => NOW} />);
  return h;
}

describe('helpers', () => {
  it('orders still owed first and reads rupees', () => {
    expect(advanceOrder(ADVANCES).map((a) => a.id)).toEqual(['v2', 'v1']);
    expect(rupees('1,500')).toBe(1500);
    expect(rupees('₹ 2000')).toBe(2000);
    expect(rupees('12.5')).toBeNull();
    expect(rupees('0')).toBeNull();
  });
});

describe('AdvancesModule', () => {
  it('lists advances, what is left, repaid ones last', async () => {
    render();
    expect((await screen.findByTestId('advance-v2')).textContent).toContain('left');
    expect(screen.getByTestId('advance-v1').textContent).toContain(
      STRINGS_EN['teamAdvances.repaid'],
    );
  });

  it('gives an advance; a monthly cut over the amount is refused before sending', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('advances-give'));
    fireEvent.click(await screen.findByTestId('give-advance-person-e1'));
    fireEvent.change(screen.getByTestId('give-advance-amount-input'), {
      target: { value: '2000' },
    });
    fireEvent.change(screen.getByTestId('give-advance-cut-input'), { target: { value: '3000' } });
    fireEvent.click(screen.getByTestId('give-advance-save'));
    expect((await screen.findByTestId('give-advance-error')).textContent).toBe(
      STRINGS_EN['teamAdvances.badAmounts'],
    );
    fireEvent.change(screen.getByTestId('give-advance-cut-input'), { target: { value: '500' } });
    fireEvent.click(screen.getByTestId('give-advance-method-upi'));
    fireEvent.click(screen.getByTestId('give-advance-save'));
    await waitFor(() =>
      expect(h.account.teamRecordAdvance).toHaveBeenCalledWith({
        employeeId: 'e1',
        date: '2026-12-27',
        amount: 2000,
        monthlyDeduction: 500,
        paidBy: 'UPI',
        note: null,
      }),
    );
    expect((await screen.findByTestId('advances-notice')).textContent).toBe(
      STRINGS_EN['teamAdvances.recorded'],
    );
  });
});
