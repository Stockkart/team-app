/**
 * Rupee amounts in My pay (team-app-pay A7). Indian digit grouping (12,34,567), paise only when
 * there are any, and a hidden form for shared phones. Pure.
 */

/** What an amount shows as until the worker taps "Show amounts". */
export const HIDDEN_AMOUNT = '₹ ••••';

/** "₹18,000", "₹17,419.35", "₹3,60,000", "-₹0.35". */
export function formatInr(amount: number | null | undefined): string {
  if (amount == null || !Number.isFinite(amount)) {
    return '—';
  }
  const negative = amount < 0;
  const paise = Math.round(Math.abs(amount) * 100);
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  const digits = String(rupees);
  const last3 = digits.slice(-3);
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  const whole = head ? `${head},${last3}` : last3;
  return `${negative ? '-' : ''}₹${whole}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** The amount, or {@link HIDDEN_AMOUNT} while amounts are hidden. */
export function shownInr(amount: number | null | undefined, show: boolean): string {
  return show ? formatInr(amount) : HIDDEN_AMOUNT;
}

/** "26", "0.5", "1.5": day counts as the payslip writes them. */
export function dayCount(n: number | null | undefined): string {
  if (n == null) {
    return '0';
  }
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}
