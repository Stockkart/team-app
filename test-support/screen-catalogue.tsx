/**
 * Every worker-app screen in a representative state, built with fakes, for the two tests that
 * render the whole app and assert one rule across it (task 15.2):
 *
 * - `src/i18n/pseudo.test.tsx`: every label survives the 40 %-longer pseudo-locale (R12.11);
 * - `src/components/primaryButtonCount.test.tsx`: at most one `PrimaryButton` per screen (R12.5).
 *
 * The fakes are the ones the screen tests use (`join-harness.ts` and the `*.test.tsx` next to each
 * screen), trimmed
 * to what a first render needs. `ready()` resolves once the screen has settled into the state the
 * entry names (the Attendance module reads the pairing store before it draws, Profile reads the
 * server profile, …). The Attendance module draws the real check-in screen (`PunchScreen`, DD17)
 * in both of its states over scripted `/me`, queue and signer fakes.
 *
 * The test files must mock `react-native-safe-area-context`, `expo-secure-store`, `expo-crypto`,
 * `expo-haptics` (the check-in screen's haptics), `@react-navigation/native` (`useFocusEffect`)
 * and `expo-camera` (the pairing screen's scanner, imported at load) before importing this
 * module; `vi.mock` is file-scoped, so it cannot live here.
 */
