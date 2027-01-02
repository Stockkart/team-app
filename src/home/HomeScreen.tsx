/**
 * Home (worker-app design "Screen inventory", "Home header"; R6.4–R6.7, R10.1, R12.15, R12.16):
 * the screen a worker with an ACTIVE employee lands on. Top to bottom: the `GradientHeader` band
 * (`brandSoft` → `accentSoft`, flush with the status bar) with the worker's avatar (56 dp, `onSoft`),
 * the greeting by the IST hour with the first name ("Good morning, Priya", `greetingFor`), the shop
 * name and today's date (Asia/Kolkata, from the phone clock) and the bell; the module grid on the
 * canvas. Notifications are listed only behind the bell, never on Home itself (owner, Dec 2026).
 *
 * The grid is derived from the state and nothing else (Property 15): `tilesFor(state.modules)`
 * gives one tile per server entry in server order, so no module the server did not list is ever
 * shown (D10), and a key this version does not know is the "Update the app to use this." tile
 * (R6.6) on a `warningSoft` circle. The Attendance tile is the first and largest and carries
 * today's status inline (`statusLine(state.today)`: "Not checked in" / "Checked in 09:12" /
 * "Checked in 09:12 · out 18:05" / "In since 13:48" when checked in again, R6.5); the other tiles are half width. Each tile's icon circle
 * takes the tint its module registers (`brandSoft`, `successSoft`, `accent`, R12.15). Tapping a
 * module tile asks the navigator for its route (`onOpenModule`); the update tile only reveals its
 * line.
 *
 * Offline (R6.7): the navigator mounts this screen from the last state stored on the phone with
 * `offline` set; the screen says so in one line and otherwise works the same. The status line is
 * only trusted while the day the server computed it is still the work day: on a later day without
 * network it reads "Not checked in" rather than yesterday's times, but a night shift's day stays
 * until its morning cutoff (`nightDays`, employee-shifts S6.7).
 *
 * The band's bell (team-app-fixes R2) opens the Notifications list and carries a red badge with
 * the unread count (`useInbox`); the Notices tile carries the unread notices
 * (`deps.unreadNotices`, R3; set from the state's `unreadNotices`, R12.1). Both are refreshed
 * each time Home is shown again, which is also when the Notifications list or Notices closes
 * (R2.4).
 *
 * The screen imports no Expo module and no navigator: `deps` and `shell` come as props. The
 * status-bar inset is read here (`useSafeAreaInsets`) and handed to the band, which sits above
 * `Screen`'s padded body.
 */
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { ModuleKey, PunchDirection, TeamModuleKey } from '@stockkart/attendance-protocol';

import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
  AttendanceCard,
  Avatar,
  Badge,
  GradientHeader,
  IconButton,
  ModuleTile,
  Screen,
} from '../components';
import { t } from '../i18n';
import { useAvatarSource } from '../join/screenSupport';
import { useInbox } from '../join/useInbox';
import { MODULES, tilesFor, type Tile } from '../modules/registry';
import { teamTilesFor, type TeamTile } from '../modules/teamRegistry';
import { displayDate, kolkataDate } from '../punch/kolkata';
import { isCurrentWorkDay, nightCutoffOf } from '../punch/workDay';
import type { AccountProfile, StoredWorkerState } from '../state/authStore';
import { useTheme } from '../theme';
import type { AppDeps } from '../app/deps';
import type { PresenceControl } from '../presence/expoPresence';
import { greetingFor, kolkataHour } from './greeting';
import { statusLine } from './statusLine';

export interface WorkerHomeScreenProps extends ShellScreenProps {
  /** The `ACTIVE` state (or the last one stored when `offline`, R6.7). */
  state: StoredWorkerState;
  profile: AccountProfile | null;
  /** The server was not reachable: the screen works from `state` and says so. */
  offline: boolean;
  onOpenModule: (key: ModuleKey | TeamModuleKey) => void;
  /** Check in / Check out on the Attendance card: the Attendance screen starts that punch. */
  onPunch: (direction: PunchDirection) => void;
  /** The bell: the Notifications list (team-app-fixes R2.2). */
  onOpenNotifications: () => void;
  /** Phone clock in epoch milliseconds; `Date.now` on the phone. */
  now?: () => number;
}

