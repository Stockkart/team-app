import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  NO_STRONG_BIOMETRIC_ENROLLED,
  PAIRING_NO_NETWORK,
  SERVER_MESSAGES,
  pairingCodeLockedMessage,
} from '@stockkart/attendance-protocol';
import type { ClaimPairingResponse, PairingBootstrap } from '@stockkart/attendance-protocol';

import { NotReachable, ServerRefusal } from '../api/appClient';
import { CodeAttemptLockout } from '../pairing/CodeAttemptLockout';
import { PairingFlow, type PairingClient } from '../pairing/PairingFlow';
import { FakeBiometricSigner } from '../signer/FakeBiometricSigner';
import { STRINGS_EN } from '../i18n';
import { ConsentScreen } from './ConsentScreen';
import { PairScreen } from './PairScreen';

// The screens run in jsdom with `react-native` aliased to DOM elements (vite.config.mts). The
// camera is not rendered here (`showScanner={false}`), but `QrScanner` imports expo-camera at
// module load, so the module is replaced by an empty shell.
vi.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [null, async () => undefined],
}));
// `Screen` and its top bar read the safe area.
vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const CONSENT_HEADINGS = [
  STRINGS_EN['consent.recorded'],
  STRINGS_EN['consent.neverRecorded'],
  STRINGS_EN['consent.visibility'],
];
const PAIRED_TITLE = STRINGS_EN['consent.pairedTitle'];

const CODE = 'ABCD2345';
const CLAIM: ClaimPairingResponse = {
  claimToken: 'claim-token-1',
  shopName: 'Sharma Stores',
  employeeName: 'Ravi Kumar',
  consent: {
    version: 2,
    kind: 'RECONSENT_REQUIRED',
    recorded: ['Your check-in and check-out time', 'How far from the shop you were'],
    neverRecorded: ['Your fingerprint', 'Your face'],
    visibility: ["The shop's managers can see your attendance"],
  },
};
const BOOTSTRAP: PairingBootstrap = {
  pairingId: '66f1a2b3c4d5e6f708192a3b',
  shopId: '66f1a2b3c4d5e6f708192a3c',
  employeeId: '66f1a2b3c4d5e6f708192a3d',
  employeeName: 'Ravi Kumar',
  shopName: 'Sharma Stores',
  location: { locationCheck: false },
  consentVersion: 2,
};

function harness(options: { client?: Partial<PairingClient>; signer?: FakeBiometricSigner } = {}) {
  const client = {
    claim: vi.fn(options.client?.claim ?? (async () => CLAIM)),
    complete: vi.fn(options.client?.complete ?? (async () => BOOTSTRAP)),
    abandon: vi.fn(options.client?.abandon ?? (async () => ({ abandoned: true }))),
  };
  const store = {
    installationId: vi.fn(async () => '0f8fad5b-d9cb-469f-a165-70867728950e'),
    save: vi.fn(async () => undefined),
  };
  const flow = new PairingFlow({
    client,
    signer: options.signer ?? new FakeBiometricSigner(),
    store,
    device: { os: 'ANDROID', osVersion: '13', phoneModel: 'Redmi Note 11', appVersion: '0.1.0' },
    lockout: new CodeAttemptLockout(),
  });
  const onIdentityConfirmed = vi.fn();
  const onBack = vi.fn();
  return { flow, client, store, onIdentityConfirmed, onBack };
}

function typeCode(text: string) {
  fireEvent.change(screen.getByLabelText('Pairing code'), { target: { value: text } });
}

afterEach(cleanup);

