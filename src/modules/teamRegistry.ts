/**
 * The Team tiles (team-app-manager R1.2, R1.6): the tiles an owner or manager may open, as the
 * server lists them in `WorkerStateResponse.team.modules`. Like the worker modules
 * (`registry.ts`), the grid is the server's list and nothing else: same order, one tile per
 * distinct key, and a key this version does not know becomes the "Update the app" tile.
 *
 * Pure: no React, Expo or React Native import.
 */
import type { TeamModuleKey } from '@stockkart/attendance-protocol';

import type { IconName, ModuleTileTint } from '../components';
import type { StringId } from '../i18n';

/** A Team tile this app version knows. */
export interface TeamModuleDef {
  icon: IconName;
  /** The string id of the tile label (`t(label)`). */
  label: StringId;
  /** The route the tile opens. */
  screen:
    | 'TeamScanCard'
    | 'TeamApprovals'
    | 'TeamToday'
    | 'TeamEmployees'
    | 'TeamLeaveCalendar'
    | 'TeamNotices'
    | 'TeamPayroll'
    | 'TeamAdvances';
  tint: ModuleTileTint;
  /** A full-width tile with this line under its label; the others are half tiles. */
  line?: StringId;
}

export const TEAM_MODULES: Record<TeamModuleKey, TeamModuleDef> = {
  SCAN_CARD: {
    icon: 'scan',
    label: 'teamModule.scanCard',
    line: 'teamModule.scanCardLine',
    screen: 'TeamScanCard',
    tint: 'accent',
  },
  APPROVALS: {
    icon: 'check',
    label: 'teamModule.approvals',
    screen: 'TeamApprovals',
    tint: 'brandSoft',
  },
  TEAM_TODAY: {
    icon: 'history',
    label: 'teamModule.today',
    screen: 'TeamToday',
    tint: 'successSoft',
  },
  EMPLOYEES: {
    icon: 'person',
    label: 'teamModule.employees',
    screen: 'TeamEmployees',
    tint: 'accent',
  },
  LEAVE_CALENDAR: {
    icon: 'calendar',
    label: 'teamModule.leaveCalendar',
    screen: 'TeamLeaveCalendar',
    tint: 'brandSoft',
  },
  NOTICES_SEND: {
    icon: 'bell',
    label: 'teamModule.notices',
    screen: 'TeamNotices',
    tint: 'brandSoft',
  },
  PAYROLL: {
    icon: 'document',
    label: 'teamModule.payroll',
    screen: 'TeamPayroll',
    tint: 'successSoft',
  },
  ADVANCES: { icon: 'store', label: 'teamModule.advances', screen: 'TeamAdvances', tint: 'accent' },
};

/** One Team tile: a known one, or the update tile for a key this version does not know. */
export type TeamTile =
  | { kind: 'module'; key: TeamModuleKey; def: TeamModuleDef }
  | { kind: 'update'; key: string };

export function isKnownTeamModule(key: string): key is TeamModuleKey {
  return Object.prototype.hasOwnProperty.call(TEAM_MODULES, key);
}

/** The tiles for the server's Team list: same order, one per distinct key (R1.2, R1.6). */
export function teamTilesFor(serverList: readonly string[]): TeamTile[] {
  const seen = new Set<string>();
  const tiles: TeamTile[] = [];
  for (const key of serverList) {
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    tiles.push(
      isKnownTeamModule(key)
        ? { kind: 'module', key, def: TEAM_MODULES[key] }
        : { kind: 'update', key },
    );
  }
  return tiles;
}

/** True when the Team section grants `permission` (team-app-manager R7.1: the server checks again). */
export function teamCan(
  team: { permissions: readonly string[] } | null | undefined,
  permission: string,
): boolean {
  return !!team && team.permissions.includes(permission);
}
