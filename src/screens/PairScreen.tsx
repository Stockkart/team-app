/**
 * The app's first screen (R2.6): scan the QR code or type the 8 characters, then confirm "Yes,
 * this is me" against the shop and employee name the server returned. Every decision is made by
 * `PairingFlow` (`../pairing/PairingFlow.ts`); this file only renders its result unions:
 *
 * - a code with a character outside the alphabet is refused here, before any network call (R2.3);
 * - a phone without a strong biometric or secure hardware is told which setting to turn on and
 *   keeps the code (R2.7, R5.4);
 * - a server refusal shows its text word for word (R2.14); "no network" offers Retry;
 * - after 5 refused codes in 15 minutes the screen counts down the 15-minute wait (R2.5).
 *
 * "Yes, this is me" hands over to `ConsentScreen` through `onIdentityConfirmed`; "No, this isn't
 * me" abandons the code and returns to the code field.
 *
 * Drawn on the kit (team-app-fixes R1): `Screen` with the top bar (its back arrow is `onBack`), the
 * hint, the camera, the code `FormField`, the notice card and one `PrimaryButton` in the footer,
 * which shows its busy state while a request runs (no spinner over the screen).
 *
 * Route name and params are exported for the navigator (task 13.2):
 *
 * ```tsx
 * <Stack.Screen name={PAIR_ROUTE}>
 *   {({ navigation }) => (
 *     <PairScreen
 *       flow={pairingFlow}
 *       onIdentityConfirmed={(params) => navigation.navigate(CONSENT_ROUTE, params)}
 *     />
 *   )}
 * </Stack.Screen>
 * ```
 */
import { useCallback, useEffect, useState } from 'react';

import { PAIRING_CODE_LENGTH, normalisePairingCode } from '@stockkart/attendance-protocol';
import type { ClaimPairingResponse } from '@stockkart/attendance-protocol';

import { AppText, FormField, PrimaryButton, Screen, SecondaryButton } from '../components';
import { t } from '../i18n';
import { useTheme } from '../theme';
import { lockoutCountdown } from '../pairing/CodeAttemptLockout';
import type { PairingFlow, SubmitCodeResult } from '../pairing/PairingFlow';
import type { ConsentRouteParams } from './ConsentScreen';
import { NamesCard, PairingNotice } from './PairingWidgets';
import { QrScanner } from './QrScanner';

/** Route name in the root stack. */
export const PAIR_ROUTE = 'Pair' as const;

/** The `Pair` route takes no params. */
export type PairRouteParams = undefined;

/** The params `PairScreen` hands to the navigator for the `Consent` route. */
export type PairingConsentParams = Extract<ConsentRouteParams, { mode: 'pairing' }>;

interface PairScreenProps {
  flow: PairingFlow;
  /** "Yes, this is me": open `ConsentScreen` with these params. */
  onIdentityConfirmed: (params: PairingConsentParams) => void;
  /** The top bar's back arrow: leave pairing (the hardware back does the same, `backAction`). */
  onBack: () => void;
  /** Hide the camera (tests, or a phone without one). Default: shown. */
  showScanner?: boolean;
  /**
   * Stockkart Team (worker-app R7.2): the names "Yes, this is me" shows are the signed-in account's own
   * name and shop as the app knows them, not the ones the code's claim answer carries. When given,
   * these replace `claim.shopName` / `claim.employeeName` on the screen and in the consent params.
   */
  identity?: { shopName: string; employeeName: string };
}

type Notice = { message: string; retry: boolean } | null;

type Phase =
  | { kind: 'enter' }
  | { kind: 'busy' }
  | { kind: 'confirm'; code: string; claim: ClaimPairingResponse; declining?: boolean };

/** Longest text the field accepts: 8 characters plus separators the worker may type ("ABCD-EFGH"). */
const INPUT_MAX_LENGTH = PAIRING_CODE_LENGTH + 3;

