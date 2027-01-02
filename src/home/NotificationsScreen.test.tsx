/**
 * Notifications, opened from Home's bell: placeholders until the first answer, then every row
 * newest first with a dot on the unread ones; a tap marks the row read and opens what it is
 * about; Mark all read; the empty line only after loading; the top bar's back arrow.
 *
 * **Validates: Requirements team-app-fixes R2.2, R2.3**
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WorkerNotificationsResponse } from '@stockkart/attendance-protocol';

import { harness, type Harness } from '../../test-support/join-harness';
import { renderThemed } from '../../test-support/render';
import { t } from '../i18n';
import type { CachedNotification } from '../state/NotificationsCache';
import { NotificationsScreen } from './NotificationsScreen';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

function row(id: string, type: string, createdAt: string, read = false): CachedNotification {
  return { id, text: `Text ${id}`, type, createdAt, read };
}

const ROWS = [
  row('n1', 'NOTICE', '2025-05-12T08:00:00Z'),
  row('n2', 'ATTENDANCE_REQUEST_APPROVED', '2025-05-12T09:00:00Z'),
  row('n3', 'JOIN_REQUEST_APPROVED', '2025-05-11T09:00:00Z', true),
];

function renderList(h: Harness) {
  const onBack = vi.fn();
  const onOpenModule = vi.fn();
  const onOpenMarkRequest = vi.fn();
  const onOpenTimesheetDay = vi.fn();
  renderThemed(
    <NotificationsScreen
      deps={h.deps}
      shell={h.shell}
      onBack={onBack}
      onOpenModule={onOpenModule}
      onOpenMarkRequest={onOpenMarkRequest}
      onOpenTimesheetDay={onOpenTimesheetDay}
    />,
  );
  return { onBack, onOpenModule, onOpenMarkRequest, onOpenTimesheetDay };
}

function serverSends(h: Harness, items: CachedNotification[]) {
  h.account.notifications.mockResolvedValue({
    items,
    unread: items.filter((i) => !i.read).length,
  } as WorkerNotificationsResponse);
}

describe('NotificationsScreen', () => {
  it('"your attendance was marked" opens the Timesheet on that day', async () => {
    const h = harness();
    const text = 'Your attendance for Mon, 12 May was marked: Half day, 10:33–14:00';
    serverSends(h, [{ ...row('m1', 'ATTENDANCE_MARKED', '2025-05-12T09:00:00Z'), text }]);
    const { onOpenTimesheetDay, onOpenModule } = renderList(h);
    fireEvent.click(await screen.findByRole('button', { name: new RegExp('10:33') }));
    await waitFor(() => expect(onOpenTimesheetDay).toHaveBeenCalledWith('2025-05-12'));
    expect(onOpenModule).not.toHaveBeenCalled();
  });

  it('pulses placeholders until the server answers, then lists every row newest first with unread marked', async () => {
    const h = harness();
    let answer: (value: WorkerNotificationsResponse) => void = () => undefined;
    h.account.notifications.mockImplementationOnce(
      () => new Promise<WorkerNotificationsResponse>((resolve) => (answer = resolve)),
    );
    const { onBack } = renderList(h);
    expect(await screen.findByTestId('notifications-loading')).toBeTruthy();
    expect(screen.queryByTestId('notifications-empty')).toBeNull();
    fireEvent.click(screen.getByTestId('notifications-back'));
    expect(onBack).toHaveBeenCalledTimes(1);

    answer({ items: ROWS, unread: 2 } as WorkerNotificationsResponse);
    const list = await screen.findByTestId('notifications-list');
    expect(screen.queryByTestId('notifications-loading')).toBeNull();
    expect(
      within(list)
        .getAllByRole('button')
        .map((r) => r.getAttribute('data-testid')),
    ).toEqual(['notification-n2', 'notification-n1', 'notification-n3']);
    expect(screen.getByTestId('notification-n2-dot')).toBeTruthy();
    expect(screen.queryByTestId('notification-n3-dot')).toBeNull();
    expect(screen.getByTestId('notification-n2').getAttribute('aria-label')).toContain(
      t('notifications.unread'),
    );
    expect(screen.getByTestId('notification-n3').getAttribute('aria-label')).not.toContain(
      t('notifications.unread'),
    );
  });

  it('a tap marks the row read and opens what it is about; a row about nothing re-reads the state', async () => {
    const h = harness({ unread: ROWS });
    serverSends(h, ROWS);
    const { onOpenModule, onOpenMarkRequest } = renderList(h);

    fireEvent.click(await screen.findByTestId('notification-n1'));
    await waitFor(() => expect(onOpenModule).toHaveBeenCalledWith('NOTICES'));
    expect(h.account.markRead).toHaveBeenCalledWith('n1');
    expect(screen.queryByTestId('notification-n1-dot')).toBeNull();

    fireEvent.click(screen.getByTestId('notification-n2'));
    await waitFor(() => expect(onOpenMarkRequest).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByTestId('notification-n3'));
    await waitFor(() => expect(h.shell.refresh).toHaveBeenCalledTimes(1));
  });

  it('Mark all read marks every unread row in one call, and then goes away (R2.3, R12.1)', async () => {
    const h = harness({ unread: ROWS });
    serverSends(h, ROWS);
    renderList(h);
    const button = await screen.findByRole('button', { name: t('notifications.markAllRead') });
    serverSends(
      h,
      ROWS.map((r) => ({ ...r, read: true })),
    );
    fireEvent.click(button);
    await waitFor(() => expect(h.account.markAllRead).toHaveBeenCalledTimes(1));
    expect(h.account.markRead).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('notifications-mark-all')).toBeNull());
    expect(screen.queryByTestId('notification-n1-dot')).toBeNull();
    expect(screen.queryByTestId('notification-n2-dot')).toBeNull();
  });

  it('says there are none only after the server answered', async () => {
    const h = harness();
    renderList(h);
    expect(await screen.findByTestId('notifications-empty')).toBeTruthy();
    expect(screen.queryByTestId('notifications-loading')).toBeNull();
    expect(screen.queryByTestId('notifications-mark-all')).toBeNull();
  });
});
