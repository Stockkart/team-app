/**
 * Edit details (worker-app R8.2, R8.3, R1.2, R1.7, R6.7; design "Screen inventory"): the worker's
 * name, phone and photo, and **Save**. The e-mail is not editable from the app.
 *
 * Save, in order and only after the fields pass the R1.2 rules on the phone:
 *
 * 1. `PUT /hr/worker/profile {name, phone}` when either changed (and is not already the change
 *    waiting for approval). With a linked employee nothing is applied yet: the server opens a
 *    change request for an approver (team-app-fixes R10) and the screen stays, showing "Waiting
 *    for approval" with the requested values and **Withdraw request**. Without an employee the
 *    account changes at once, as before (R8.2).
 * 2. The photo: a new pick → `PUT /users/me/photo` (already square, ≤ 512 × 512, ≤ 300 KB, R1.7);
 *    "Remove photo" on the stored one → `DELETE /users/me/photo`; otherwise nothing.
 * 3. Each step that succeeded is written to the account store at once, so a failure in a later step
 *    leaves the phone agreeing with the server about the earlier ones.
 *
 * The waiting change is read on open (`GET /hr/worker/profile` → `pendingChange`; a placeholder
 * pulses meanwhile) and can be withdrawn (`POST /hr/worker/profile/change-request/withdraw`).
 *
 * Then the shell re-resolves and `onDone` returns to Profile; the screen stays when a change now
 * waits for approval. While the server is not reachable the save is refused with "Couldn't reach
 * Stockkart. Your details were not changed." and nothing is changed on the phone (R6.7); a
 * refusal is shown word for word; a 401 goes to the shell (R9.3).
 *
 * The screen imports no Expo module and no navigator: `deps` and `shell` come as props.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { normalisePhone, type ProfileChangeRequestResponse } from '@stockkart/attendance-protocol';

import type { ShellScreenProps } from '../app/screenProps';
import { PhotoField } from '../account/PhotoField';
import type { PreparedPhoto } from '../account/photo';
import { accountErrorText } from '../account/session';
import { validateName, validatePhone } from '../account/validation';
import {
  AppText,
  FormField,
  PrimaryButton,
  Screen,
  SkeletonList,
  StatusCard,
  TextButton,
} from '../components';
import { t } from '../i18n';
import { useAvatarSource } from '../join/screenSupport';
import type { AccountProfile } from '../state/authStore';
import { useTheme } from '../theme';

export interface EditDetailsScreenProps extends ShellScreenProps {
  profile: AccountProfile | null;
  /** Saved or cancelled: back to Profile. */
  onDone: () => void;
}

/** What Save does with the photo (see the module note). */
export type PhotoChange =
  | { kind: 'keep' }
  | { kind: 'replace'; photo: PreparedPhoto }
  | { kind: 'remove' };

/** "Name: Priya S · Phone: 9876543211": the requested values that differ from before. Pure. */
export function pendingLine(change: ProfileChangeRequestResponse): string {
  const { requested, before } = change;
  const name = requested.name && requested.name !== before.name ? requested.name : null;
  const phone = requested.phone && requested.phone !== before.phone ? requested.phone : null;
  if (name && phone) {
    return t('editDetails.pendingBoth', { name, phone });
  }
  if (phone) {
    return t('editDetails.pendingPhone', { phone });
  }
  return t('editDetails.pendingName', { name: name ?? requested.name ?? '' });
}

