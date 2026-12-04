import { describe, expect, it } from 'vitest';

import { HIDDEN_AMOUNT, dayCount, formatInr, shownInr } from './money';

describe('rupee amounts in My pay', () => {
  it('groups digits the Indian way and shows paise only when there are any', () => {
    expect(formatInr(18000)).toBe('₹18,000');
    expect(formatInr(17419.35)).toBe('₹17,419.35');
    expect(formatInr(360000)).toBe('₹3,60,000');
    expect(formatInr(12345678.5)).toBe('₹1,23,45,678.50');
    expect(formatInr(999)).toBe('₹999');
    expect(formatInr(-0.35)).toBe('-₹0.35');
    expect(formatInr(null)).toBe('—');
  });

  it('hides amounts until shown', () => {
    expect(shownInr(18000, false)).toBe(HIDDEN_AMOUNT);
    expect(shownInr(18000, true)).toBe('₹18,000');
  });

  it('writes half days as 0.5', () => {
    expect(dayCount(26)).toBe('26');
    expect(dayCount(0.5)).toBe('0.5');
    expect(dayCount(null)).toBe('0');
  });
});