import { fireEvent, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';

import type {
  AppStatusResponse,
  ClaimPairingResponse,
  PairingBootstrap,
  TimesheetDay,
  TimesheetDayStatus,
  WorkerProfileResponse,
  WorkerTimesheetResponse,
} from '@stockkart/attendance-protocol';

import type { PhotoModules, PickedImage } from '../src/account/photo';
import { CreateAccountScreen } from '../src/account/CreateAccountScreen';
import { OfflineScreen } from '../src/account/OfflineScreen';
import { PhoneAndPhotoScreen } from '../src/account/PhoneAndPhotoScreen';
import { SignInScreen } from '../src/account/SignInScreen';
import { NotAuthenticated } from '../src/api/transport';
import type { AppDeps } from '../src/app/deps';
import type { PairingEnded } from '../src/app/pairingEnded';
import type { ShellActions } from '../src/app/useAppState';
import { HistoryCache } from '../src/history/HistoryCache';
import { WorkerHomeScreen } from '../src/home/HomeScreen';
import { NotificationsScreen } from '../src/home/NotificationsScreen';
import { t } from '../src/i18n';
import { BlockedScreen } from '../src/join/BlockedScreen';
import { JoinShopScreen } from '../src/join/JoinShopScreen';
import { WaitingScreen } from '../src/join/WaitingScreen';
import { AttendanceModule } from '../src/modules/AttendanceModule';
import { HistoryModule } from '../src/modules/HistoryModule';
import { LeaveModule } from '../src/modules/LeaveModule';
import { MarkRequestModule } from '../src/modules/MarkRequestModule';
import { NoticesModule } from '../src/modules/NoticesModule';
import { ApprovalsModule } from '../src/modules/ApprovalsModule';
import { EmployeesModule } from '../src/modules/EmployeesModule';
import { TeamTodayModule } from '../src/modules/TeamTodayModule';
import { AdvancesModule } from '../src/modules/AdvancesModule';
import { LeaveCalendarModule } from '../src/modules/LeaveCalendarModule';
import { PayrollStatusModule } from '../src/modules/PayrollStatusModule';
import { SendNoticesModule } from '../src/modules/SendNoticesModule';
import { CheckPerson, ScanCardModule, ScanDone } from '../src/modules/ScanCardModule';
import { CARD, teamHarness, teamState } from './team-harness';
import { PayModule } from '../src/modules/PayModule';
import { CodeAttemptLockout } from '../src/pairing/CodeAttemptLockout';
import { PairingFlow } from '../src/pairing/PairingFlow';
import { PayslipCache } from '../src/pay/PayslipCache';
import { CompleteProfileScreen } from '../src/profile/CompleteProfileScreen';
import { EditDetailsScreen } from '../src/profile/EditDetailsScreen';
import { ProfileScreen } from '../src/profile/ProfileScreen';
import { MemoryDatabase } from '../src/queue/memoryDb';
import { ConsentScreen } from '../src/screens/ConsentScreen';
import { PairScreen } from '../src/screens/PairScreen';
import { FakeBiometricSigner } from '../src/signer/FakeBiometricSigner';
import type { QueueState } from '../src/queue/SyncWorker';
import { AuthStore, type StoredAccount, type StoredWorkerState } from '../src/state/authStore';
import type { CachedNotification } from '../src/state/NotificationsCache';
import type { PairingRecord, SecureStorage } from '../src/state/pairingStore';
import { UnreadNotices } from '../src/state/UnreadNotices';
import { harness as joinHarness, PROFILE, REQUEST, SHOP } from './join-harness';

export interface ScreenCase {
  /** `Screen · state`, for the test name. */
  name: string;
  /** Builds the element with fresh fakes; render it with `renderThemed`. */
  element: () => ReactElement;
  /** Resolves once the screen shows the state the entry names. */
  ready: () => Promise<unknown>;
  /** How many `PrimaryButton`s the design gives this state (R12.5). */
  primaryButtons: 0 | 1;
}

// --- shared fakes ---

/** 2025-05-12 14:30 IST. */
const NOW = Date.UTC(2025, 4, 12, 9, 0, 0);

function memoryStorage(): SecureStorage {
  const map = new Map<string, string>();
  return {
    async getItem(key) {
      return map.get(key) ?? null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
    async deleteItem(key) {
      map.delete(key);
    },
  };
}

function shellActions(): ShellActions {
  return {
    refresh: vi.fn(async () => undefined),
    apply: vi.fn(async () => undefined),
    handleError: vi.fn((error: unknown) => error instanceof NotAuthenticated),
    confirm: vi.fn(async () => true),
  };
}

const ACCOUNT: StoredAccount = {
  ...PROFILE,
  photoUrl: '/api/v1/users/u1/photo',
  accessToken: 'tok',
};

const PICKED: PickedImage = { uri: 'file:///cache/o.jpg', width: 800, height: 800 };

function photoModules(): PhotoModules {
  return {
    picker: { pick: vi.fn(async () => ({ kind: 'picked' as const, image: PICKED })) },
    manipulator: {
      encodeJpeg: vi.fn(async (_image, maxSide: number, quality: number) => ({
        uri: `file:///cache/e-${quality}.jpg`,
        width: maxSide,
        height: maxSide,
        bytes: 90 * 1024,
      })),
    },
  };
}

const PAIRING: PairingRecord = {
  pairingId: '66f1a2b3c4d5e6f708192a3b',
  shopId: 's1',
  employeeId: 'e1',
  employeeName: 'Priya Sharma',
  shopName: 'Sri Ganesh Stores',
  location: { locationCheck: false },
  consentVersion: 1,
};

const ME: AppStatusResponse = {
  employeeName: 'Priya Sharma',
  shopName: 'Sri Ganesh Stores',
  today: '2025-05-12',
  biometricApp: true,
  canPunch: true,
  reason: null,
  nextDirection: 'IN',
  todayIn: null,
  todayOut: null,
  location: { locationCheck: false },
  consent: { latestVersion: 1, reconsentRequired: false, agreedVersion: 1 },
};

const NO_SHOP: StoredWorkerState = { state: 'NO_SHOP', modules: [] };

const REJECTED: StoredWorkerState = {
  ...NO_SHOP,
  lastOutcome: {
    id: 'o1',
    status: 'REJECTED',
    shopName: SHOP.shopName,
    reason: 'Ask Ramesh to add you',
    decidedAt: '2025-05-11T10:00:00Z',
  },
};

const PENDING: StoredWorkerState = { state: 'PENDING', modules: [], request: REQUEST };

const ACTIVE: StoredWorkerState = {
  state: 'ACTIVE',
  shop: { shopId: 's1', shopName: SHOP.shopName },
  employee: {
    employeeId: 'e1',
    code: 'EMP-015',
    name: 'Priya Sharma',
    joinDate: '2025-04-03',
    status: 'ACTIVE',
  },
  modules: ['ATTENDANCE', 'HISTORY', 'PROFILE'],
  pairing: { state: 'NOT_PAIRED' },
  today: { date: '2025-05-12', in: '09:12', out: null, nextDirection: 'OUT' },
};

const UNREAD: CachedNotification[] = [
  {
    id: 'n1',
    text: 'Sri Ganesh Stores accepted you',
    type: 'JOIN_REQUEST_APPROVED',
    createdAt: '2025-05-12T08:00:00Z',
    read: false,
  },
];

const SERVER_PROFILE: WorkerProfileResponse = {
  name: 'Priya Sharma',
  phone: '9876543210',
  email: 'priya@example.in',
  photoUrl: '/api/v1/users/u1/photo',
  shopName: SHOP.shopName,
  employeeCode: 'EMP-015',
  joinDate: '2025-04-03',
  profileRequested: false,
  pairingState: 'PAIRED',
};

// --- per-screen builders ---

function accountDeps(overrides: Record<string, unknown> = {}): AppDeps {
  const authStore = new AuthStore({ storage: memoryStorage() });
  const account = {
    signIn: vi.fn(async () => ACCOUNT),
    signInWithGoogle: vi.fn(async () => ACCOUNT),
    createAccount: vi.fn(async () => ACCOUNT),
    createAccountWithGoogle: vi.fn(async () => ACCOUNT),
    uploadPhoto: vi.fn(),
    logout: vi.fn(async () => ({ success: true })),
  };
  const googleSignIn = {
    getIdToken: vi.fn(async () => ({ kind: 'id_token' as const, idToken: 'g' })),
  };
  const pairingStore = {
    load: vi.fn<() => Promise<PairingRecord | null>>(async () => null),
    wipe: vi.fn(async () => undefined),
  };
  return {
    authStore,
    account,
    googleSignIn,
    openUrl: vi.fn(async () => undefined),
    pairingStore,
    client: { unpairMe: vi.fn(async () => ({ unpaired: true })) },
    queue: { waitingCount: vi.fn(async () => 0) },
    photo: photoModules(),
    ...overrides,
  } as unknown as AppDeps;
}

function signIn(sessionEnded: boolean, signedInElsewhere = false): ScreenCase {
  return {
    name: `SignIn${sessionEnded ? ' · session ended' : ''}${
      signedInElsewhere ? ' · signed in elsewhere' : ''
    }`,
    element: () => (
      <SignInScreen
        deps={accountDeps()}
        shell={shellActions()}
        sessionEnded={sessionEnded}
        signedInElsewhere={signedInElsewhere}
        onCreateAccount={vi.fn()}
        onGoogleNeedsSignup={vi.fn()}
      />
    ),
    ready: () => screen.findByTestId('screen-sign-in'),
    primaryButtons: 1,
  };
}

const createAccount: ScreenCase = {
  name: 'CreateAccount',
  element: () => (
    <CreateAccountScreen
      deps={accountDeps()}
      shell={shellActions()}
      onSignInInstead={vi.fn()}
      onGoogleNeedsPhone={vi.fn()}
    />
  ),
  ready: () => screen.findByTestId('screen-create-account'),
  primaryButtons: 1,
};

const phoneAndPhoto: ScreenCase = {
  name: 'PhoneAndPhoto · signup',
  element: () => (
    <PhoneAndPhotoScreen
      deps={accountDeps()}
      shell={shellActions()}
      params={{ mode: 'signup', idToken: 'google-id-token', name: 'Ramesh' }}
      onBack={vi.fn()}
    />
  ),
  ready: () => screen.findByTestId('screen-phone-and-photo'),
  primaryButtons: 1,
};

/** The `NeedsPhone` route (R1.11): "Add your phone number", Save, Log out; no Back. */
const phoneAndPhotoUpdate: ScreenCase = {
  name: 'PhoneAndPhoto · update',
  element: () => (
    <PhoneAndPhotoScreen
      deps={accountDeps()}
      shell={shellActions()}
      params={{ mode: 'update' }}
      profile={{ ...PROFILE, phone: undefined }}
    />
  ),
  ready: () => screen.findByTestId('phone-photo-log-out'),
  primaryButtons: 1,
};

const offline: ScreenCase = {
  name: 'Offline',
  element: () => <OfflineScreen deps={accountDeps()} shell={shellActions()} />,
  ready: () => screen.findByTestId('screen-offline'),
  primaryButtons: 1,
};

function join(state: StoredWorkerState, label: string): ScreenCase {
  return {
    name: `Join · ${label}`,
    element: () => {
      const h = joinHarness();
      return <JoinShopScreen deps={h.deps} shell={h.shell} state={state} profile={PROFILE} />;
    },
    ready: () =>
      state.lastOutcome ? screen.findByTestId('join-outcome') : screen.findByTestId('screen-join'),
    primaryButtons: 1,
  };
}

function waiting(state: StoredWorkerState, label: string): ScreenCase {
  return {
    name: `Waiting · ${label}`,
    element: () => {
      const h = joinHarness({ unread: UNREAD });
      return <WaitingScreen deps={h.deps} shell={h.shell} state={state} />;
    },
    ready: () => screen.findByTestId('waiting-banners-n1'),
    primaryButtons: 0,
  };
}

function blocked(kind: 'staff_no_employee'): ScreenCase {
  return {
    name: `Blocked · ${kind}`,
    element: () => {
      const h = joinHarness();
      return <BlockedScreen deps={h.deps} shell={h.shell} kind={kind} />;
    },
    ready: () => screen.findByTestId('screen-blocked'),
    primaryButtons: 0,
  };
}

function home(state: StoredWorkerState, isOffline: boolean, label: string): ScreenCase {
  return {
    name: `Home · ${label}`,
    element: () => {
      const h = joinHarness({ unread: UNREAD });
      return (
        <WorkerHomeScreen
          deps={h.deps}
          shell={h.shell}
          state={state}
          profile={PROFILE}
          offline={isOffline}
          onOpenModule={vi.fn()}
          onPunch={vi.fn()}
          onOpenNotifications={vi.fn()}
          now={() => NOW}
        />
      );
    },
    // the unread rows show only as the bell's count (no banners on Home)
    ready: () => screen.findByTestId('home-bell-badge'),
    primaryButtons: 0,
  };
}

/** The bell's list: one unread and one read row; Mark all read is the primary button. */
const notifications: ScreenCase = {
  name: 'Notifications',
  element: () => {
    const h = joinHarness({
      unread: [
        ...UNREAD,
        {
          id: 'n0',
          text: 'Your payslip for April 2025 is ready.',
          type: 'PAYSLIP_READY',
          createdAt: '2025-05-02T08:00:00Z',
          read: true,
        },
      ],
    });
    return (
      <NotificationsScreen
        deps={h.deps}
        shell={h.shell}
        onBack={vi.fn()}
        onOpenModule={vi.fn()}
        onOpenTimesheetDay={vi.fn()}
        onOpenMarkRequest={vi.fn()}
      />
    );
  },
  ready: () => screen.findByTestId('notifications-mark-all'),
  primaryButtons: 1,
};

const notificationsEmpty: ScreenCase = {
  name: 'Notifications · none',
  element: () => {
    const h = joinHarness();
    return (
      <NotificationsScreen
        deps={h.deps}
        shell={h.shell}
        onBack={vi.fn()}
        onOpenModule={vi.fn()}
        onOpenTimesheetDay={vi.fn()}
        onOpenMarkRequest={vi.fn()}
      />
    );
  },
  ready: () => screen.findByTestId('notifications-empty'),
  primaryButtons: 0,
};

const CLAIM: ClaimPairingResponse = {
  claimToken: 'claim-token-1',
  shopName: SHOP.shopName,
  employeeName: 'Priya Sharma',
  consent: {
    version: 1,
    kind: 'RECONSENT_REQUIRED',
    recorded: ['Your check-in and check-out time', 'How far from the shop you were'],
    neverRecorded: ['Your fingerprint', 'Your face'],
    visibility: ["The shop's managers can see your attendance"],
  },
};

const BOOTSTRAP: PairingBootstrap = { ...PAIRING, consentVersion: 1 };

/** The pairing flow over a scripted pairing client and the fake signer. */
function pairingFlow(): PairingFlow {
  return new PairingFlow({
    client: {
      claim: vi.fn(async () => CLAIM),
      complete: vi.fn(async () => BOOTSTRAP),
      abandon: vi.fn(async () => ({ abandoned: true })),
    },
    signer: new FakeBiometricSigner(),
    store: {
      installationId: vi.fn(async () => '0f8fad5b-d9cb-469f-a165-70867728950e'),
      save: vi.fn(async () => undefined),
    },
    device: { os: 'ANDROID', osVersion: '13', phoneModel: 'Redmi Note 11', appVersion: '0.1.2' },
    lockout: new CodeAttemptLockout(),
  });
}

const pair: ScreenCase = {
  name: 'Pair',
  element: () => (
    <PairScreen
      flow={pairingFlow()}
      onIdentityConfirmed={vi.fn()}
      onBack={vi.fn()}
      showScanner={false}
    />
  ),
  ready: () => screen.findByTestId('screen-pair'),
  primaryButtons: 1,
};

const pairConfirm: ScreenCase = {
  name: 'Pair · is this you',
  element: () => (
    <PairScreen
      flow={pairingFlow()}
      onIdentityConfirmed={vi.fn()}
      onBack={vi.fn()}
      showScanner={false}
      identity={{ shopName: SHOP.shopName, employeeName: 'Priya Sharma' }}
    />
  ),
  ready: async () => {
    const field = await screen.findByLabelText(t('pairing.codeLabel'));
    fireEvent.change(field, { target: { value: 'ABCD2345' } });
    fireEvent.click(screen.getByTestId('pair-continue'));
    await screen.findByTestId('screen-pair-confirm');
  },
  primaryButtons: 1,
};

function consentElement() {
  return (
    <ConsentScreen
      params={{
        mode: 'pairing',
        claimToken: CLAIM.claimToken,
        code: 'ABCD2345',
        consent: CLAIM.consent,
        shopName: CLAIM.shopName,
        employeeName: CLAIM.employeeName,
      }}
      flow={pairingFlow()}
      onPaired={vi.fn()}
      onDeclined={vi.fn()}
      onBack={vi.fn()}
    />
  );
}

const consent: ScreenCase = {
  name: 'Consent',
  element: consentElement,
  ready: () => screen.findByTestId('screen-consent'),
  primaryButtons: 1,
};

const paired: ScreenCase = {
  name: 'Consent · paired',
  element: consentElement,
  ready: async () => {
    fireEvent.click(await screen.findByTestId('consent-agree'));
    await screen.findByTestId('screen-paired');
  },
  primaryButtons: 1,
};

function punchDeps(record: PairingRecord | null, me: AppStatusResponse | Error = ME): AppDeps {
  let stored = record;
  const listeners = new Set<(ended: PairingEnded) => void>();
  return {
    pairingStore: {
      load: vi.fn(async () => stored),
      isPaired: vi.fn(async () => stored !== null),
      wipe: vi.fn(async () => {
        stored = null;
      }),
      updateLocation: vi.fn(async () => undefined),
      updateConsentVersion: vi.fn(async () => undefined),
    },
    client: {
      getMe: vi.fn(async () => {
        if (me instanceof Error) {
          throw me;
        }
        return me;
      }),
      getLatestConsent: vi.fn(async () => {
        throw new Error('not asked');
      }),
      postConsent: vi.fn(async (version: number) => ({ agreedVersion: version })),
      unpairMe: vi.fn(async () => ({ unpaired: true })),
    },
    punchFlow: {
      run: vi.fn(async () => {
        throw new Error('no punch in the catalogue');
      }),
    },
    sync: {
      subscribe: vi.fn((listener: (state: QueueState) => void) => {
        listener({ waiting: 0, refused: [], newestDirection: null });
        return () => undefined;
      }),
      dismissRefused: vi.fn(async () => true),
    },
    signer: { capability: vi.fn(async () => 'STRONG_BIOMETRIC_READY' as const) },
    clock: () => NOW,
    onPairingEnded: vi.fn((listener: (ended: PairingEnded) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }),
  } as unknown as AppDeps;
}

/**
 * Both states draw the check-in screen (`PunchScreen`, DD17): Not enabled with the muted button,
 * the code card and **I have a code**; Enabled with the full screen once `/me` has answered (the
 * punch button replaces the spinner).
 */
function attendance(record: PairingRecord | null): ScreenCase {
  return {
    name: `Attendance · ${record ? 'enabled' : 'not enabled'}`,
    element: () => (
      <AttendanceModule
        deps={punchDeps(record)}
        shell={shellActions()}
        state={ACTIVE}
        onHaveCode={vi.fn()}
        onBack={vi.fn()}
      />
    ),
    ready: async () => {
      await screen.findByTestId(record ? 'attendance-enabled' : 'attendance-not-enabled');
      await screen.findByTestId('punch-button');
      if (record) {
        // The chips have read the store and the signer (no network): "Fingerprint ready".
        await screen.findByText(t('punch.biometricReady'));
      }
    },
    primaryButtons: record ? 0 : 1,
  };
}

const TIMESHEET: WorkerTimesheetResponse = {
  period: '2025-05',
  totals: { present: 6, halfDays: 1, absent: 1, leave: 0.5, weekOff: 2, holiday: 1 },
  days: (
    [
      ['HOLIDAY'],
      ['PRESENT', { sessions: [{ in: '09:48', out: '18:04' }], workedMinutes: 496, late: true }],
      ['ABSENT'],
      ['WEEK_OFF'],
      ['LEAVE', { otherHalf: 'PRESENT' }],
      ['PRESENT'],
      ['PRESENT'],
      ['PRESENT', { sessions: [{ in: '09:02', out: null }], missingCheckOut: true }],
      ['PRESENT'],
      ['UNMARKED'],
      ['WEEK_OFF'],
      [
        'HALF_DAY',
        {
          sessions: [{ in: '10:33', out: '14:00' }],
          workedMinutes: 207,
          markedByHand: true,
          flags: ['RECORDED_OFFLINE'],
        },
      ],
    ] as [TimesheetDayStatus, Partial<TimesheetDay>?][]
  ).map(([status, extra], i) => ({
    date: `2025-05-${String(i + 1).padStart(2, '0')}`,
    status,
    future: false,
    late: false,
    missingCheckOut: false,
    markedByHand: false,
    sessions: [],
    flags: [],
    ...extra,
  })),
};

const history: ScreenCase = {
  name: 'Timesheet',
  element: () => {
    const deps = {
      account: { timesheet: vi.fn(async () => TIMESHEET) },
      historyCache: new HistoryCache(new MemoryDatabase(), { now: () => NOW }),
    } as unknown as AppDeps;
    return (
      <HistoryModule
        deps={deps}
        shell={shellActions()}
        onBack={vi.fn()}
        now={() => NOW}
        onAskMark={vi.fn()}
      />
    );
  },
  ready: () => screen.findByTestId('history-day-2025-05-12'),
  primaryButtons: 0,
};

function leaveDeps(): AppDeps {
  const balances = {
    employeeId: 'e1',
    code: 'EMP-015',
    name: 'Priya Sharma',
    leaveYear: '2025',
    balances: [
      {
        leaveTypeId: 'casual',
        leaveTypeName: 'Casual',
        paid: true,
        quota: 12,
        used: 2,
        available: 10,
      },
      { leaveTypeId: 'unpaid', leaveTypeName: 'Unpaid leave', paid: false, used: 0 },
    ],
  };
  const pending = {
    id: 'l1',
    employeeId: 'e1',
    leaveTypeId: 'casual',
    leaveTypeName: 'Casual',
    fromDate: '2025-05-20',
    toDate: '2025-05-21',
    halfDay: false,
    days: 2,
    status: 'PENDING' as const,
  };
  return {
    account: {
      myLeave: vi.fn(async () => ({ balances, requests: [pending] })),
      previewLeave: vi.fn(async () => ({
        days: 1,
        paid: true,
        available: 10,
        exceedsBalance: false,
        leaveYear: '2025',
      })),
      requestLeave: vi.fn(),
      cancelLeave: vi.fn(),
    },
  } as unknown as AppDeps;
}

const leave: ScreenCase = {
  name: 'Leave',
  element: () => (
    <LeaveModule deps={leaveDeps()} shell={shellActions()} onBack={vi.fn()} now={() => NOW} />
  ),
  ready: () => screen.findByTestId('leave-request-l1'),
  primaryButtons: 1,
};

/** The ask form: opened from the list, with a leave type chosen so the preview shows. */
const askLeave: ScreenCase = {
  name: 'Leave · ask',
  element: () => (
    <LeaveModule deps={leaveDeps()} shell={shellActions()} onBack={vi.fn()} now={() => NOW} />
  ),
  ready: async () => {
    (await screen.findByTestId('leave-ask')).click();
    (await screen.findByTestId('ask-leave-type-casual')).click();
    await screen.findByTestId('ask-leave-preview');
  },
  primaryButtons: 1,
};

function markDeps(): AppDeps {
  return {
    account: {
      attendanceRequests: vi.fn(async () => [
        {
          id: 'm1',
          employeeId: 'e1',
          date: '2025-05-11',
          checkIn: '09:10',
          checkOut: '18:30',
          reason: 'NO_INTERNET' as const,
          status: 'PENDING' as const,
        },
      ]),
      askAttendance: vi.fn(),
      withdrawAttendance: vi.fn(),
    },
  } as unknown as AppDeps;
}

const markRequests: ScreenCase = {
  name: 'Mark request',
  element: () => (
    <MarkRequestModule deps={markDeps()} shell={shellActions()} onBack={vi.fn()} now={() => NOW} />
  ),
  ready: () => screen.findByTestId('mark-request-m1'),
  primaryButtons: 1,
};

const askMark: ScreenCase = {
  name: 'Mark request · ask',
  element: () => (
    <MarkRequestModule deps={markDeps()} shell={shellActions()} onBack={vi.fn()} now={() => NOW} />
  ),
  ready: async () => {
    (await screen.findByTestId('mark-new')).click();
    await screen.findByTestId('ask-mark-reasons');
  },
  primaryButtons: 1,
};

function noticeDeps(): AppDeps {
  return {
    account: {
      notices: vi.fn(async () => [
        {
          id: 'n1',
          title: 'Shop closed on Sunday',
          body: 'We are closed this Sunday for the festival. See you on Monday at 9.',
          important: true,
          sentByName: 'Ravi Sharma',
          createdAt: '2025-05-12T05:30:00Z',
          read: false,
        },
        {
          id: 'n2',
          title: 'New price labels',
          body: 'Use the new labels from the drawer for every shelf.',
          important: false,
          sentByName: 'Ravi Sharma',
          createdAt: '2025-05-10T10:00:00Z',
          read: true,
        },
      ]),
      readNotice: vi.fn(async () => ({ read: true })),
    },
    unreadNotices: new UnreadNotices(),
  } as unknown as AppDeps;
}

const notices: ScreenCase = {
  name: 'Notices',
  element: () => <NoticesModule deps={noticeDeps()} shell={shellActions()} onBack={vi.fn()} />,
  ready: () => screen.findByTestId('notice-n1'),
  primaryButtons: 0,
};

const notice: ScreenCase = {
  name: 'Notices · open',
  element: () => <NoticesModule deps={noticeDeps()} shell={shellActions()} onBack={vi.fn()} />,
  ready: async () => {
    (await screen.findByTestId('notice-n1')).click();
    await screen.findByTestId('notice-body');
  },
  primaryButtons: 0,
};

function payDeps(): AppDeps {
  return {
    account: {
      pay: vi.fn(async () => ({
        salary: {
          payType: 'MONTHLY',
          amount: 18000,
          effectiveFrom: '2025-04',
          monthly: 18000,
          split: [
            { label: 'Basic', amount: 9000 },
            { label: 'HRA', amount: 3600 },
            { label: 'Special allowance', amount: 5400 },
          ],
        },
        statutory: {
          pf: true,
          esi: true,
          professionalTax: false,
          uan: '100200300400',
          esiNumber: '3100123456',
        },
        advance: {
          outstanding: 2000,
          monthlyDeduction: 1000,
          rows: [
            {
              date: '2025-03-01',
              kind: 'GIVEN',
              advanceId: 'a1',
              amount: 3000,
              balance: 3000,
              cancelled: false,
            },
            {
              date: '2025-04-30',
              kind: 'RECOVERED',
              advanceId: 'a1',
              period: '2025-04',
              amount: 1000,
              balance: 2000,
              cancelled: false,
            },
          ],
        },
        month: {
          period: '2025-05',
          fromDate: '2025-05-01',
          toDate: '2025-05-31',
          days: { present: 9, absent: 1, weekOff: 1, unmarked: 1 },
        },
        review: {
          period: '2025-04',
          fromDate: '2025-04-01',
          toDate: '2025-04-30',
          submitBy: '2025-05-03',
        },
      })),
      payslips: vi.fn(async () => [
        {
          lineId: 'l1',
          runId: 'r1',
          period: '2025-04',
          net: 15705,
          paymentStatus: 'PAID',
          paidAt: '2025-05-02',
          fromDate: '2025-04-01',
          toDate: '2025-04-30',
        },
      ]),
      payslip: vi.fn(async () => ({
        lineId: 'l1',
        period: '2025-04',
        fromDate: '2025-04-01',
        toDate: '2025-04-30',
        payType: 'MONTHLY',
        rateAmount: 18000,
        dayCounts: { present: 25, weekOff: 4, holiday: 1, paidDays: 30, basisDays: 30 },
        earnings: [
          { kind: 'BASIC', label: 'Basic', amount: 9000 },
          { kind: 'HRA', label: 'HRA', amount: 3600 },
          { kind: 'SPECIAL_ALLOWANCE', label: 'Special allowance', amount: 5400 },
        ],
        deductions: [
          { kind: 'PF', label: 'Provident fund (PF)', amount: 2160 },
          { kind: 'ESI', label: 'ESI', amount: 135 },
        ],
        statutory: {
          pfWages: 18000,
          pfEmployee: 2160,
          pfEmployerPension: 1499,
          pfEmployerFund: 661,
          esiWages: 18000,
          esiEmployee: 135,
          esiEmployer: 585,
          professionalTax: 0,
        },
        gross: 18000,
        totalDeductions: 2295,
        rounding: 0,
        net: 15705,
        advanceOutstandingAfter: null,
        paymentStatus: 'PAID',
        paidAt: '2025-05-02',
        paymentMethod: 'BANK',
        uan: '100200300400',
        esiNumber: '3100123456',
      })),
      payQuery: vi.fn(async () => ({ sent: true })),
    },
    payslipFiles: { share: vi.fn(async () => undefined) },
    payslipCache: new PayslipCache(new MemoryDatabase(), { now: () => NOW }),
    authStore: new AuthStore({ storage: memoryStorage() }),
    openUrl: vi.fn(async () => undefined),
  } as unknown as AppDeps;
}

const pay: ScreenCase = {
  name: 'My pay',
  element: () => <PayModule deps={payDeps()} shell={shellActions()} onBack={vi.fn()} />,
  ready: () => screen.findByTestId('pay-slip-l1'),
  primaryButtons: 0,
};

const payslip: ScreenCase = {
  name: 'My pay · payslip',
  element: () => <PayModule deps={payDeps()} shell={shellActions()} onBack={vi.fn()} />,
  ready: async () => {
    (await screen.findByTestId('pay-slip-l1')).click();
    await screen.findByTestId('payslip-earnings');
  },
  primaryButtons: 1,
};

const payAdvance: ScreenCase = {
  name: 'My pay · advance',
  element: () => <PayModule deps={payDeps()} shell={shellActions()} onBack={vi.fn()} />,
  ready: async () => {
    (await screen.findByTestId('pay-advance-all')).click();
    await screen.findByTestId('pay-advance-rows');
  },
  primaryButtons: 0,
};

const payQuery: ScreenCase = {
  name: 'My pay · something wrong',
  element: () => <PayModule deps={payDeps()} shell={shellActions()} onBack={vi.fn()} />,
  ready: async () => {
    (await screen.findByTestId('pay-something-wrong')).click();
    await screen.findByTestId('screen-pay-query');
  },
  primaryButtons: 1,
};

function profile(server: Partial<WorkerProfileResponse>, label: string): ScreenCase {
  return {
    name: `Profile · ${label}`,
    element: () => {
      const deps = {
        account: {
          profile: vi.fn(async () => ({ ...SERVER_PROFILE, ...server })),
          leaveShop: vi.fn(),
          logout: vi.fn(async () => ({ success: true })),
          imageSource: vi.fn(async (photoUrl: string) => ({
            uri: `https://api.test.invalid${photoUrl}`,
            headers: { Authorization: 'Bearer tok' },
          })),
        },
        client: { unpairMe: vi.fn(async () => ({ unpaired: true })) },
        pairingStore: { isPaired: vi.fn(async () => true), wipe: vi.fn(async () => undefined) },
        authStore: { clearForLogout: vi.fn(async () => undefined) },
        appVersion: '1.2.0 (34)',
      } as unknown as AppDeps;
      return (
        <ProfileScreen
          deps={deps}
          shell={shellActions()}
          state={{ ...ACTIVE, pairing: { state: 'PAIRED', pairingId: 'p1' } }}
          profile={ACCOUNT}
          onEditDetails={vi.fn()}
          onCompleteProfile={vi.fn()}
        />
      );
    },
    ready: async () => {
      await screen.findByTestId('profile-remove-phone');
      if (server.profileRequested) {
        await screen.findByTestId('profile-requested-badge');
      }
    },
    primaryButtons: 1,
  };
}

function editDetails(pending: boolean): ScreenCase {
  return {
    name: pending ? 'EditDetails · waiting for approval' : 'EditDetails',
    element: () => (
      <EditDetailsScreen
        deps={accountDeps({
          account: {
            profile: vi.fn(async () => ({
              name: ACCOUNT.name,
              phone: ACCOUNT.phone,
              email: ACCOUNT.email,
              profileRequested: false,
              pairingState: 'PAIRED',
              pendingChange: pending
                ? {
                    id: 'pc1',
                    employeeId: 'e1',
                    requested: { name: 'Priya S', phone: '9876543211' },
                    before: { name: ACCOUNT.name, phone: ACCOUNT.phone },
                    status: 'PENDING',
                    createdAt: '2026-12-08T05:30:00Z',
                  }
                : null,
            })),
            withdrawProfileChange: vi.fn(),
            updateProfile: vi.fn(),
            uploadPhoto: vi.fn(),
            deletePhoto: vi.fn(),
            imageSource: vi.fn(async (photoUrl: string) => ({
              uri: `https://api.test.invalid${photoUrl}`,
              headers: { Authorization: 'Bearer tok' },
            })),
          },
        })}
        shell={shellActions()}
        profile={ACCOUNT}
        onDone={vi.fn()}
      />
    ),
    ready: () => screen.findByTestId(pending ? 'edit-details-pending' : 'screen-edit-details'),
    primaryButtons: 1,
  };
}

const completeProfile: ScreenCase = {
  name: 'CompleteProfile',
  element: () => <CompleteProfileScreen onBack={vi.fn()} />,
  ready: () => screen.findByTestId('screen-complete-profile'),
  // An information page: the top bar's back arrow is its one control (team-app-ux U1).
  primaryButtons: 0,
};

/** Every worker-app screen, each in the states the design's screen inventory names. */
// ---- Team tiles (team-app-manager) ----

const teamHome = home(
  { state: 'STAFF_NO_EMPLOYEE', modules: [], team: teamState().team },
  false,
  'owner, Team tiles only',
);

function teamCase(
  name: string,
  open: (h: ReturnType<typeof teamHarness>) => ReactElement,
  ready: () => Promise<unknown>,
  primaryButtons: 0 | 1,
): ScreenCase {
  return {
    name,
    element: () => open(teamHarness()),
    ready,
    primaryButtons,
  };
}

const scanCard = teamCase(
  'Team · Scan staff card',
  (h) => <ScanCardModule deps={h.deps} shell={h.shell} onBack={vi.fn()} />,
  () => screen.findByTestId('screen-scan-card'),
  0,
);

const checkPerson = teamCase(
  'Team · Check the person',
  () => (
    <CheckPerson person={CARD} busy={false} error={null} onConfirm={vi.fn()} onBack={vi.fn()} />
  ),
  () => screen.findByTestId('screen-scan-card-check'),
  1,
);

const scanDone = teamCase(
  'Team · Card scanned',
  () => (
    <ScanDone
      person={{ ...CARD, punched: 'IN' }}
      managerName="Anita Sharma"
      onNext={vi.fn()}
      onBack={vi.fn()}
    />
  ),
  () => screen.findByTestId('screen-scan-card-done'),
  1,
);

const approvals = teamCase(
  'Team · Approvals',
  (h) => <ApprovalsModule deps={h.deps} shell={h.shell} state={teamState()} onBack={vi.fn()} />,
  () => screen.findByTestId('approval-l1'),
  0,
);

const approval = teamCase(
  'Team · Approvals · one',
  (h) => <ApprovalsModule deps={h.deps} shell={h.shell} state={teamState()} onBack={vi.fn()} />,
  async () => {
    (await screen.findByTestId('approval-l1')).click();
    await screen.findByTestId('approval-approve');
  },
  1,
);

const teamToday = teamCase(
  'Team · Team today',
  (h) => (
    <TeamTodayModule
      deps={h.deps}
      shell={h.shell}
      state={teamState()}
      onBack={vi.fn()}
      now={() => NOW}
    />
  ),
  () => screen.findByTestId('team-day-e1'),
  0,
);

const teamMark = teamCase(
  'Team · Mark day',
  (h) => (
    <TeamTodayModule
      deps={h.deps}
      shell={h.shell}
      state={teamState()}
      onBack={vi.fn()}
      now={() => NOW}
    />
  ),
  async () => {
    (await screen.findByTestId('team-day-e1')).click();
    (await screen.findByTestId('team-day-mark')).click();
    await screen.findByTestId('team-mark-save');
  },
  1,
);

const employees = teamCase(
  'Team · Employees',
  (h) => (
    <EmployeesModule
      deps={h.deps}
      shell={h.shell}
      state={teamState()}
      onBack={vi.fn()}
      now={() => NOW}
    />
  ),
  () => screen.findByTestId('employee-e1'),
  0,
);

const pairCode = teamCase(
  'Team · Pair a phone',
  (h) => (
    <EmployeesModule
      deps={h.deps}
      shell={h.shell}
      state={teamState()}
      onBack={vi.fn()}
      now={() => NOW}
    />
  ),
  async () => {
    (await screen.findByTestId('employee-e1')).click();
    (await screen.findByTestId('employee-pair')).click();
    await screen.findByTestId('pair-code-text');
  },
  1,
);

const leaveCalendar = teamCase(
  'Team · Leave calendar',
  (h) => (
    <LeaveCalendarModule
      deps={h.deps}
      shell={h.shell}
      state={teamState()}
      onBack={vi.fn()}
      now={() => Date.UTC(2026, 11, 27, 10)}
    />
  ),
  () => screen.findByTestId('leave-day-2026-12-28'),
  1,
);

const sendNotices = teamCase(
  'Team · Send notices',
  (h) => <SendNoticesModule deps={h.deps} shell={h.shell} onBack={vi.fn()} />,
  () => screen.findByTestId('sent-notice-n1'),
  1,
);

const payrollStatus = teamCase(
  'Team · Payroll',
  (h) => <PayrollStatusModule deps={h.deps} shell={h.shell} state={teamState()} onBack={vi.fn()} />,
  () => screen.findByTestId('payroll-run-r11'),
  0,
);

const advances = teamCase(
  'Team · Advances',
  (h) => (
    <AdvancesModule
      deps={h.deps}
      shell={h.shell}
      onBack={vi.fn()}
      now={() => Date.UTC(2026, 11, 27, 10)}
    />
  ),
  () => screen.findByTestId('advance-v2'),
  1,
);

export const SCREEN_CASES: readonly ScreenCase[] = [
  signIn(false),
  signIn(true),
  signIn(true, true),
  createAccount,
  phoneAndPhoto,
  phoneAndPhotoUpdate,
  offline,
  join(NO_SHOP, 'no shop'),
  join(REJECTED, 'rejected'),
  waiting(PENDING, 'pending request'),
  blocked('staff_no_employee'),
  home(ACTIVE, false, 'active'),
  home({ ...ACTIVE, modules: [...ACTIVE.modules, 'PAYSLIPS'] }, true, 'offline, unknown module'),
  notifications,
  notificationsEmpty,
  attendance(null),
  attendance(PAIRING),
  pair,
  pairConfirm,
  consent,
  paired,
  history,
  leave,
  askLeave,
  markRequests,
  askMark,
  notices,
  notice,
  pay,
  payslip,
  payAdvance,
  payQuery,
  profile({}, 'paired'),
  profile({ profileRequested: true }, 'details requested'),
  editDetails(false),
  editDetails(true),
  completeProfile,
  teamHome,
  scanCard,
  checkPerson,
  scanDone,
  approvals,
  approval,
  teamToday,
  teamMark,
  employees,
  pairCode,
  leaveCalendar,
  sendNotices,
  payrollStatus,
  advances,
];
