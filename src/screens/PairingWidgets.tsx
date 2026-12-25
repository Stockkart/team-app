/**
 * The pieces the pairing screens (`PairScreen`, `ConsentScreen`) share, on the component kit
 * (team-app-fixes R1): the "Shop / Employee" card, the consent lists and the notice card. Colours
 * come from the theme, texts from `t()`; the server's texts (refusals, consent sentences, names)
 * are shown word for word (R2.8, R2.14).
 */
import { View } from 'react-native';

import {
  AppText,
  ListCard,
  ListRow,
  StatusCard,
  talkbackLabel,
  type IconName,
} from '../components';
import { t } from '../i18n';
import { useTheme } from '../theme';

interface NamesCardProps {
  shopName: string;
  employeeName: string;
  testID?: string;
}

/** The shop and the employee a code belongs to, one row each (R2.6, R2.9). */
export function NamesCard({ shopName, employeeName, testID }: NamesCardProps) {
  return (
    <ListCard testID={testID}>
      <ListRow
        icon="store"
        label={shopName}
        line={t('pairing.shop')}
        accessibilityLabel={talkbackLabel(t('pairing.shop'), shopName)}
        testID="pair-shop-name"
      />
      <ListRow
        icon="person"
        label={employeeName}
        line={t('pairing.employee')}
        accessibilityLabel={talkbackLabel(t('pairing.employee'), employeeName)}
        last
        testID="pair-employee-name"
      />
    </ListCard>
  );
}

interface ConsentListProps {
  heading: string;
  sentences: readonly string[];
  icon: IconName;
  testID?: string;
}

/** A heading and one row per plain sentence of the consent text (R2.8). */
export function ConsentList({ heading, sentences, icon, testID }: ConsentListProps) {
  const { tokens } = useTheme();
  return (
    <View style={{ marginBottom: tokens.space.lg }} testID={testID}>
      <AppText
        variant="heading"
        accessibilityRole="header"
        style={{ marginBottom: tokens.space.sm }}
      >
        {heading}
      </AppText>
      <ListCard>
        {sentences.map((sentence, index) => (
          <ListRow
            key={sentence}
            icon={icon}
            label={sentence}
            last={index === sentences.length - 1}
          />
        ))}
      </ListCard>
    </View>
  );
}

interface PairingNoticeProps {
  message: string;
  /** `info` for the lockout countdown; `error` (default) for a refusal or no network. */
  tone?: 'info' | 'error';
  testID?: string;
}

/** One message the worker must read, announced when it appears (R2.14, R4.3). */
export function PairingNotice({ message, tone = 'error', testID }: PairingNoticeProps) {
  const { tokens } = useTheme();
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{ marginBottom: tokens.space.md }}
      testID={testID}
    >
      <StatusCard title={message} tone={tone === 'error' ? 'danger' : 'warning'} />
    </View>
  );
}
