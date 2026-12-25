import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { styleOf } from '../../test-support/react-native-dom';
import { SCHEMES, renderThemed } from '../../test-support/render';
import { tokenNameOf } from '../../test-support/tokens';
import { t } from '../i18n';
import { TOKENS } from '../theme';
import { AppText } from './AppText';
import { MIN_TOUCH } from './layout';
import { Screen } from './Screen';

// `Screen` and `TopBar` read the safe area from react-native-safe-area-context, a native module.
const insets = vi.hoisted(() => ({ top: 24, bottom: 16, left: 0, right: 0 }));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => insets }));

afterEach(cleanup);

describe('Screen with onBack: the top bar (team-app-ux U1)', () => {
  it.each(SCHEMES)(
    'in %s: a 48 dp Back arrow and the title as the header, above the scrolling body',
    (scheme) => {
      const onBack = vi.fn();
      renderThemed(
        <Screen title="Ask for leave" scroll onBack={onBack} backTestID="back" testID="s">
          <AppText>{'Body'}</AppText>
        </Screen>,
        scheme,
      );
      const bar = screen.getByTestId('s-top-bar');
      // The bar carries the status-bar inset; the body below it only its own padding.
      expect(styleOf(bar).paddingTop).toBe(insets.top + TOKENS[scheme].space.xs);
      expect(tokenNameOf(TOKENS[scheme], styleOf(bar).backgroundColor)).toContain('bgCanvas');
      const back = screen.getByRole('button', { name: t('common.back') });
      expect(back.getAttribute('data-testid')).toBe('back');
      expect(styleOf(back).width).toBe(MIN_TOUCH);
      expect(styleOf(back).height).toBe(MIN_TOUCH);
      expect(bar.contains(back)).toBe(true);
      // The title is drawn once, in the bar, as the screen's header.
      const headers = screen.getAllByRole('heading');
      expect(headers).toHaveLength(1);
      expect(headers[0].textContent).toBe('Ask for leave');
      expect(bar.contains(headers[0])).toBe(true);
      // The bar is not inside the scroll view, so it stays put while the body scrolls.
      expect(bar.closest('[data-content-style]')).toBeNull();
      expect(screen.getByText('Body').closest('[data-content-style]')).not.toBeNull();
      fireEvent.click(back);
      expect(onBack).toHaveBeenCalledTimes(1);
    },
  );

  it('without onBack there is no bar and the title stays in the body', () => {
    renderThemed(<Screen title="Home" testID="s" />);
    expect(screen.queryByTestId('s-top-bar')).toBeNull();
    expect(screen.queryByRole('button', { name: t('common.back') })).toBeNull();
    expect(screen.getByRole('heading').textContent).toBe('Home');
  });
});

describe('TopBar action (team-app-fixes R5)', () => {
  it.each(SCHEMES)(
    'in %s: a 48 dp icon button at the right of the bar, read by its label',
    (scheme) => {
      const onPress = vi.fn();
      renderThemed(
        <Screen
          title="My pay"
          onBack={vi.fn()}
          action={{ icon: 'eye', label: 'Hide them', onPress, testID: 'eye' }}
          testID="s"
        />,
        scheme,
      );
      const bar = screen.getByTestId('s-top-bar');
      const button = screen.getByRole('button', { name: 'Hide them' });
      expect(bar.contains(button)).toBe(true);
      expect(styleOf(button)).toMatchObject({ width: MIN_TOUCH, height: MIN_TOUCH });
      // After the back arrow and the title.
      expect(bar.lastElementChild).toBe(button);
      fireEvent.click(button);
      expect(onPress).toHaveBeenCalledTimes(1);
    },
  );
});
