/**
 * Scan staff card, for staff without a phone: a manager (MARK_ATTENDANCE) scans the printed QR card,
 * checks that the name is the person in front of them, and confirms the check-in or check-out.
 *
 * Three views in one route: the camera, "Check the person", and the result. The scan stores nothing;
 * confirming sends the direction that was shown, which the server refuses when it is no longer the
 * next one, and one `punchId` per scan, so pressing again after a lost answer stores it once. The
 * card's text stays in this screen's state and is never saved on the phone.
 *
 * After a refusal the card must be scanned again; with no network the person stays on the screen to
 * try again. Errors go through `teamErrorText` (401 → shell, 403 → the state is read again).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import type { ScannedStaffCardResponse } from '@stockkart/attendance-protocol';

import { isServerRefusal } from '../api/transport';
import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
  Avatar,
  elevatedCard,
  PrimaryButton,
  Screen,
  SecondaryButton,
  StatusCard,
} from '../components';
import { firstNameOf } from '../home/greeting';
import { statusLine } from '../home/statusLine';
import { t } from '../i18n';
import { QrScanner } from '../screens/QrScanner';
import { teamErrorText } from '../team/teamErrors';
import { useTheme } from '../theme';
import { punchRefused, punchStored } from '../theme/haptics';

export interface ScanCardModuleProps extends ShellScreenProps {
  /** Who is scanning, for the line under the result. */
  managerName?: string;
  onBack: () => void;
}

type View_ =
  | { kind: 'scan' }
  | { kind: 'check'; card: string; punchId: string; person: ScannedStaffCardResponse }
  | { kind: 'done'; person: ScannedStaffCardResponse };

const CAMERA_HEIGHT = 340;
const PERSON_AVATAR_SIZE = 96;

export function ScanCardModule({ deps, shell, managerName, onBack }: ScanCardModuleProps) {
  const [view, setView] = useState<View_>({ kind: 'scan' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  /** Runs one call; true when it went through. */
  const attempt = useCallback(
    async (call: () => Promise<void>, onRefused?: () => void) => {
      setBusy(true);
      setError(null);
      try {
        await call();
      } catch (e) {
        void punchRefused();
        const sentence = teamErrorText(e, shell);
        if (live.current) {
          setError(sentence);
          if (isServerRefusal(e)) {
            onRefused?.();
          }
        }
      } finally {
        if (live.current) {
          setBusy(false);
        }
      }
    },
    [shell],
  );

  const scanAgain = () => {
    setError(null);
    setView({ kind: 'scan' });
  };

  const onScanned = (card: string) =>
    void attempt(async () => {
      const person = await deps.account.teamScanCard(card);
      if (live.current) {
        setView({ kind: 'check', card, punchId: deps.randomUUID(), person });
      }
    });

  if (view.kind === 'check') {
    const { card, punchId, person } = view;
    const confirm = () =>
      void attempt(
        async () => {
          const saved = await deps.account.teamPunchCard({
            card,
            direction: person.nextDirection,
            punchId,
          });
          void punchStored();
          if (live.current) {
            setView({ kind: 'done', person: saved });
          }
        },
        () => setView({ kind: 'scan' }),
      );
    return (
      <CheckPerson
        person={person}
        busy={busy}
        error={error}
        onConfirm={confirm}
        onBack={scanAgain}
      />
    );
  }
  if (view.kind === 'done') {
    return (
      <ScanDone person={view.person} managerName={managerName} onNext={scanAgain} onBack={onBack} />
    );
  }
  return (
    <Screen
      title={t('teamModule.scanCard')}
      scroll
      onBack={onBack}
      backTestID="scan-card-back"
      testID="screen-scan-card"
    >
      {/* After a failure the camera waits: a card still in view must not be sent again and again. */}
      {error ? (
        <StatusCard
          title={error}
          tone="danger"
          action={<SecondaryButton label={t('scanCard.again')} onPress={scanAgain} />}
        />
      ) : (
        <>
          <QrScanner
            onScanned={onScanned}
            paused={busy}
            height={CAMERA_HEIGHT}
            permissionLine={t('scanCard.allowCameraLine')}
          />
          <AppText color="textSecondary" align="center">
            {t('scanCard.hint')}
          </AppText>
        </>
      )}
    </Screen>
  );
}

export interface CheckPersonProps {
  person: ScannedStaffCardResponse;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onBack: () => void;
}

/** "Check the person": whose card it is and what confirming does. */
export function CheckPerson({ person, busy, error, onConfirm, onBack }: CheckPersonProps) {
  const { tokens, scheme } = useTheme();
  const name = firstNameOf(person.name);
  const sessions = person.sessions;
  const state = statusLine({
    in: sessions[0]?.in ?? null,
    out: sessions[sessions.length - 1]?.out ?? null,
    nextDirection: person.nextDirection,
    sessions,
  });
  return (
    <Screen
      title={t('scanCard.checkTitle')}
      scroll
      onBack={onBack}
      backTestID="scan-card-check-back"
      testID="screen-scan-card-check"
    >
      {error ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard title={error} tone="danger" />
        </View>
      ) : null}
      <View
        style={{
          ...elevatedCard(tokens, scheme),
          padding: tokens.space.md,
          alignItems: 'center',
          gap: tokens.space.sm,
        }}
      >
        <Avatar name={person.name} size={PERSON_AVATAR_SIZE} />
        <AppText variant="title" align="center" accessibilityRole="header">
          {person.name}
        </AppText>
        <AppText color="textSecondary" align="center">
          {t('scanCard.codeAndState', { code: person.code, state })}
        </AppText>
        {person.reason ? (
          <StatusCard title={person.reason} tone="warning" />
        ) : (
          <>
            <AppText align="center" style={{ marginVertical: tokens.space.sm }}>
              {t('scanCard.question')}
            </AppText>
            <PrimaryButton
              label={
                person.nextDirection === 'IN'
                  ? t('scanCard.checkIn', { name })
                  : t('scanCard.checkOut', { name })
              }
              onPress={onConfirm}
              loading={busy}
            />
          </>
        )}
        <SecondaryButton label={t('scanCard.notThisPerson')} onPress={onBack} disabled={busy} />
      </View>
    </Screen>
  );
}

export interface ScanDoneProps {
  person: ScannedStaffCardResponse;
  managerName?: string;
  onNext: () => void;
  onBack: () => void;
}

/** The stored check-in or check-out, and the way to the next card. */
export function ScanDone({ person, managerName, onNext, onBack }: ScanDoneProps) {
  const { tokens } = useTheme();
  const name = firstNameOf(person.name);
  return (
    <Screen
      title={t('teamModule.scanCard')}
      scroll
      onBack={onBack}
      backTestID="scan-card-back"
      testID="screen-scan-card-done"
    >
      <StatusCard
        title={
          person.punched === 'OUT'
            ? t('scanCard.checkedOut', { name })
            : t('scanCard.checkedIn', { name })
        }
        line={
          managerName
            ? t('scanCard.scannedBy', { time: person.time, name: firstNameOf(managerName) })
            : person.time
        }
        tone="success"
      />
      <View style={{ marginTop: tokens.space.md, gap: tokens.space.sm }}>
        <PrimaryButton label={t('scanCard.next')} onPress={onNext} />
        <SecondaryButton label={t('calendar.done')} onPress={onBack} />
      </View>
    </Screen>
  );
}
