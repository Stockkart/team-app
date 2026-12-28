/**
 * Send notices: the sent list with read counts, one notice with who read it and withdraw, and a
 * new notice to everyone or to chosen people.
 *
 * **Validates: Requirements team-app-manager R10**
 */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { teamHarness } from '../../test-support/team-harness';
import { renderThemed } from '../../test-support/render';
import { STRINGS_EN } from '../i18n';
import { SendNoticesModule } from './SendNoticesModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

function render() {
  const h = teamHarness();
  renderThemed(<SendNoticesModule deps={h.deps} shell={h.shell} onBack={vi.fn()} />);
  return h;
}

describe('SendNoticesModule', () => {
  it('lists sent notices with how many read them, and opens one with who read it', async () => {
    render();
    expect((await screen.findByTestId('sent-notice-n1')).textContent).toContain('1 of 2 read');
    fireEvent.click(screen.getByTestId('sent-notice-n1'));
    const who = await screen.findByTestId('sent-notice-recipients');
    expect(who.textContent).toContain(STRINGS_EN['teamNotices.read']);
    expect(who.textContent).toContain(STRINGS_EN['teamNotices.notRead']);
  });

  it('withdraws after a confirm', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('sent-notice-n1'));
    fireEvent.click(await screen.findByTestId('sent-notice-withdraw'));
    fireEvent.click(await screen.findByTestId('sent-notice-withdraw-sheet-confirm'));
    await waitFor(() => expect(h.account.teamWithdrawNotice).toHaveBeenCalledWith('n1'));
  });

  it('sends to chosen people only after someone is picked', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('send-notices-new'));
    fireEvent.change(screen.getByTestId('new-notice-title-input'), {
      target: { value: 'Diwali bonus' },
    });
    fireEvent.change(screen.getByTestId('new-notice-body-input'), {
      target: { value: 'Paid with October salary.' },
    });
    fireEvent.click(screen.getByTestId('new-notice-audience-chosen'));
    fireEvent.click(screen.getByTestId('new-notice-send'));
    expect((await screen.findByTestId('new-notice-error')).textContent).toBe(
      STRINGS_EN['teamNotices.needPeople'],
    );
    fireEvent.click(await screen.findByTestId('new-notice-person-e2'));
    fireEvent.click(screen.getByTestId('new-notice-send'));
    await waitFor(() =>
      expect(h.account.teamSendNotice).toHaveBeenCalledWith({
        title: 'Diwali bonus',
        body: 'Paid with October salary.',
        important: false,
        audience: 'CHOSEN',
        employeeIds: ['e2'],
      }),
    );
    expect((await screen.findByTestId('send-notices-notice')).textContent).toBe(
      STRINGS_EN['teamNotices.sent'],
    );
  });

  it('needs a title and text', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('send-notices-new'));
    fireEvent.click(screen.getByTestId('new-notice-send'));
    expect((await screen.findByTestId('new-notice-error')).textContent).toBe(
      STRINGS_EN['teamNotices.needText'],
    );
    expect(h.account.teamSendNotice).not.toHaveBeenCalled();
  });
});