export function PairScreen({
  flow,
  onIdentityConfirmed,
  onBack,
  showScanner = true,
  identity,
}: PairScreenProps) {
  const { tokens } = useTheme();
  const [typed, setTyped] = useState('');
  const [phase, setPhase] = useState<Phase>({ kind: 'enter' });
  const [notice, setNotice] = useState<Notice>(null);
  const [lockRemainingMs, setLockRemainingMs] = useState(() => flow.lockoutRemainingMs());
  const locked = lockRemainingMs > 0;

  // R2.5: tick the countdown once a second while locked; clear the notice when the lock ends.
  useEffect(() => {
    if (!locked) {
      return;
    }
    const timer = setInterval(() => {
      const left = flow.lockoutRemainingMs();
      setLockRemainingMs(left);
      if (left <= 0) {
        setNotice(null);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [flow, locked]);

  const submit = useCallback(
    async (text: string) => {
      if (phase.kind === 'busy') {
        return;
      }
      setPhase({ kind: 'busy' });
      setNotice(null);
      let result: SubmitCodeResult;
      try {
        result = await flow.submitCode(text);
      } catch (error) {
        setPhase({ kind: 'enter' });
        setNotice({
          message:
            error instanceof Error && error.message
              ? error.message
              : t('common.somethingWentWrong'),
          retry: true,
        });
        return;
      }
      switch (result.kind) {
        case 'claimed':
          setPhase({ kind: 'confirm', code: result.code, claim: result.claim });
          return;
        case 'locked':
          setLockRemainingMs(result.remainingMs);
          setPhase({ kind: 'enter' });
          setNotice({ message: result.message, retry: false });
          return;
        case 'not_reachable':
          setPhase({ kind: 'enter' });
          setNotice({ message: result.message, retry: true });
          return;
        case 'invalid_code':
        case 'phone_not_ready':
        case 'refused':
          // The code stays in the field (R2.7, R2.14) so the worker can fix it or retry later.
          setPhase({ kind: 'enter' });
          setNotice({ message: result.message, retry: false });
          return;
      }
    },
    [flow, phase.kind],
  );

  const onScanned = useCallback(
    (payload: string) => {
      const code = flow.parseCode(payload);
      if (code) {
        setTyped(code);
      }
      void submit(payload);
    },
    [flow, submit],
  );

  async function declineIdentity(confirm: Extract<Phase, { kind: 'confirm' }>) {
    setPhase({ ...confirm, declining: true });
    await flow.decline(confirm.claim.claimToken);
    setTyped('');
    setNotice(null);
    setPhase({ kind: 'enter' });
  }

  if (phase.kind === 'confirm') {
    const { claim, code } = phase;
    const shopName = identity?.shopName ?? claim.shopName;
    const employeeName = identity?.employeeName ?? claim.employeeName;
    const declining = phase.declining === true;
    return (
      <Screen
        title={t('pairing.confirmTitle')}
        scroll
        onBack={onBack}
        backTestID="pair-back"
        footer={
          <PrimaryButton
            label={t('pairing.yesThisIsMe')}
            disabled={declining}
            onPress={() =>
              onIdentityConfirmed({
                mode: 'pairing',
                claimToken: claim.claimToken,
                code,
                consent: claim.consent,
                shopName,
                employeeName,
              })
            }
            testID="pair-yes"
          />
        }
        testID="screen-pair-confirm"
      >
        <NamesCard shopName={shopName} employeeName={employeeName} testID="pair-names" />
        <SecondaryButton
          label={t('pairing.notMe')}
          loading={declining}
          onPress={() => {
            void declineIdentity(phase);
          }}
          style={{ marginTop: tokens.space.md }}
          testID="pair-not-me"
        />
      </Screen>
    );
  }

  const busy = phase.kind === 'busy';
  const noticeText = locked ? lockoutCountdown(lockRemainingMs) : notice?.message;
  const canSubmit = !busy && !locked && normalisePairingCode(typed).length > 0;

  return (
    <Screen
      title={t('pairing.title')}
      scroll
      onBack={onBack}
      backTestID="pair-back"
      footer={
        <PrimaryButton
          label={notice?.retry ? t('pairing.retry') : t('pairing.continue')}
          disabled={!canSubmit}
          loading={busy}
          onPress={() => {
            void submit(typed);
          }}
          testID="pair-continue"
        />
      }
      testID="screen-pair"
    >
      <AppText color="textSecondary" style={{ marginBottom: tokens.space.md }} testID="pair-hint">
        {t('pairing.hint')}
      </AppText>
      {showScanner ? <QrScanner onScanned={onScanned} paused={busy || locked} /> : null}
      <FormField
        label={t('pairing.codeLabel')}
        placeholder={t('pairing.codePlaceholder')}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={INPUT_MAX_LENGTH}
        editable={!busy && !locked}
        returnKeyType="go"
        onSubmitEditing={() => {
          if (canSubmit) {
            void submit(typed);
          }
        }}
        testID="pairing-code"
      />
      {noticeText ? (
        <PairingNotice message={noticeText} tone={locked ? 'info' : 'error'} testID="pair-notice" />
      ) : null}
    </Screen>
  );
}