type AppDepsPresence = Pick<PresenceControl, 'sync' | 'flush'>;

/** The avatar on the band (design "Home header": 56 dp, `onSoft`). */
export const HOME_AVATAR_SIZE = 56;

/** The bell glyph in its 48 dp button. */
const BELL_SIZE = 24;

/**
 * The server's `today` is still the work day at `nowMs` (R6.7): its date is the phone's date, or,
 * for a night shift, the phone is on the next morning before the day's cutoff from `nightDays`
 * (employee-shifts S6.7: at 02:00 after a 22:00 check-in the day is still the 30th). Pure.
 */
export function isTodayCurrent(
  state: Pick<StoredWorkerState, 'today' | 'nightDays'>,
  nowMs: number,
): boolean {
  const date = state.today?.date;
  return isCurrentWorkDay(date, nightCutoffOf(state.nightDays, date), nowMs);
}

/**
 * The Attendance tile's line at `nowMs`: the server's times while its `today` is still the work
 * day ({@link isTodayCurrent}), "Not checked in" otherwise (a stored state read on a later day,
 * R6.7). Pure.
 */
export function todayLine(
  state: Pick<StoredWorkerState, 'today' | 'nightDays'>,
  nowMs: number,
): string {
  return statusLine(isTodayCurrent(state, nowMs) ? state.today : null);
}