describe('PairScreen', () => {
  it('refuses a code with a character outside the alphabet before any network call (R2.3)', async () => {
    const h = harness();
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );

    typeCode('ABCD234O');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      SERVER_MESSAGES.HR_PAIRING_CODE_WRONG,
    );
    expect(h.client.claim).not.toHaveBeenCalled();
    // The code stays in the field so the worker can fix it.
    expect(screen.getByLabelText('Pairing code')).toHaveValue('ABCD234O');
  });

  it('keeps Continue disabled until something is typed', () => {
    const h = harness();
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );

    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
    typeCode('abcd 2345');
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('names the phone setting to turn on and keeps the code when no strong biometric is enrolled (R2.7)', async () => {
    const h = harness({
      signer: new FakeBiometricSigner({ capability: 'NO_STRONG_BIOMETRIC_ENROLLED' }),
    });
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );

    typeCode(CODE);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(NO_STRONG_BIOMETRIC_ENROLLED);
    expect(h.client.claim).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Pairing code')).toHaveValue(CODE);
  });

  it('shows the shop and employee name after claim, and "Yes, this is me" hands over to Consent (R2.6)', async () => {
    const h = harness();
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );

    typeCode(' abcd-2345 ');
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByText('Sharma Stores')).toBeTruthy();
    expect(screen.getByText('Ravi Kumar')).toBeTruthy();
    expect(h.client.claim).toHaveBeenCalledTimes(1);
    expect(h.client.claim.mock.calls[0][0].code).toBe(CODE);

    fireEvent.click(screen.getByRole('button', { name: 'Yes, this is me' }));

    expect(h.onIdentityConfirmed).toHaveBeenCalledWith({
      mode: 'pairing',
      claimToken: CLAIM.claimToken,
      code: CODE,
      consent: CLAIM.consent,
      shopName: 'Sharma Stores',
      employeeName: 'Ravi Kumar',
    });
  });

  it('Stockkart Team: "Yes, this is me" shows the account\'s own first and last name and shop, not the code\'s, and hands them to Consent (worker-app R7.2)', async () => {
    // The code was created for "Ravi Kumar at Sharma Stores" (the claim answer); the signed-in
    // account is Priya Sharma at Sri Ganesh Stores. The screen shows the account's names only.
    const h = harness();
    const identity = { shopName: 'Sri Ganesh Stores', employeeName: 'Priya Sharma' };
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
        identity={identity}
      />,
    );

    typeCode(CODE);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByTestId('pair-employee-name')).toHaveTextContent('Priya Sharma');
    expect(screen.getByTestId('pair-shop-name')).toHaveTextContent('Sri Ganesh Stores');
    expect(screen.queryByText('Ravi Kumar')).toBeNull();
    expect(screen.queryByText('Sharma Stores')).toBeNull();
    // The handshake itself is unchanged: the claim went out once with the typed code.
    expect(h.client.claim).toHaveBeenCalledTimes(1);
    expect(h.client.claim.mock.calls[0][0].code).toBe(CODE);

    fireEvent.click(screen.getByRole('button', { name: 'Yes, this is me' }));

    expect(h.onIdentityConfirmed).toHaveBeenCalledWith({
      mode: 'pairing',
      claimToken: CLAIM.claimToken,
      code: CODE,
      consent: CLAIM.consent,
      shopName: 'Sri Ganesh Stores',
      employeeName: 'Priya Sharma',
    });
  });

  it('"No, this isn\'t me" abandons the code and returns to an empty code field (R2.6)', async () => {
    const h = harness();
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );

    typeCode(CODE);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    fireEvent.click(await screen.findByRole('button', { name: "No, this isn't me" }));

    await waitFor(() =>
      expect(h.client.abandon).toHaveBeenCalledWith({ claimToken: CLAIM.claimToken }),
    );
    expect(await screen.findByLabelText('Pairing code')).toHaveValue('');
    expect(h.client.complete).not.toHaveBeenCalled();
    expect(h.onIdentityConfirmed).not.toHaveBeenCalled();
  });

  it('shows the server refusal word for word (R2.14)', async () => {
    const h = harness({
      client: {
        claim: async () => {
          throw new ServerRefusal(410, SERVER_MESSAGES.HR_PAIRING_CODE_EXPIRED);
        },
      },
    });
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );

    typeCode(CODE);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      SERVER_MESSAGES.HR_PAIRING_CODE_EXPIRED,
    );
    expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled();
  });

  it('offers Retry when the server is not reachable, and Retry sends the same code (R2.14)', async () => {
    const claim = vi
      .fn<PairingClient['claim']>()
      .mockRejectedValueOnce(new NotReachable('TIMEOUT'))
      .mockResolvedValueOnce(CLAIM);
    const h = harness({ client: { claim } });
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );

    typeCode(CODE);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(PAIRING_NO_NETWORK);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Ravi Kumar')).toBeTruthy();
    expect(claim).toHaveBeenCalledTimes(2);
    expect(claim.mock.calls[1][0].code).toBe(CODE);
  });

  it('counts down the lockout and disables the field while locked (R2.5)', async () => {
    const h = harness({
      client: {
        claim: async () => {
          throw new ServerRefusal(429, pairingCodeLockedMessage(15));
        },
      },
    });
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );

    typeCode(CODE);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Too many wrong codes. Wait 15 minutes and try again.',
    );
    expect(screen.getByLabelText('Pairing code')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled();
  });
});

