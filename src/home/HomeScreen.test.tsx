import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { HrNotificationType } from '@stockkart/attendance-protocol';

import { gradientOf } from '../../test-support/expo-linear-gradient';
import { harness, PROFILE, type Harness } from '../../test-support/join-harness';
import { styleOf } from '../../test-support/react-native-dom';
import { renderThemed, SCHEMES } from '../../test-support/render';
import { radiusNameOf, tokenNameOf } from '../../test-support/tokens';
import { STRINGS_EN, t } from '../i18n';
import type { CachedNotification } from '../state/NotificationsCache';
import type { StoredWorkerState } from '../state/authStore';
import { TOKENS, type ColorScheme } from '../theme';
import { HOME_AVATAR_SIZE, pairs, todayLine, WorkerHomeScreen } from './HomeScreen';

const INSETS = vi.hoisted(() => ({ top: 24, bottom: 0, left: 0, right: 0 }));
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => INSETS,
}));
// `useFocusEffect` runs its effect on mount like the real hook; `refocus()` runs it again, as when
// the worker comes back to Home.
const FOCUS = vi.hoisted(() => ({ effects: new Set<() => void>() }));
vi.mock('@react-navigation/native', async () => {
  const { useEffect } = await import('react');
  return {
    useFocusEffect: (effect: () => void) => {
      useEffect(() => {
        FOCUS.effects.add(effect);
        effect();
        return () => {
          FOCUS.effects.delete(effect);
        };
      }, [effect]);
    },
  };
});

function refocus() {
  act(() => {
    for (const effect of FOCUS.effects) effect();
  });
}

afterEach(cleanup);

// 2025-05-12 14:30 IST.
const NOW = Date.UTC(2025, 4, 12, 9, 0, 0);

const ACTIVE: StoredWorkerState = {
  state: 'ACTIVE',
  shop: { shopId: 's1', shopName: 'Sri Ganesh Stores' },
  employee: {
    employeeId: 'e1',
    code: 'EMP-015',
    name: 'Priya Sharma',
    joinDate: '2025-05-12',
    status: 'ACTIVE',
  },
  modules: ['ATTENDANCE', 'HISTORY', 'PROFILE'],
  pairing: { state: 'NOT_PAIRED' },
  today: { date: '2025-05-12', in: '09:12', out: null, nextDirection: 'OUT' },
};

function notification(
  id: string,
  text: string,
  type: HrNotificationType,
): CachedNotification & { type: HrNotificationType } {
  return { id, text, type, createdAt: '2025-05-12T08:00:00Z', read: false };
}

function renderHome(
  h: Harness,
  options: {
    state?: StoredWorkerState;
    offline?: boolean;
    now?: number;
    scheme?: ColorScheme;
  } = {},
) {
  const onOpenModule = vi.fn();
  const onOpenNotifications = vi.fn();
  const onPunch = vi.fn();
  const view = renderThemed(
    <WorkerHomeScreen
      deps={h.deps}
      shell={h.shell}
      state={options.state ?? ACTIVE}
      profile={PROFILE}
      offline={options.offline ?? false}
      onOpenModule={onOpenModule}
      onPunch={onPunch}
      onOpenNotifications={onOpenNotifications}
      now={() => options.now ?? NOW}
    />,
    options.scheme,
  );
  return { ...view, onOpenModule, onPunch, onOpenNotifications };
}

