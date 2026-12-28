/**
 * A row of tappable filter pills with counts ("All 4", "Leave 2"), one selected (team-app-manager
 * R2.2, R3.2). Wraps to a second line on a narrow phone rather than scrolling sideways.
 */
import { Pressable, View } from 'react-native';

import { AppText } from '../components';
import { useTheme } from '../theme';

export interface FilterOption<K extends string> {
  key: K;
  label: string;
  count?: number;
}

export interface FilterChipsProps<K extends string> {
  options: readonly FilterOption<K>[];
  selected: K;
  onSelect: (key: K) => void;
  testID?: string;
}

export function FilterChips<K extends string>({
  options,
  selected,
  onSelect,
  testID,
}: FilterChipsProps<K>) {
  const { tokens } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: tokens.space.xs,
        marginBottom: tokens.space.md,
      }}
      testID={testID}
    >
      {options.map((o) => {
        const on = o.key === selected;
        const text = o.count == null ? o.label : `${o.label} ${o.count}`;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={text}
            onPress={() => onSelect(o.key)}
            style={{
              minHeight: 36,
              justifyContent: 'center',
              paddingHorizontal: tokens.space.md,
              borderRadius: tokens.radius.pill,
              borderWidth: 1,
              borderColor: on ? tokens.color.brand : tokens.color.borderStrong,
              backgroundColor: on ? tokens.color.brandSoft : tokens.color.bgElevated,
            }}
            testID={testID ? `${testID}-${o.key.toLowerCase()}` : undefined}
          >
            <AppText variant="secondary" color={on ? 'brand' : 'textPrimary'}>
              {text}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
