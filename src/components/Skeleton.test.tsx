import { cleanup, screen } from '@testing-library/react';
import { View } from 'react-native';
import { afterEach, describe, expect, it } from 'vitest';

import { styleOf } from '../../test-support/react-native-dom';
import { SCHEMES, renderThemed } from '../../test-support/render';
import { tokenNameOf } from '../../test-support/tokens';
import { t } from '../i18n';
import { TOKENS } from '../theme';
import { SkeletonBlock, SkeletonDayCards, SkeletonList } from './Skeleton';

afterEach(cleanup);

describe('Skeleton placeholders (team-app-ux U2)', () => {
  it.each(SCHEMES)('in %s: a list card with the rows asked, one "Loading" element', (scheme) => {
    renderThemed(<SkeletonList rows={3} testID="sk" />, scheme);
    const placeholder = screen.getByTestId('sk');
    expect(placeholder.getAttribute('aria-label')).toBe(t('common.loading'));
    expect(placeholder.getAttribute('aria-busy')).toBe('true');
    const card = placeholder.firstElementChild as Element;
    expect(tokenNameOf(TOKENS[scheme], styleOf(card).backgroundColor)).toContain('bgElevated');
    expect(card.children).toHaveLength(3);
    // Each row: a title bar and a shorter line, in bgMuted.
    const bars = card.children[0].querySelectorAll('div');
    const fills = Array.from(bars)
      .map((b) => styleOf(b).backgroundColor)
      .filter(Boolean)
      .map((c) => tokenNameOf(TOKENS[scheme], c));
    expect(fills).toHaveLength(2);
    expect(fills.every((names) => names.includes('bgMuted'))).toBe(true);
  });

  it('draws History day cards with a date bar and two punch rows each', () => {
    renderThemed(<SkeletonDayCards days={2} testID="days" />);
    const cards = screen.getByTestId('days').children;
    expect(cards).toHaveLength(2);
    expect(cards[0].children).toHaveLength(3);
  });

  it('a block on the canvas uses bgSurface and is round when asked', () => {
    renderThemed(
      <View testID="holder">
        <SkeletonBlock width={200} height={200} onCanvas />
      </View>,
    );
    const style = styleOf(screen.getByTestId('holder').firstElementChild as Element);
    expect(style.width).toBe(200);
    expect(style.borderRadius).toBe(100);
    expect(tokenNameOf(TOKENS.light, style.backgroundColor)).toContain('bgSurface');
  });
});