export function WorkerHomeScreen({
  deps,
  shell,
  state,
  profile,
  offline,
  onOpenModule,
  onPunch,
  onOpenNotifications,
  now = Date.now,
}: WorkerHomeScreenProps) {
  const { tokens } = useTheme();
  const insets = useSafeAreaInsets();
  const name = profile?.name ?? state.employee?.name ?? '';
  const shopName = state.shop?.shopName ?? state.team?.shopName ?? '';
  const nowMs = now();
  const todayDate = kolkataDate(new Date(nowMs));
  const greeting = greetingFor(kolkataHour(nowMs), name);
  const avatar = useAvatarSource(deps.account, profile?.photoUrl);
  const inbox = useInbox(deps, shell);

  // Away alerts (away-alerts L3.1): start or stop the shop geofence from the state's today, and
  // send any crossings the phone saved; a no-op without a pairing or without Away alerts.
  const today = isTodayCurrent(state, nowMs) ? state.today : undefined;
  const checkedIn = today?.nextDirection === 'OUT';
  useEffect(() => {
    // test harnesses build partial deps; the phone always has both
    const presence: AppDepsPresence | undefined = deps.presence;
    const pairingStore: Pick<AppDeps['pairingStore'], 'load'> | undefined = deps.pairingStore;
    if (offline || !presence || !pairingStore) {
      return;
    }
    void (async () => {
      const record = await pairingStore.load().catch(() => null);
      await presence.sync({ location: record?.location ?? null, checkedIn });
      await presence.flush();
    })();
  }, [deps.presence, deps.pairingStore, offline, checkedIn]);
  const unreadNotices = useUnreadNotices(deps, shell, {
    enabled: !offline && state.modules.includes('NOTICES'),
    fromState: state.unreadNotices,
    answeredAt: state.serverTime,
  });

  // Shown again (back from a module or the Notifications list): fresh counts (R2.4, R3.3). The
  // first focus is the mount, where both have just been read.
  const firstFocus = useRef(true);
  const { sync } = inbox;
  const refreshNotices = unreadNotices.refresh;
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void sync();
      void refreshNotices();
    }, [sync, refreshNotices]),
  );

  const tiles = tilesFor(state.modules);
  const teamTiles = state.team ? teamTilesFor(state.team.modules) : [];
  const approvals = state.team?.counts.approvals ?? 0;
  // Headings only when both blocks show: a manager who is also an employee (team-app-manager D2).
  const headings = teamTiles.length > 0 && tiles.length > 0;
  // Profile (with Log out) is a worker module; a login with Team tiles only gets the same tile,
  // which opens the staff Profile (team-app-manager).
  const renderTeamTile = (tile: TeamTile) =>
    tile.kind === 'module' ? (
      <ModuleTile
        key={tile.key}
        icon={tile.def.icon}
        label={t(tile.def.label)}
        statusLine={tile.def.line ? t(tile.def.line) : undefined}
        size={tile.def.line ? 'large' : 'half'}
        tint={tile.def.tint}
        badge={
          tile.key === 'APPROVALS' && approvals > 0
            ? { count: approvals, label: t('team.approvalsWaiting', { count: approvals }) }
            : undefined
        }
        onPress={() => onOpenModule(tile.key)}
        testID={`home-team-${tile.key.toLowerCase()}`}
      />
    ) : (
      <ModuleTile
        key={tile.key}
        icon="unknown"
        label={tile.key}
        size="half"
        variant="unknown"
        onPress={() => undefined}
        testID={`home-team-update-${tile.key.toLowerCase()}`}
      />
    );
  const large = tiles.filter((tile) => tile.kind === 'module' && tile.def.size === 'large');
  const half = tiles.filter((tile) => !(tile.kind === 'module' && tile.def.size === 'large'));
  const renderTile = (tile: Tile) =>
    tile.key === 'ATTENDANCE' ? (
      <AttendanceCard
        key={tile.key}
        statusLine={todayLine(state, nowMs)}
        checkIn={today?.in}
        checkOut={checkedIn ? null : today?.out}
        direction={checkedIn ? 'OUT' : 'IN'}
        onOpen={() => onOpenModule('ATTENDANCE')}
        onPunch={onPunch}
        testID="home-module-attendance"
      />
    ) : tile.kind === 'module' ? (
      <ModuleTile
        key={tile.key}
        icon={tile.def.icon}
        label={t(tile.def.label)}
        size={tile.def.size}
        tint={tile.def.tint}
        badge={
          tile.key === 'NOTICES' && unreadNotices.count
            ? {
                count: unreadNotices.count,
                label: t('notices.unreadCount', { count: unreadNotices.count }),
              }
            : undefined
        }
        onPress={() => onOpenModule(tile.key)}
        testID={`home-module-${tile.key.toLowerCase()}`}
      />
    ) : (
      <ModuleTile
        key={tile.key}
        icon="unknown"
        label={tile.key}
        size="half"
        variant="unknown"
        onPress={() => undefined}
        testID={`home-module-update-${tile.key.toLowerCase()}`}
      />
    );

  const wideTeamTiles = teamTiles.filter((tile) => tile.kind === 'module' && tile.def.line);
  const teamCells = [
    ...teamTiles
      .filter((tile) => !wideTeamTiles.includes(tile))
      .map((tile) => ({ key: tile.key, element: renderTeamTile(tile) })),
    ...(teamTiles.length > 0 && !state.modules.includes('PROFILE')
      ? [
          {
            key: 'PROFILE',
            element: (
              <ModuleTile
                key="PROFILE"
                icon={MODULES.PROFILE.icon}
                label={t(MODULES.PROFILE.label)}
                size="half"
                tint={MODULES.PROFILE.tint}
                onPress={() => onOpenModule('PROFILE')}
                testID="home-team-profile"
              />
            ),
          },
        ]
      : []),
  ];

  const header = (
    <GradientHeader style={{ paddingTop: insets.top + tokens.space.lg }} testID="home-header">
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Avatar
          uri={avatar?.uri}
          headers={avatar?.headers}
          name={name}
          size={HOME_AVATAR_SIZE}
          variant="onSoft"
          testID="home-avatar"
        />
        <View style={{ marginLeft: tokens.space.md, flex: 1 }}>
          <AppText
            variant="title"
            color="textPrimary"
            accessibilityRole="header"
            testID="home-greeting"
          >
            {greeting}
          </AppText>
          <AppText color="textSecondary" testID="home-shop">
            {shopName}
          </AppText>
          <AppText variant="secondary" color="textSecondary" testID="home-date">
            {displayDate(todayDate)}
          </AppText>
        </View>
        <View style={{ marginLeft: tokens.space.sm }}>
          <IconButton
            icon="bell"
            label={
              inbox.unread > 0
                ? t('home.notificationsUnread', { count: inbox.unread })
                : t('home.notifications')
            }
            onPress={onOpenNotifications}
            size={BELL_SIZE}
            testID="home-bell"
          >
            <View style={{ position: 'absolute', top: 0, right: 0 }}>
              <Badge count={inbox.unread} testID="home-bell-badge" />
            </View>
          </IconButton>
        </View>
      </View>
    </GradientHeader>
  );

  return (
    <Screen scroll header={header} testID="screen-home">
      {offline ? (
        <AppText
          variant="secondary"
          color="warning"
          accessibilityLiveRegion="polite"
          style={{ marginBottom: tokens.space.md }}
          testID="home-offline"
        >
          {t('common.notReachable')}
        </AppText>
      ) : null}

      {teamTiles.length > 0 ? (
        <View style={{ marginTop: tokens.space.sm }} testID="home-team">
          {headings ? <SectionHeading text={t('home.teamHeading')} /> : null}
          {wideTeamTiles.map((tile) => (
            <View key={tile.key} style={{ marginBottom: tokens.space.sm }}>
              {renderTeamTile(tile)}
            </View>
          ))}
          {pairs(teamCells).map((row, index) => (
            <View
              key={row.map((cell) => cell.key).join('|')}
              style={{ flexDirection: 'row', gap: tokens.space.sm, marginBottom: tokens.space.sm }}
              testID={`home-team-row-${index}`}
            >
              {row.map((cell) => cell.element)}
              {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
            </View>
          ))}
        </View>
      ) : null}

      <View style={{ marginTop: tokens.space.sm }} testID="home-grid">
        {headings ? <SectionHeading text={t('home.meHeading')} /> : null}
        {large.map((tile) => (
          <View key={tile.key} style={{ marginBottom: tokens.space.sm }}>
            {renderTile(tile)}
          </View>
        ))}
        {pairs(half).map((row, index) => (
          <View
            key={row.map((tile) => tile.key).join('|')}
            style={{
              flexDirection: 'row',
              gap: tokens.space.sm,
              marginBottom: tokens.space.sm,
            }}
            testID={`home-grid-row-${index}`}
          >
            {row.map(renderTile)}
            {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
          </View>
        ))}
      </View>
    </Screen>
  );
}

/** "Team" / "Me" above the two blocks of a manager who is also an employee. */
function SectionHeading({ text }: { text: string }) {
  const { tokens } = useTheme();
  return (
    <AppText
      variant="secondary"
      color="textSecondary"
      accessibilityRole="header"
      style={{ marginBottom: tokens.space.sm }}
    >
      {text}
    </AppText>
  );
}

/** The half tiles two to a row, in order; an odd last row has one. */
export function pairs<T>(items: readonly T[]): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += 2) {
    rows.push(items.slice(i, i + 2));
  }
  return rows;
}

