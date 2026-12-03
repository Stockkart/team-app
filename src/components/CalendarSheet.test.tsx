import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { styleOf } from '../../test-support/react-native-dom';
import { renderThemed } from '../../test-support/render';
import { tokenNameOf } from '../../test-support/tokens';
import { t } from '../i18n';
import { TOKENS } from '../theme';
import { CalendarSheet, monthTitle, rangeSummary } from './CalendarSheet';

afterEach(cleanup);

function open(overrides: Partial<Parameters<typeof CalendarSheet>[0]> = {}) {
  const onDone = vi.fn();
  const onCancel = vi.fn();
  renderThemed(
    <CalendarSheet
      visible
      title="Pick your leave dates"
      from="2026-12-08"
      to="2026-12-08"
      min="2026-11-20"
      max="2027-01-15"
      today="2026-12-08"
      onDone={onDone}
      onCancel={onCancel}
      testID="cal"
      {...overrides}
    />,
  );
  return { onDone, onCancel };
}

const day = (d: string) => screen.getByTestId(`cal-day-${d}`);

describe('CalendarSheet (team-app-ux U3)', () => {
  it('names the month and sums up the range', () => {
    expect(monthTitle('2026-12')).toBe('December 2026');
    expect(rangeSummary('2026-12-08', '2026-12-08')).toBe('Tue, 8 Dec 2026 · 1 day');
    expect(rangeSummary('2026-12-30', '2027-01-01')).toBe(
      'Wed, 30 Dec 2026 – Fri, 1 Jan 2027 · 3 days',
    );
  });

  it('opens on the month of the range, today ringed and selected', () => {
    open();
    expect(screen.getByTestId('cal-month').textContent).toBe('December 2026');
    expect(day('2026-12-08').getAttribute('aria-label')).toBe('Tue, 8 Dec 2026, selected');
    expect(day('2026-12-09').getAttribute('aria-label')).toBe('Wed, 9 Dec 2026');
    expect(screen.getByTestId('cal-summary').textContent).toBe('Tue, 8 Dec 2026 · 1 day');
  });

  it('picks a range in two taps, draws the band, and hands it back only on Done', () => {
    const { onDone } = open();
    fireEvent.click(day('2026-12-10'));
    expect(screen.getByTestId('cal-hint').textContent).toBe(t('calendar.tapLast'));
    fireEvent.click(day('2026-12-14'));
    expect(screen.getByTestId('cal-hint').textContent).toBe(t('calendar.tapFirst'));
    expect(screen.getByTestId('cal-summary').textContent).toBe(
      'Thu, 10 Dec 2026 – Mon, 14 Dec 2026 · 5 days',
    );
    // The ends are brand circles; a day inside sits on the brandSoft band.
    const circle = day('2026-12-10').lastElementChild as Element;
    expect(tokenNameOf(TOKENS.light, styleOf(circle).backgroundColor)).toContain('brand');
    const band = day('2026-12-12').firstElementChild as Element;
    expect(tokenNameOf(TOKENS.light, styleOf(band).backgroundColor)).toContain('brandSoft');
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('cal-done'));
    expect(onDone).toHaveBeenCalledWith('2026-12-10', '2026-12-14');
  });

  it('greys out days outside min…max and stops the month arrows at their months', () => {
    open();
    expect((screen.getByTestId('cal-day-2026-12-01') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId('cal-previous'));
    expect(screen.getByTestId('cal-month').textContent).toBe('November 2026');
    expect((day('2026-11-19') as HTMLButtonElement).disabled).toBe(true);
    expect((day('2026-11-20') as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByTestId('cal-previous') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('cal-next'));
    fireEvent.click(screen.getByTestId('cal-next'));
    expect(screen.getByTestId('cal-month').textContent).toBe('January 2027');
    expect((day('2027-01-16') as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId('cal-next') as HTMLButtonElement).disabled).toBe(true);
  });

  it('the backdrop cancels', () => {
    const { onCancel, onDone } = open();
    fireEvent.click(screen.getByTestId('cal-backdrop'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });
});
