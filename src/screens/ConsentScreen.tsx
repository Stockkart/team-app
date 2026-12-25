/**
 * Consent screen (R2.8, R2.9, R9.13). Two modes behind one route:
 *
 * - `pairing`: reached from `PairScreen` after "Yes, this is me". Shows the consent version the
 *   server returned on `claim` as three plain-word lists. "I agree" → `PairingFlow.agree()`
 *   (keys in secure hardware → `complete` → `pairingStore.save()`) → confirmation with the shop
 *   and employee name → `onPaired`. "Don't agree" → `PairingFlow.decline()` (the code is
 *   invalidated) → `onDeclined`.
 * - `reconsent` (task 13.3): the app opens this screen first when `GET /me` reports a newer
 *   `RECONSENT_REQUIRED` version. "I agree" → `onAgreeReconsent(version)` (the caller posts
 *   `/consent` and updates the stored version); "Don't agree" → `onDeclineReconsent`. This screen
 *   decides nothing in that mode beyond showing the text.
 *
 * Drawn on the kit (team-app-fixes R1): `Screen` with the top bar (`onBack`), the consent lists as
 * cards, one `PrimaryButton` in the footer with its busy state while the pairing completes (no
 * spinner over the screen). "Pairing stopped" keeps only the top bar's back arrow.
 *
 * Route name and params are exported for the navigator (task 13.2):
 *
 * ```tsx
 * <Stack.Screen name={CONSENT_ROUTE}>
 *   {({ route, navigation }) => (
 *     <ConsentScreen
 *       params={route.params}
 *       flow={deps.workerPairingFlow}
 *       onPaired={() => navigation.reset({ index: 0, routes: [{ name: 'Home' }] })}
 *       onDeclined={() => navigation.popToTop()}
 *       onAgreeReconsent={...}
 *     />
 *   )}
 * </Stack.Screen>
 * ```
 */
import { useState } from 'react';

import type { ConsentVersion, PairingBootstrap } from '@stockkart/attendance-protocol';

import { AppText, PrimaryButton, Screen, TextButton } from '../components';
import { t } from '../i18n';
import type { AgreeResult, PairingFlow } from '../pairing/PairingFlow';
import { useTheme } from '../theme';
import { ConsentList, NamesCard, PairingNotice } from './PairingWidgets';

/** Route name in the root stack. */
export const CONSENT_ROUTE = 'Consent' as const;

/** Params of the `Consent` route. */
export type ConsentRouteParams =
  | {
      mode: 'pairing';
      claimToken: string;
      /** The normalised code the claim was made with; kept so a refusal can name the problem. */
      code: string;
      consent: ConsentVersion;
      shopName: string;
      employeeName: string;
    }
  | {
      mode: 'reconsent';
      consent: ConsentVersion;
    };

interface ConsentScreenProps {
  params: ConsentRouteParams;
  /** Needed in `pairing` mode; may be omitted in `reconsent` mode. */
  flow?: PairingFlow;
  /** `pairing` mode: "Continue" on the confirmation screen. */
  onPaired?: (pairing: PairingBootstrap) => void;
  /** `pairing` mode: "Don't agree", or "Back" after a refusal; the caller returns to `Pair`. */
  onDeclined?: () => void;
  /** `reconsent` mode (task 13.3): post `/consent` for `version`. Rejections are shown as a notice. */
  onAgreeReconsent?: (version: number) => Promise<void>;
  /** `reconsent` mode (task 13.3): "Don't agree". */
  onDeclineReconsent?: () => void;
  /** The top bar's back arrow (the hardware back does the same, `backAction`). */
  onBack?: () => void;
}

type Phase =
  | { kind: 'consent'; notice: string | null; retry: boolean }
  | { kind: 'busy'; action: 'agree' | 'decline' }
  | { kind: 'paired'; pairing: PairingBootstrap }
  /** The pairing cannot go on (code expired, phone not fit); only "Back" remains. */
  | { kind: 'stopped'; message: string };

