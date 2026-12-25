/**
 * The red count on Home's bell and the Notices tile: nothing at 0, the number up to 9, "9+"
 * above, `textInverse` on `danger`, hidden from TalkBack (the control it sits on says the count).
 *
 * **Validates: Requirements team-app-fixes R2.1, R3.1**
 */
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { styleOf } from '../../test-support/react-native-dom';
import { SCHEMES, renderThemed } from '../../test-support/render';
import { tokenNameOf } from '../../test-support/tokens';
import { TOKENS } from '../theme';
import { Badge, badgeText } from './Badge';

afterEach(cleanup);

describe('badgeText', () => {
  it('is null at 0 or below, the number up to 9 and "9+" above', () => {
    expect(badgeText(0)).toBeNull();
    expect(badgeText(-2)).toBeNull();
    expect(badgeText(Number.NaN)).toBeNull();
    expect(badgeText(1)).toBe('1');
    expect(badgeText(9)).toBe('9');
    expect(badgeText(10)).toBe('9+');
    expect(badgeText(250)).toBe('9+');
  });
});

describe('Badge', () => {
  it('draws nothing at 0', () => {
    renderThemed(<Badge count={0} testID="b" />);
    expect(screen.queryByTestId('b')).toBeNull();
  });

  it.each(SCHEMES)('in %s: textInverse on danger, hidden from TalkBack', (scheme) => {
    renderThemed(<Badge count={12} testID="b" />, scheme);
    const badge = screen.getByTestId('b');
    expect(badge.textContent).toBe('9+');
    expect(tokenNameOf(TOKENS[scheme], styleOf(badge).backgroundColor)).toContain('danger');
    const text = badge.querySelector('span') as Element;
    expect(tokenNameOf(TOKENS[scheme], styleOf(text).color)).toContain('textInverse');
    expect(badge.getAttribute('aria-label')).toBeNull();
  });
});