export function EditDetailsScreen({ deps, shell, profile, onDone }: EditDetailsScreenProps) {
  const { tokens } = useTheme();
  const [name, setName] = useState(profile?.name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [photoChange, setPhotoChange] = useState<PhotoChange>({ kind: 'keep' });
  const [nameError, setNameError] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** The change waiting for approval; undefined until the server answered. */
  const [pending, setPending] = useState<ProfileChangeRequestResponse | null | undefined>(
    undefined,
  );
  const [withdrawing, setWithdrawing] = useState(false);
  const live = useRef(true);
  useEffect(
    () => () => {
      live.current = false;
    },
    [],
  );

  useEffect(() => {
    deps.account
      .profile()
      .then((answer) => {
        if (live.current) {
          setPending(answer.pendingChange ?? null);
        }
      })
      .catch((error: unknown) => {
        // Not reachable: nothing known to be waiting; Save still says if it cannot be sent.
        if (!shell.handleError(error) && live.current) {
          setPending(null);
        }
      });
  }, [deps.account, shell]);

  const existing = useAvatarSource(
    deps.account,
    photoChange.kind === 'keep' ? profile?.photoUrl : undefined,
  );

  const save = useCallback(async () => {
    if (busy) {
      return;
    }
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();
    const nameProblem = validateName(trimmedName);
    const phoneProblem = validatePhone(trimmedPhone);
    setNameError(nameProblem ? t(nameProblem) : null);
    setPhoneError(phoneProblem ? t(phoneProblem) : null);
    if (nameProblem || phoneProblem) {
      return;
    }
    setMessage(null);
    setNotice(null);
    setBusy(true);
    try {
      const detailsChanged =
        trimmedName !== profile?.name || trimmedPhone !== (profile?.phone ?? '');
      const alreadyWaiting =
        pending != null &&
        (pending.requested.name ?? profile?.name) === trimmedName &&
        normalisePhone(pending.requested.phone ?? profile?.phone) === normalisePhone(trimmedPhone);
      let waiting: ProfileChangeRequestResponse | null = null;
      if (detailsChanged && !alreadyWaiting) {
        const saved = await deps.account.updateProfile({ name: trimmedName, phone: trimmedPhone });
        waiting = saved.pendingChange ?? null;
        setPending(waiting);
        if (waiting == null) {
          // No employee to approve for (or the values in force sent again): applied at once.
          await deps.authStore.updateProfile({
            name: saved.name,
            phone: saved.phone ?? trimmedPhone,
          });
        }
      }
      if (photoChange.kind === 'replace') {
        const uploaded = await deps.account.uploadPhoto({
          uri: photoChange.photo.uri,
          contentType: photoChange.photo.contentType,
        });
        await deps.authStore.updateProfile({ photoUrl: uploaded.photoUrl });
      } else if (photoChange.kind === 'remove') {
        await deps.account.deletePhoto();
        await deps.authStore.updateProfile({ photoUrl: undefined });
      }
      setPhotoChange({ kind: 'keep' });
      await shell.refresh();
      if (waiting != null) {
        setNotice(t('editDetails.sentForApproval'));
        return;
      }
      onDone();
    } catch (error) {
      if (!shell.handleError(error)) {
        setMessage(accountErrorText(error, t('editDetails.notReachable')));
      }
    } finally {
      setBusy(false);
    }
  }, [busy, deps, name, onDone, pending, phone, photoChange, profile, shell]);

  const withdraw = useCallback(async () => {
    if (withdrawing) {
      return;
    }
    setWithdrawing(true);
    setMessage(null);
    try {
      await deps.account.withdrawProfileChange();
      if (live.current) {
        setPending(null);
        setNotice(t('editDetails.withdrawn'));
      }
    } catch (error) {
      if (!shell.handleError(error) && live.current) {
        setMessage(accountErrorText(error, t('common.notReachable')));
      }
    } finally {
      if (live.current) {
        setWithdrawing(false);
      }
    }
  }, [deps.account, shell, withdrawing]);

  return (
    <Screen
      title={t('editDetails.title')}
      scroll
      onBack={onDone}
      backTestID="edit-details-back"
      footer={
        <PrimaryButton
          label={t('editDetails.save')}
          onPress={() => void save()}
          loading={busy}
          testID="edit-details-save"
        />
      }
      testID="screen-edit-details"
    >
      {pending === undefined ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <SkeletonList rows={1} testID="edit-details-pending-loading" />
        </View>
      ) : null}
      {pending ? (
        <View style={{ marginBottom: tokens.space.md }}>
          <StatusCard
            title={t('editDetails.pendingTitle')}
            line={pendingLine(pending)}
            tone="warning"
            icon="hourglass"
            action={
              <TextButton
                link
                label={t('editDetails.withdraw')}
                onPress={() => void withdraw()}
                loading={withdrawing}
                disabled={busy}
                testID="edit-details-withdraw"
              />
            }
            testID="edit-details-pending"
          />
        </View>
      ) : null}
      {notice ? (
        <AppText
          variant="secondary"
          accessibilityLiveRegion="polite"
          style={{ marginBottom: tokens.space.md }}
          testID="edit-details-notice"
        >
          {notice}
        </AppText>
      ) : null}
      <FormField
        label={t('createAccount.fullName')}
        value={name}
        onChangeText={(text) => {
          setName(text);
          setNameError(null);
        }}
        error={nameError ?? undefined}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        editable={!busy}
        testID="edit-details-name"
      />
      <FormField
        label={t('createAccount.phone')}
        value={phone}
        onChangeText={(text) => {
          setPhone(text);
          setPhoneError(null);
        }}
        error={phoneError ?? undefined}
        helper={t('createAccount.phoneHelper')}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        returnKeyType="done"
        onSubmitEditing={() => void save()}
        editable={!busy}
        testID="edit-details-phone"
      />
      <PhotoField
        name={name}
        photo={photoChange.kind === 'replace' ? photoChange.photo : null}
        onChange={(photo) => setPhotoChange(photo ? { kind: 'replace', photo } : { kind: 'keep' })}
        existing={photoChange.kind === 'keep' ? existing : undefined}
        onRemoveExisting={() => setPhotoChange({ kind: 'remove' })}
        modules={deps.photo}
        disabled={busy}
        testID="edit-details-photo"
      />
      {message ? (
        <AppText
          variant="secondary"
          color="danger"
          accessibilityLiveRegion="polite"
          style={{ marginBottom: tokens.space.md }}
          testID="edit-details-message"
        >
          {message}
        </AppText>
      ) : null}
      <View style={{ marginBottom: tokens.space.sm }}>
        <TextButton
          label={t('common.cancel')}
          onPress={onDone}
          disabled={busy}
          testID="edit-details-cancel"
        />
      </View>
    </Screen>
  );
}