export function ConsentScreen({
  params,
  flow,
  onPaired,
  onDeclined,
  onAgreeReconsent,
  onDeclineReconsent,
  onBack,
}: ConsentScreenProps) {
  const { tokens } = useTheme();
  const [phase, setPhase] = useState<Phase>({ kind: 'consent', notice: null, retry: false });
  const consent = params.consent;

  async function agree() {
    setPhase({ kind: 'busy', action: 'agree' });
    if (params.mode === 'reconsent') {
      // ---- re-consent seam (task 13.3): the caller posts /consent and moves on. ----
      try {
        await onAgreeReconsent?.(consent.version);
      } catch (error) {
        setPhase({
          kind: 'consent',
          notice: error instanceof Error && error.message ? error.message : t('consent.saveFailed'),
          retry: true,
        });
      }
      return;
    }
    if (!flow) {
      throw new Error('ConsentScreen in pairing mode needs a PairingFlow');
    }
    const result: AgreeResult = await flow.agree(params.claimToken, consent.version);
    switch (result.kind) {
      case 'paired':
        setPhase({ kind: 'paired', pairing: result.pairing });
        return;
      case 'not_reachable':
        setPhase({ kind: 'consent', notice: result.message, retry: true });
        return;
      case 'phone_not_ready':
      case 'refused':
        setPhase({ kind: 'stopped', message: result.message });
        return;
    }
  }

  async function decline() {
    if (params.mode === 'reconsent') {
      onDeclineReconsent?.();
      return;
    }
    setPhase({ kind: 'busy', action: 'decline' });
    await flow?.decline(params.claimToken);
    onDeclined?.();
  }

  const back = onBack ?? onDeclined ?? onDeclineReconsent ?? (() => undefined);

  if (phase.kind === 'paired') {
    const { pairing } = phase;
    const done = () => onPaired?.(pairing);
    return (
      <Screen
        title={t('consent.pairedTitle')}
        scroll
        onBack={done}
        backTestID="consent-back"
        footer={
          <PrimaryButton label={t('consent.continue')} onPress={done} testID="consent-continue" />
        }
        testID="screen-paired"
      >
        <NamesCard shopName={pairing.shopName} employeeName={pairing.employeeName} />
        <AppText color="textSecondary" style={{ marginTop: tokens.space.md }}>
          {t('consent.pairedLine')}
        </AppText>
      </Screen>
    );
  }

  if (phase.kind === 'stopped') {
    return (
      <Screen
        title={t('consent.stoppedTitle')}
        scroll
        onBack={() => onDeclined?.()}
        backTestID="consent-back"
        testID="screen-pairing-stopped"
      >
        <PairingNotice message={phase.message} />
      </Screen>
    );
  }

  const busy = phase.kind === 'busy' ? phase.action : null;
  const notice = phase.kind === 'consent' ? phase.notice : null;
  const retry = phase.kind === 'consent' && phase.retry;

  return (
    <Screen
      title={params.mode === 'pairing' ? t('consent.title') : t('consent.reconsentTitle')}
      scroll
      onBack={back}
      backTestID="consent-back"
      footer={
        <>
          <PrimaryButton
            label={retry ? t('consent.retry') : t('consent.agree')}
            loading={busy === 'agree'}
            disabled={busy !== null}
            onPress={() => {
              void agree();
            }}
            testID="consent-agree"
          />
          <TextButton
            label={t('consent.decline')}
            loading={busy === 'decline'}
            disabled={busy !== null}
            onPress={() => {
              void decline();
            }}
            style={{ marginTop: tokens.space.sm }}
            testID="consent-decline"
          />
        </>
      }
      testID="screen-consent"
    >
      <AppText color="textSecondary" style={{ marginBottom: tokens.space.lg }}>
        {params.mode === 'pairing'
          ? t('consent.intro', { name: params.employeeName, shop: params.shopName })
          : t('consent.reconsentIntro')}
      </AppText>
      <ConsentList heading={t('consent.recorded')} sentences={consent.recorded} icon="check" />
      <ConsentList
        heading={t('consent.neverRecorded')}
        sentences={consent.neverRecorded}
        icon="cross"
      />
      <ConsentList heading={t('consent.visibility')} sentences={consent.visibility} icon="person" />
      {notice ? <PairingNotice message={notice} /> : null}
    </Screen>
  );
}
