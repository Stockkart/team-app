/**
 * The Notices module (team-app-requests-notices R3.3): the worker's notices, an important unread
 * one first, unread marked New; opening one shows the text and marks it read once; placeholders
 * while loading, the empty and not-reachable lines; the "N unread" line and the shared count Home's
 * badge reads, lowered the moment a notice is opened.
 *
 * **Validates: Requirements R3.3; team-app-ux U1, U2; team-app-fixes R3**
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WorkerNoticeResponse } from '@stockkart/attendance-protocol';

import { renderThemed } from '../../test-support/render';
import { NotReachable } from '../api/transport';
import type { AppDeps } from '../app/deps';
import type { ShellActions } from '../app/useAppState';
import { t } from '../i18n';
import { UnreadNotices } from '../state/UnreadNotices';
import { noticeLine, noticeOrder, NoticesModule, sentAtText } from './NoticesModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

function notice(id: string, extra: Partial<WorkerNoticeResponse> = {}): WorkerNoticeResponse {
  return {
    id,
    title: `Notice ${id}`,
    body: `Text of ${id}`,
    important: false,
    sentByName: 'Ravi Sharma',
    createdAt: '2026-12-03T05:30:00Z',
    read: false,
    ...extra,
  };
}

function harness(answer: WorkerNoticeResponse[] | Error | Promise<WorkerNoticeResponse[]>) {
  const account = {
    notices: vi.fn(async () => {
      if (answer instanceof Error) {
        throw answer;
      }
      return answer;
    }),
    readNotice: vi.fn(async () => ({ read: true })),
  };
  const shell: ShellActions = {
    refresh: vi.fn(async () => undefined),
    apply: vi.fn(async () => undefined),
    handleError: vi.fn(() => false),
    confirm: vi.fn(async () => true),
  };
  const onBack = vi.fn();
  const unreadNotices = new UnreadNotices();
  renderThemed(
    <NoticesModule
      deps={{ account, unreadNotices } as unknown as AppDeps}
      shell={shell}
      onBack={onBack}
    />,
  );
  return { account, shell, onBack, unreadNotices };
}

describe('helpers', () => {
  it('puts important unread notices first and keeps the newest-first order otherwise', () => {
    const list = [
      notice('a'),
      notice('b', { important: true, read: true }),
      notice('c', { important: true }),
      notice('d'),
    ];
    expect(noticeOrder(list).map((n) => n.id)).toEqual(['c', 'a', 'b', 'd']);
  });

  it('says who sent it and when, in Indian time', () => {
    expect(sentAtText('2026-12-03T05:30:00Z')).toBe('Thu, 3 Dec 2026 · 11:00');
    expect(noticeLine(notice('a'))).toBe('From Ravi Sharma · Thu, 3 Dec 2026 · 11:00');
    expect(noticeLine(notice('a', { sentByName: null }))).toBe('Thu, 3 Dec 2026 · 11:00');
  });
});

describe('NoticesModule', () => {
  it('pulses placeholders until the list arrives, then marks unread and important ones', async () => {
    let resolve: (v: WorkerNoticeResponse[]) => void = () => undefined;
    const h = harness(new Promise<WorkerNoticeResponse[]>((r) => (resolve = r)));
    expect(screen.getByTestId('notices-loading')).toBeTruthy();
    expect(screen.queryByTestId('notices-empty')).toBeNull();
    fireEvent.click(screen.getByTestId('notices-back'));
    expect(h.onBack).toHaveBeenCalledTimes(1);

    resolve([notice('n1'), notice('n2', { important: true }), notice('n3', { read: true })]);
    const list = await screen.findByTestId('notices-list');
    expect(screen.queryByTestId('notices-loading')).toBeNull();
    const rows = within(list).getAllByRole('button');
    expect(rows.map((r) => r.getAttribute('data-testid'))).toEqual([
      'notice-n2',
      'notice-n1',
      'notice-n3',
    ]);
    expect(within(screen.getByTestId('notice-n2')).getByText(t('notices.important'))).toBeTruthy();
    expect(within(screen.getByTestId('notice-n1')).getByText(t('notices.new'))).toBeTruthy();
    expect(within(screen.getByTestId('notice-n3')).queryByText(t('notices.new'))).toBeNull();
  });

  it('opens a notice, marks it read once, and goes back to the list', async () => {
    const h = harness([notice('n1', { body: 'Closed on Sunday for the festival.' })]);
    fireEvent.click(await screen.findByTestId('notice-n1'));

    expect(screen.getByTestId('notice-title').textContent).toBe('Notice n1');
    expect(screen.getByTestId('notice-body').textContent).toBe(
      'Closed on Sunday for the festival.',
    );
    await waitFor(() => expect(h.account.readNotice).toHaveBeenCalledWith('n1'));

    fireEvent.click(screen.getByTestId('notice-back'));
    expect(within(await screen.findByTestId('notice-n1')).queryByText(t('notices.new'))).toBeNull();
    fireEvent.click(screen.getByTestId('notice-n1'));
    expect(h.account.readNotice).toHaveBeenCalledTimes(1);
  });

  it('says so when there are none, or when Stockkart cannot be reached', async () => {
    harness([]);
    expect(await screen.findByTestId('notices-empty')).toBeTruthy();
    cleanup();

    harness(new NotReachable('CONNECTION'));
    expect(await screen.findByTestId('notices-error')).toBeTruthy();
    expect(screen.queryByTestId('notices-loading')).toBeNull();
  });

  it('says how many are unread and lowers that count, and the one Home reads, the moment a notice is opened (team-app-fixes R3)', async () => {
    const h = harness([notice('n1'), notice('n2'), notice('n3', { read: true })]);
    expect((await screen.findByTestId('notices-unread')).textContent).toBe('2 unread');
    expect(h.unreadNotices.get()).toBe(2);

    fireEvent.click(screen.getByTestId('notice-n1'));
    // At once, before the server has answered the read call.
    expect(h.unreadNotices.get()).toBe(1);
    fireEvent.click(screen.getByTestId('notice-back'));
    expect((await screen.findByTestId('notices-unread')).textContent).toBe('1 unread');

    fireEvent.click(screen.getByTestId('notice-n2'));
    expect(h.unreadNotices.get()).toBe(0);
    fireEvent.click(screen.getByTestId('notice-back'));
    await screen.findByTestId('notices-list');
    expect(screen.queryByTestId('notices-unread')).toBeNull();
  });
});