describe('ConsentScreen (pairing)', () => {
  function renderConsent(h: ReturnType<typeof harness>) {
    const onPaired = vi.fn();
    const onDeclined = vi.fn();
    render(
      <ConsentScreen
        params={{
          mode: 'pairing',
          claimToken: CLAIM.claimToken,
          code: CODE,
          consent: CLAIM.consent,
          shopName: CLAIM.shopName,
          employeeName: CLAIM.employeeName,
        }}
        flow={h.flow}
        onPaired={onPaired}
        onDeclined={onDeclined}
      />,
    );
    return { onPaired, onDeclined };
  }

  it('shows the three plain-word lists from the server (R2.8)', () => {
    renderConsent(harness());

    for (const heading of CONSENT_HEADINGS) {
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
    }
    for (const sentence of [
      ...CLAIM.consent.recorded,
      ...CLAIM.consent.neverRecorded,
      ...CLAIM.consent.visibility,
    ]) {
      expect(screen.getByText(sentence)).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'I agree' })).toBeTruthy();
    expect(screen.getByRole('button', { name: "Don't agree" })).toBeTruthy();
  });

  it('"I agree" creates keys, completes, saves and shows the confirmation (R2.9, R5.1)', async () => {
    const h = harness();
    const { onPaired } = renderConsent(h);

    fireEvent.click(screen.getByRole('button', { name: 'I agree' }));

    expect(await screen.findByRole('heading', { name: PAIRED_TITLE })).toBeTruthy();
    expect(screen.getByText('Sharma Stores')).toBeTruthy();
    expect(screen.getByText('Ravi Kumar')).toBeTruthy();
    expect(h.client.complete).toHaveBeenCalledTimes(1);
    expect(h.client.complete.mock.calls[0][0].consentVersion).toBe(2);
    expect(h.store.save).toHaveBeenCalledWith(BOOTSTRAP);

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onPaired).toHaveBeenCalledWith(BOOTSTRAP);
  });

  it('"Don\'t agree" abandons the code and creates no pairing (R2.8)', async () => {
    const h = harness();
    const { onDeclined } = renderConsent(h);

    fireEvent.click(screen.getByRole('button', { name: "Don't agree" }));

    await waitFor(() => expect(onDeclined).toHaveBeenCalledTimes(1));
    expect(h.client.abandon).toHaveBeenCalledWith({ claimToken: CLAIM.claimToken });
    expect(h.client.complete).not.toHaveBeenCalled();
    expect(h.store.save).not.toHaveBeenCalled();
  });

  it('a refusal on complete stops the pairing and offers only Back', async () => {
    const h = harness({
      client: {
        complete: async () => {
          throw new ServerRefusal(422, SERVER_MESSAGES.HR_PAIRING_EMPLOYEE_EXITED);
        },
      },
    });
    const { onDeclined } = renderConsent(h);

    fireEvent.click(screen.getByRole('button', { name: 'I agree' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      SERVER_MESSAGES.HR_PAIRING_EMPLOYEE_EXITED,
    );
    expect(h.store.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(onDeclined).toHaveBeenCalledTimes(1);
  });
});

describe('ConsentScreen (reconsent seam)', () => {
  it('"I agree" calls onAgreeReconsent with the version instead of completing a pairing', async () => {
    const onAgreeReconsent = vi.fn(async (_version: number) => undefined);
    render(
      <ConsentScreen
        params={{ mode: 'reconsent', consent: CLAIM.consent }}
        onAgreeReconsent={onAgreeReconsent}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'I agree' }));

    await waitFor(() => expect(onAgreeReconsent).toHaveBeenCalledWith(2));
  });
});