describe('WorkerHomeScreen (R6.4–R6.7)', () => {
  it('greets by the IST hour and first name, and shows the shop and today\u2019s date (Asia/Kolkata) in the header (R12.16)', () => {
    renderHome(harness());
    // 14:30 IST: the afternoon greeting, the first name only.
    expect(screen.getByTestId('home-greeting').textContent).toBe('Good afternoon, Priya');
    expect(screen.getByRole('heading', { name: 'Good afternoon, Priya' })).toBeTruthy();
    expect(screen.getByTestId('home-shop').textContent).toBe('Sri Ganesh Stores');
    expect(screen.getByTestId('home-date').textContent).toBe('Mon, 12 May 2025');
    expect(screen.getByRole('image', { name: 'Priya Sharma' })).toBeTruthy();
    expect(screen.queryByTestId('home-offline')).toBeNull();
  });

  it('the greeting follows the hour: morning before 12, evening from 17 (R12.16)', () => {
    // 2025-05-12 09:00 IST.
    renderHome(harness(), { now: Date.UTC(2025, 4, 12, 3, 30, 0) });
    expect(screen.getByTestId('home-greeting').textContent).toBe('Good morning, Priya');
    cleanup();
    // 2025-05-12 19:00 IST.
    renderHome(harness(), { now: Date.UTC(2025, 4, 12, 13, 30, 0) });
    expect(screen.getByTestId('home-greeting').textContent).toBe('Good evening, Priya');
  });

  it.each(SCHEMES)(
    'in %s: the header is a brandSoft → accentSoft GradientHeader flush with the status bar, the avatar 56 dp onSoft, the texts textPrimary / textSecondary',
    (scheme) => {
      const tokens = TOKENS[scheme];
      renderHome(harness(), { scheme });
      const band = screen.getByTestId('home-header');
      const [from, to] = gradientOf(band)?.colors ?? [];
      expect(tokenNameOf(tokens, from)).toContain('brandSoft');
      expect(tokenNameOf(tokens, to)).toContain('accentSoft');
      // Flush with the status bar: the band carries the inset plus its own 24 dp padding, and the
      // body under it keeps only the 16 dp screen padding.
      expect(styleOf(band).paddingTop).toBe(INSETS.top + tokens.space.lg);
      expect(radiusNameOf(tokens, styleOf(band).borderBottomLeftRadius)).toContain('card');
      expect(styleOf(screen.getByTestId('screen-home-body')).paddingTop).toBe(16);
      expect(band.contains(screen.getByTestId('home-greeting'))).toBe(true);

      const avatar = screen.getByTestId('home-avatar');
      expect(styleOf(avatar)).toMatchObject({ width: HOME_AVATAR_SIZE, height: HOME_AVATAR_SIZE });
      expect(HOME_AVATAR_SIZE).toBe(56);
      expect(tokenNameOf(tokens, styleOf(avatar).backgroundColor)).toContain('brandSoft');
      const initial = avatar.querySelector('span') as Element;
      expect(tokenNameOf(tokens, styleOf(initial).color)).toContain('brand');

      expect(tokenNameOf(tokens, styleOf(screen.getByTestId('home-greeting')).color)).toContain(
        'textPrimary',
      );
      expect(tokenNameOf(tokens, styleOf(screen.getByTestId('home-shop')).color)).toContain(
        'textSecondary',
      );
      // The date sits on the gradient, so it is textSecondary, never textMuted (R12.4).
      expect(tokenNameOf(tokens, styleOf(screen.getByTestId('home-date')).color)).toContain(
        'textSecondary',
      );
      expect(
        tokenNameOf(tokens, styleOf(screen.getByTestId('screen-home')).backgroundColor),
      ).toContain('bgCanvas');
    },
  );

  it('tints each tile\u2019s icon circle by module: Attendance brandSoft, History successSoft, Profile accent, unknown warningSoft (R12.15)', () => {
    const tokens = TOKENS.light;
    renderHome(harness(), { state: { ...ACTIVE, modules: [...ACTIVE.modules, 'PAYSLIPS'] } });
    const circleOf = (testID: string) =>
      tokenNameOf(
        tokens,
        styleOf(screen.getByTestId(testID).firstElementChild as Element).backgroundColor,
      );
    expect(circleOf('home-module-attendance')).toContain('brandSoft');
    expect(circleOf('home-module-history')).toContain('successSoft');
    expect(circleOf('home-module-profile')).toContain('accent');
    expect(circleOf('home-module-update-payslips')).toContain('warningSoft');
  });

  it('draws one tile per server module in server order, Attendance first with today\u2019s line, and opens the module on tap', () => {
    const { onOpenModule } = renderHome(harness());
    const grid = screen.getByTestId('home-grid');
    const tiles = Array.from(grid.querySelectorAll('[data-testid^="home-module-"]')).filter(
      (el) => !el.getAttribute('data-testid')?.endsWith('-status'),
    );
    expect(tiles.map((el) => el.getAttribute('data-testid'))).toEqual([
      'home-module-attendance',
      'home-module-history',
      'home-module-profile',
    ]);
    expect(screen.getByTestId('home-module-attendance-status').textContent).toBe(
      'Checked in 09:12',
    );
    expect(screen.queryByTestId('home-module-history-status')).toBeNull();

    fireEvent.click(screen.getByTestId('home-module-attendance'));
    fireEvent.click(screen.getByTestId('home-module-history'));
    fireEvent.click(screen.getByTestId('home-module-profile'));
    expect(onOpenModule.mock.calls.map(([key]) => key)).toEqual([
      'ATTENDANCE',
      'HISTORY',
      'PROFILE',
    ]);
  });

  it('shows exactly the server list: a shorter list, a different order, no tile the server did not send', () => {
    renderHome(harness(), { state: { ...ACTIVE, modules: ['PROFILE', 'ATTENDANCE'] } });
    const grid = screen.getByTestId('home-grid');
    const tiles = Array.from(grid.querySelectorAll('[data-testid^="home-module-"]')).filter(
      (el) => !el.getAttribute('data-testid')?.endsWith('-status'),
    );
    // The large tile is drawn first whatever its position; the half tiles keep server order.
    expect(tiles.map((el) => el.getAttribute('data-testid'))).toEqual([
      'home-module-attendance',
      'home-module-profile',
    ]);
    expect(screen.queryByTestId('home-module-history')).toBeNull();
  });

  it('a module this version does not know is the update tile: tapping says so and never navigates (R6.6)', () => {
    const { onOpenModule } = renderHome(harness(), {
      state: { ...ACTIVE, modules: ['ATTENDANCE', 'PAYSLIPS'] },
    });
    const tile = screen.getByTestId('home-module-update-payslips');
    expect(screen.queryByTestId('home-module-update-payslips-status')).toBeNull();
    fireEvent.click(tile);
    expect(screen.getByTestId('home-module-update-payslips-status').textContent).toBe(
      STRINGS_EN['module.updateApp'],
    );
    expect(onOpenModule).not.toHaveBeenCalled();
  });

  it('the status line follows `today`: both times, none, or a stale day (R6.5, R6.7)', () => {
    expect(
      todayLine(
        { today: { date: '2025-05-12', in: '09:12', out: '18:05', nextDirection: 'IN' } },
        NOW,
      ),
    ).toBe('Checked in 09:12 · out 18:05');
    // Checked in again after a check-out: the open session, as on the check-in screen.
    expect(
      todayLine(
        {
          today: {
            date: '2025-05-12',
            in: '09:02',
            out: '13:01',
            nextDirection: 'OUT',
            sessions: [
              { in: '09:02', out: '13:01' },
              { in: '13:48', out: null },
            ],
          },
        },
        NOW,
      ),
    ).toBe('In since 13:48');
    expect(todayLine({ today: undefined }, NOW)).toBe(STRINGS_EN['home.notCheckedIn']);
    // Stored yesterday, opened today without network: yesterday's times are not today's.
    expect(
      todayLine(
        { today: { date: '2025-05-11', in: '09:12', out: null, nextDirection: 'OUT' } },
        NOW,
      ),
    ).toBe(STRINGS_EN['home.notCheckedIn']);
  });

  // employee-shifts S6.7: a night shift's day is still today on the next morning, until its cutoff
  it('the status line keeps a night shift on its work date until the morning cutoff', () => {
    const night = {
      today: { date: '2025-05-11', in: '22:05', out: null, nextDirection: 'OUT' as const },
      nightDays: [{ date: '2025-05-11', nextMorningBefore: '14:00' }],
    };
    const at = (time: string) => Date.parse(`2025-05-12T${time}:00+05:30`);
    expect(todayLine(night, at('02:00'))).toBe('Checked in 22:05');
    expect(todayLine(night, at('13:59'))).toBe('Checked in 22:05');
    expect(todayLine(night, at('14:00'))).toBe(STRINGS_EN['home.notCheckedIn']);
    // an older server sends no nightDays: the phone's date decides, as before
    expect(todayLine({ today: night.today }, at('02:00'))).toBe(STRINGS_EN['home.notCheckedIn']);
    // a cutoff only reaches one morning
    expect(todayLine(night, Date.parse('2025-05-13T02:00:00+05:30'))).toBe(
      STRINGS_EN['home.notCheckedIn'],
    );
  });

  it('the Attendance card shows both times and one button for the next punch', () => {
    const { onPunch, onOpenModule } = renderHome(harness());
    expect(screen.getByLabelText('Check in. 09:12')).toBeTruthy();
    expect(screen.getByLabelText('Check out. Not yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check out' }));
    expect(onPunch).toHaveBeenCalledWith('OUT');
    expect(onOpenModule).not.toHaveBeenCalled();
    cleanup();

    const done = { date: '2025-05-12', in: '09:12', out: '18:05', nextDirection: 'IN' as const };
    const out = renderHome(harness(), { state: { ...ACTIVE, today: done } });
    expect(screen.getByLabelText('Check out. 18:05')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Check in' }));
    expect(out.onPunch).toHaveBeenCalledWith('IN');
    cleanup();

    // Yesterday's stored state: no times, and the button checks in.
    renderHome(harness(), { state: { ...ACTIVE, today: { ...done, date: '2025-05-11' } } });
    expect(screen.getByLabelText('Check in. Not yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Check in' })).toBeTruthy();
  });

  it('offline: works from the stored state and says the server was not reached', () => {
    renderHome(harness(), { offline: true });
    expect(screen.getByTestId('home-offline').textContent).toBe(STRINGS_EN['common.notReachable']);
    expect(screen.getByTestId('home-module-attendance')).toBeTruthy();
  });

  it('lists no notification on Home itself: unread ones are only behind the bell (owner, Dec 2026)', async () => {
    const rows = [
      notification('n1', 'Your leave was approved', 'LEAVE_APPROVED'),
      notification('n2', 'Notice: Shop closed on Sunday', 'NOTICE'),
    ];
    const h = harness({ unread: rows });
    h.account.notifications.mockResolvedValue({ items: rows, unread: rows.length });
    renderHome(h);
    expect(await screen.findByRole('button', { name: 'Notifications, 2 unread' })).toBeTruthy();
    expect(screen.queryByTestId('home-banners')).toBeNull();
    expect(screen.queryByText('Your leave was approved')).toBeNull();
    expect(screen.queryByText('Notice: Shop closed on Sunday')).toBeNull();
    expect(h.account.markRead).not.toHaveBeenCalled();
  });

  it('the bell sits in the header band with a red unread count and opens Notifications (team-app-fixes R2.1)', async () => {
    const rows = [
      notification('n1', 'Your payslip is ready', 'PAYSLIP_READY'),
      notification('n2', 'Notice: Shop closed on Sunday', 'NOTICE'),
      {
        ...notification('n3', 'Sri Ganesh Stores accepted you', 'JOIN_REQUEST_APPROVED'),
        read: true,
      },
    ];
    const h = harness({ unread: rows });
    h.account.notifications.mockResolvedValue({ items: rows, unread: 2 });
    const { onOpenNotifications } = renderHome(h);
    const bell = await screen.findByRole('button', { name: 'Notifications, 2 unread' });
    expect(screen.getByTestId('home-header').contains(bell)).toBe(true);
    const badge = screen.getByTestId('home-bell-badge');
    expect(badge.textContent).toBe('2');
    expect(tokenNameOf(TOKENS.light, styleOf(badge).backgroundColor)).toContain('danger');
    fireEvent.click(bell);
    expect(onOpenNotifications).toHaveBeenCalledTimes(1);
  });

  it('the bell has no badge at 0 and says "9+" above 9 (team-app-fixes R2.1)', async () => {
    const h = harness();
    renderHome(h);
    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeTruthy();
    expect(screen.queryByTestId('home-bell-badge')).toBeNull();
    cleanup();

    const many = Array.from({ length: 12 }, (_, i) =>
      notification(`n${i}`, `Notice ${i}`, 'NOTICE'),
    );
    const h2 = harness({ unread: many });
    h2.account.notifications.mockResolvedValue({ items: many, unread: 12 });
    renderHome(h2);
    expect((await screen.findByTestId('home-bell-badge')).textContent).toBe('9+');
    expect(screen.getByRole('button', { name: 'Notifications, 12 unread' })).toBeTruthy();
  });

  it('the count is read again each time Home is shown again (team-app-fixes R2.4)', async () => {
    const rows = [notification('n1', 'Your payslip is ready', 'PAYSLIP_READY')];
    const h = harness({ unread: rows });
    h.account.notifications.mockResolvedValue({ items: rows, unread: 1 });
    renderHome(h);
    expect((await screen.findByTestId('home-bell-badge')).textContent).toBe('1');
    expect(h.account.notifications).toHaveBeenCalledTimes(1);

    // Marked read elsewhere (the Notifications list): back on Home the server says 0.
    h.account.notifications.mockResolvedValue({ items: [{ ...rows[0], read: true }], unread: 0 });
    refocus();
    await waitFor(() => expect(screen.queryByTestId('home-bell-badge')).toBeNull());
    expect(h.account.notifications).toHaveBeenCalledTimes(2);
  });

  it('the Notices tile carries the unread notices; opening one elsewhere lowers it at once (team-app-fixes R3)', async () => {
    const h = harness();
    const notice = (id: string, read: boolean) => ({
      id,
      title: `Notice ${id}`,
      body: 'Text',
      important: false,
      createdAt: '2025-05-12T05:30:00Z',
      read,
    });
    h.account.notices.mockResolvedValue([
      notice('a', false),
      notice('b', false),
      notice('c', true),
    ]);
    renderHome(h, { state: { ...ACTIVE, modules: ['ATTENDANCE', 'NOTICES'] } });
    const badge = await screen.findByTestId('home-module-notices-badge');
    expect(badge.textContent).toBe('2');
    expect(screen.getByTestId('home-module-notices').getAttribute('aria-label')).toBe(
      'Notices. 2 unread',
    );
    // The Notices screen opened one: the same store, lowered at once.
    act(() => h.unreadNotices.setFrom([notice('a', true), notice('b', false)]));
    expect(screen.getByTestId('home-module-notices-badge').textContent).toBe('1');
    act(() => h.unreadNotices.set(0));
    expect(screen.queryByTestId('home-module-notices-badge')).toBeNull();
  });

  it('takes the Notices count from the state when the server sends it, without the list (R12.1)', async () => {
    const h = harness();
    renderHome(h, {
      state: { ...ACTIVE, modules: ['ATTENDANCE', 'NOTICES'], unreadNotices: 3 },
    });
    expect((await screen.findByTestId('home-module-notices-badge')).textContent).toBe('3');
    refocus();
    expect(h.account.notices).not.toHaveBeenCalled();
  });

  it('does not read notices when the shop has no Notices module, or offline', async () => {
    const h = harness();
    renderHome(h);
    await screen.findByTestId('home-module-attendance');
    expect(h.account.notices).not.toHaveBeenCalled();
    cleanup();
    renderHome(h, { state: { ...ACTIVE, modules: ['NOTICES'] }, offline: true });
    await screen.findByTestId('home-module-notices');
    expect(h.account.notices).not.toHaveBeenCalled();
  });

  it('has no primary button: the Attendance tile is the primary action (R6.4, R12.5)', () => {
    renderHome(harness());
    expect(screen.queryByTestId('screen-home-footer')).toBeNull();
    expect(screen.getByText(t('module.attendance'))).toBeTruthy();
  });
});

