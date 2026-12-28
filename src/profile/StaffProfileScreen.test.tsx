/**
 * Profile for a login with Team tiles only: the worker Profile's look with the name, phone,
 * e-mail, shop and role, Theme, and Log out after a confirm; nothing a staff account has no use
 * for (Edit details, Leave this shop, Remove this phone).
 *
 * **Validates: Requirements team-app-manager (owner log out, 28 Dec 2026)**
 */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { teamState } from '../../test-support/team-harness';
import { renderThemed } from '../../test-support/render';
import type { AppDeps } from '../app/deps';
import type { ShellActions } from '../app/useAppState';
import { STRINGS_EN } from '../i18n';
import { StaffProfileScreen } from './StaffProfileScreen';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

function render() {
  const account = {
    logout: vi.fn(async () => ({ success: true })),
    imageSource: vi.fn(async (photoUrl: string) => ({ uri: photoUrl, headers: {} })),
  };
  const authStore = { clearForLogout: vi.fn(async () => undefined) };
  const shell: ShellActions = {
    refresh: vi.fn(async () => undefined),
    apply: vi.fn(async () => undefined),
    handleError: vi.fn(() => false),
    confirm: vi.fn(async () => true),
  };
  const deps = { account, authStore, appVersion: '0.2.0 (5)' } as unknown as AppDeps;
  renderThemed(
    <StaffProfileScreen
      deps={deps}
      shell={shell}
      state={teamState()}
      profile={{
        userId: 'u9',
        name: 'Fix Owner',
        email: 'owner@fixtest.local',
        phone: '9876500001',
        role: 'OWNER',
      }}
      onBack={vi.fn()}
    />,
  );
  return { account, authStore, shell };
}

describe('StaffProfileScreen', () => {
  it('shows who is signed in, the shop and the role', () => {
    render();
    expect(screen.getByTestId('staff-profile-name').textContent).toBe('Fix Owner');
    expect(screen.getByTestId('staff-profile-phone').textContent).toBe('9876500001');
    expect(screen.getByTestId('staff-profile-fields').textContent).toContain('Fix Test Store');
    expect(screen.getByTestId('staff-profile-fields').textContent).toContain(
      STRINGS_EN['staffRole.owner'],
    );
    expect(screen.queryByText(STRINGS_EN['profile.leaveShop'])).toBeNull();
    expect(screen.queryByText(STRINGS_EN['profile.editDetails'])).toBeNull();
  });

  it('logs out after a confirm, like the worker Profile', async () => {
    const h = render();
    fireEvent.click(screen.getByTestId('staff-profile-log-out'));
    expect(h.account.logout).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByTestId('staff-profile-log-out-sheet-confirm'));
    await waitFor(() => expect(h.account.logout).toHaveBeenCalled());
  });
});