interface UnreadNoticesView {
  /** The last count, or null before the first one. */
  count: number | null;
  /** Re-reads `GET /hr/worker/notices` and stores the count. Never rejects. */
  refresh(): Promise<void>;
}

/**
 * The Notices tile's count (R3.1): what `deps.unreadNotices` holds (the Notices screen lowers it
 * the moment a notice is opened). The count comes with each `GET /hr/worker/me` answer
 * (`unreadNotices`, R12.1), which Home re-reads on focus; a server too old to send it is asked
 * for the notices list on mount and by `refresh()` instead.
 */
function useUnreadNotices(
  deps: WorkerHomeScreenProps['deps'],
  shell: WorkerHomeScreenProps['shell'],
  {
    enabled,
    fromState,
    answeredAt,
  }: { enabled: boolean; fromState: number | undefined; answeredAt: string | undefined },
): UnreadNoticesView {
  const store = deps.unreadNotices;
  const [count, setCount] = useState<number | null>(() => store.get());
  useEffect(() => store.subscribe(setCount), [store]);

  const counted = typeof fromState === 'number';
  // Each new answer sets the count; the Notices screen may lower it in between.
  useEffect(() => {
    if (typeof fromState === 'number') {
      store.set(fromState);
    }
  }, [fromState, answeredAt, store]);

  const refresh = useCallback(async (): Promise<void> => {
    if (!enabled || counted) {
      return;
    }
    try {
      store.setFrom(await deps.account.notices());
    } catch (error) {
      // A 401 goes to the shell; otherwise the badge keeps the last count.
      shell.handleError(error);
    }
  }, [counted, deps.account, enabled, shell, store]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { count, refresh };
}