describe('pairs', () => {
  it('groups two to a row and leaves an odd one alone', () => {
    expect(pairs([])).toEqual([]);
    expect(pairs([1])).toEqual([[1]]);
    expect(pairs([1, 2, 3])).toEqual([[1, 2], [3]]);
    expect(pairs([1, 2, 3, 4])).toEqual([
      [1, 2],
      [3, 4],
    ]);
  });
});

describe('Team tiles (team-app-manager R1.4, R1.5, R6.4)', () => {
  const TEAM = {
    shopId: 's1',
    shopName: 'Fix Test Store',
    permissions: ['APPROVE_LEAVE', 'VIEW_ATTENDANCE'],
    modules: ['APPROVALS', 'TEAM_TODAY', 'DOCUMENTS'],
    counts: { approvals: 4 },
  };

  it('an owner with no employee record sees the Team tiles only, the shop from the Team section, and no headings', () => {
    const { onOpenModule } = renderHome(harness(), {
      state: { state: 'STAFF_NO_EMPLOYEE', modules: [], team: TEAM },
    });
    expect(screen.getByTestId('home-shop').textContent).toBe('Fix Test Store');
    expect(screen.getByTestId('home-team-approvals')).toBeTruthy();
    expect(screen.getByTestId('home-team-team_today')).toBeTruthy();
    expect(screen.getByTestId('home-team-update-documents')).toBeTruthy();
    expect(screen.queryByText(STRINGS_EN['home.teamHeading'])).toBeNull();
    expect(screen.queryByTestId('home-module-attendance')).toBeNull();
    fireEvent.click(screen.getByTestId('home-team-approvals'));
    expect(onOpenModule).toHaveBeenCalledWith('APPROVALS');
  });

  it('Scan staff card is a wide tile of its own above the half tiles', () => {
    const { onOpenModule } = renderHome(harness(), {
      state: {
        state: 'STAFF_NO_EMPLOYEE',
        modules: [],
        team: { ...TEAM, modules: ['SCAN_CARD', ...TEAM.modules] },
      },
    });
    const tile = screen.getByRole('button', {
      name: 'Scan staff card. For staff without a phone',
    });
    expect(screen.getByTestId('home-team-row-0').contains(tile)).toBe(false);
    fireEvent.click(tile);
    expect(onOpenModule).toHaveBeenCalledWith('SCAN_CARD');
  });

  it('the Approvals tile carries the waiting count', () => {
    renderHome(harness(), { state: { state: 'STAFF_NO_EMPLOYEE', modules: [], team: TEAM } });
    expect(
      screen.getByLabelText(t('team.approvalsWaiting', { count: 4 }), { exact: false }),
    ).toBeTruthy();
  });

  it('a manager who is also an employee sees Team, then Me', () => {
    renderHome(harness(), { state: { ...ACTIVE, team: TEAM } });
    const team = screen.getByTestId('home-team');
    const me = screen.getByTestId('home-grid');
    expect(team.textContent).toContain(STRINGS_EN['home.teamHeading']);
    expect(me.textContent).toContain(STRINGS_EN['home.meHeading']);
    expect(team.compareDocumentPosition(me) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByTestId('home-module-attendance')).toBeTruthy();
  });

  it('an owner with Team tiles only gets the Profile tile, which opens Profile', () => {
    const { onOpenModule } = renderHome(harness(), {
      state: { state: 'STAFF_NO_EMPLOYEE', modules: [], team: TEAM },
    });
    fireEvent.click(screen.getByTestId('home-team-profile'));
    expect(onOpenModule).toHaveBeenCalledWith('PROFILE');
  });

  it('with the worker Profile tile, no second one in the Team block', () => {
    renderHome(harness(), { state: { ...ACTIVE, team: TEAM } });
    expect(screen.queryByTestId('home-team-profile')).toBeNull();
    expect(screen.getByTestId('home-module-profile')).toBeTruthy();
  });

  it('a worker sees no Team block', () => {
    renderHome(harness());
    expect(screen.queryByTestId('home-team')).toBeNull();
  });
});
