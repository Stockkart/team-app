/**
 * Profile for a staff login with only Team tiles (an owner or manager with no employee record;
 * team-app-manager): the same look as the worker's Profile, with what such a login has. A header
 * card with the avatar, name, phone and e-mail; a details card with the shop and the role; then
 * Theme and Log out (confirmed first, `src/account/logout.ts`) in one list card; the app version.
 *
 * No Edit details, Leave this shop or Remove this phone: a staff account's name and phone are
 * changed on the web, it has no employee to leave, and it holds no attendance pairing.
 */
import { View } from 'react-native';

import { logout } from '../account/logout';
import type { ShellScreenProps } from '../app/screenProps';
import {
  AppText,
  Avatar,
  elevatedCard,
  ListCard,
  ListRow,
  ROW_HEIGHT,
  Screen,
} from '../components';
import { t, type StringId } from '../i18n';
import { useAvatarSource } from '../join/screenSupport';
import type { AccountProfile, StoredWorkerState } from '../state/authStore';
import { useTheme } from '../theme';
import { PROFILE_AVATAR_SIZE } from './ProfileScreen';
import { ThemeChoice } from './ThemeChoice';

export interface StaffProfileScreenProps extends ShellScreenProps {
  state: StoredWorkerState;
  profile: AccountProfile | null;
  onBack: () => void;
}

const ROLE_LABEL: Record<string, StringId> = {
  OWNER: 'staffRole.owner',
  ADMIN: 'staffRole.admin',
  MANAGER: 'staffRole.manager',
  CASHIER: 'staffRole.cashier',
};

export function StaffProfileScreen({
  deps,
  shell,
  state,
  profile,
  onBack,
}: StaffProfileScreenProps) {
  const { tokens, scheme } = useTheme();
  const avatar = useAvatarSource(deps.account, profile?.photoUrl);
  const name = profile?.name ?? '';
  const role = profile?.role && ROLE_LABEL[profile.role] ? t(ROLE_LABEL[profile.role]) : '';
  return (
    <Screen
      title={t('profile.title')}
      scroll
      onBack={onBack}
      backTestID="staff-profile-back"
      testID="screen-staff-profile"
    >
      <View
        style={{
          ...elevatedCard(tokens, scheme),
          padding: tokens.space.md,
          flexDirection: 'row',
          alignItems: 'center',
          marginBottom: tokens.space.md,
        }}
        testID="staff-profile-header"
      >
        <Avatar
          uri={avatar?.uri}
          headers={avatar?.headers}
          name={name}
          size={PROFILE_AVATAR_SIZE}
          variant="onSoft"
          testID="staff-profile-avatar"
        />
        <View style={{ marginLeft: tokens.space.md, flex: 1 }}>
          <AppText variant="heading" testID="staff-profile-name">
            {name}
          </AppText>
          {profile?.phone ? (
            <AppText
              color="textSecondary"
              style={{ marginTop: tokens.space.xs }}
              testID="staff-profile-phone"
            >
              {profile.phone}
            </AppText>
          ) : null}
          <AppText
            color="textSecondary"
            style={{ marginTop: tokens.space.xs }}
            testID="staff-profile-email"
          >
            {profile?.email ?? ''}
          </AppText>
        </View>
      </View>

      <View
        style={{
          ...elevatedCard(tokens, scheme),
          paddingHorizontal: tokens.space.md,
          marginBottom: tokens.space.md,
        }}
        testID="staff-profile-fields"
      >
        <Field
          label={t('profile.shop')}
          value={state.team?.shopName ?? state.shop?.shopName ?? ''}
        />
        <Field label={t('staffProfile.role')} value={role} last />
      </View>

      <ListCard testID="staff-profile-list">
        <ThemeChoice testID="staff-profile-theme" />
        <ListRow
          tone="danger"
          label={t('common.logOut')}
          confirm={{
            question: t('common.logOutQuestion'),
            explanation: t('common.logOutExplanation'),
            cancelLabel: t('common.cancel'),
          }}
          onPress={() => void logout(deps, shell)}
          last
          testID="staff-profile-log-out"
        />
      </ListCard>

      <AppText
        variant="secondary"
        color="textMuted"
        align="center"
        style={{ marginTop: tokens.space.md }}
      >
        {t('staffProfile.editOnWeb')}
      </AppText>
      <AppText
        variant="secondary"
        color="textMuted"
        align="center"
        style={{ marginTop: tokens.space.lg, marginBottom: tokens.space.md }}
        testID="staff-profile-version"
      >
        {t('profile.appVersion', { version: deps.appVersion })}
      </AppText>
    </Screen>
  );
}

/** One "label: value" row of the details card; TalkBack reads it as one element. */
function Field({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  const { tokens } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={value ? `${label}: ${value}` : label}
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        minHeight: ROW_HEIGHT,
        paddingVertical: tokens.space.sm,
        ...(last ? {} : { borderBottomWidth: 1, borderBottomColor: tokens.color.borderDefault }),
      }}
    >
      <AppText color="textSecondary" style={{ marginRight: tokens.space.md }}>
        {label}
      </AppText>
      <AppText style={{ flexShrink: 1, textAlign: 'right' }}>{value}</AppText>
    </View>
  );
}