describe('pairing screens on the kit (team-app-fixes R1)', () => {
  it('Pair has the top bar: its back arrow leaves pairing, and the title is the header', () => {
    const h = harness();
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );
    expect(screen.getByRole('heading', { name: STRINGS_EN['pairing.title'] })).toBeTruthy();
    fireEvent.click(screen.getByTestId('pair-back'));
    expect(h.onBack).toHaveBeenCalledTimes(1);
  });

  it('while the code is checked, Continue shows its busy state and the field is locked; no spinner over the screen', async () => {
    let answer: (claim: ClaimPairingResponse) => void = () => undefined;
    const h = harness({
      client: { claim: () => new Promise<ClaimPairingResponse>((resolve) => (answer = resolve)) },
    });
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );
    typeCode(CODE);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Continue' })).toHaveAttribute('aria-busy', 'true'),
    );
    expect(screen.getByLabelText('Pairing code')).toBeDisabled();
    expect(screen.queryByTestId('busy')).toBeNull();

    await waitFor(() => expect(h.client.claim).toHaveBeenCalled());
    answer(CLAIM);
    expect(await screen.findByTestId('screen-pair-confirm')).toBeTruthy();
  });

  it('"Is this you?" has the top bar and one primary button; "No" shows its busy state while the code is abandoned', async () => {
    let abandoned: () => void = () => undefined;
    const h = harness({
      client: {
        abandon: () =>
          new Promise<{ abandoned: boolean }>((resolve) => {
            abandoned = () => resolve({ abandoned: true });
          }),
      },
    });
    render(
      <PairScreen
        flow={h.flow}
        onIdentityConfirmed={h.onIdentityConfirmed}
        onBack={h.onBack}
        showScanner={false}
      />,
    );
    typeCode(CODE);
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByRole('heading', { name: STRINGS_EN['pairing.confirmTitle'] }),
    ).toBeTruthy();
    expect(screen.getByTestId('pair-back')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: "No, this isn't me" }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: "No, this isn't me" })).toHaveAttribute(
        'aria-busy',
        'true',
      ),
    );
    expect(screen.getByRole('button', { name: 'Yes, this is me' })).toBeDisabled();
    await waitFor(() => expect(h.client.abandon).toHaveBeenCalled());
    abandoned();
    expect(await screen.findByLabelText('Pairing code')).toHaveValue('');
  });

  it('Consent shows "I agree" busy while the pairing completes, then the paired screen whose back arrow continues', async () => {
    let complete: (b: PairingBootstrap) => void = () => undefined;
    const h = harness({
      client: { complete: () => new Promise<PairingBootstrap>((resolve) => (complete = resolve)) },
    });
    const onPaired = vi.fn();
    const onBack = vi.fn();
    render(
      <ConsentScreen
        params={{
          mode: 'pairing',
          claimToken: CLAIM.claimToken,
          code: CODE,
          consent: CLAIM.consent,
          shopName: CLAIM.shopName,
          employeeName: CLAIM.employeeName,
        }}
        flow={h.flow}
        onPaired={onPaired}
        onDeclined={vi.fn()}
        onBack={onBack}
      />,
    );
    expect(screen.getByText('Ravi Kumar at Sharma Stores. Please read, then choose.')).toBeTruthy();
    fireEvent.click(screen.getByTestId('consent-back'));
    expect(onBack).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'I agree' }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'I agree' })).toHaveAttribute('aria-busy', 'true'),
    );
    expect(screen.getByRole('button', { name: "Don't agree" })).toBeDisabled();

    await waitFor(() => expect(h.client.complete).toHaveBeenCalled());
    complete(BOOTSTRAP);
    expect(await screen.findByRole('heading', { name: PAIRED_TITLE })).toBeTruthy();
    fireEvent.click(screen.getByTestId('consent-back'));
    expect(onPaired).toHaveBeenCalledWith(BOOTSTRAP);
  });

  it('"Pairing stopped" has no Back text button: the top bar\u2019s arrow is the only way back', async () => {
    const h = harness({
      client: {
        complete: async () => {
          throw new ServerRefusal(422, SERVER_MESSAGES.HR_PAIRING_EMPLOYEE_EXITED);
        },
      },
    });
    const onDeclined = vi.fn();
    render(
      <ConsentScreen
        params={{
          mode: 'pairing',
          claimToken: CLAIM.claimToken,
          code: CODE,
          consent: CLAIM.consent,
          shopName: CLAIM.shopName,
          employeeName: CLAIM.employeeName,
        }}
        flow={h.flow}
        onDeclined={onDeclined}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'I agree' }));
    expect(
      await screen.findByRole('heading', { name: STRINGS_EN['consent.stoppedTitle'] }),
    ).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('consent-back'));
    expect(onDeclined).toHaveBeenCalledTimes(1);
  });
});
