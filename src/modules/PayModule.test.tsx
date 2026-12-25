/**
 * My pay (team-app-pay): amounts shown by default with the top bar's eye to hide them (the choice
 * kept on the phone), the days so far, the payslips list and one payslip in full (kept on the
 * phone, shown first next time), Share PDF through the port (a 401 goes to the shell), the salary
 * with its split and the PF/ESI ids and links, the advance statement, and "Something wrong?"
 * while last month is being checked.
 *
 * **Validates: Requirements team-app-pay A2, A4–A7; team-app-fixes R4, R5**
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  WorkerPayResponse,
  WorkerPayslipResponse,
  WorkerPayslipSummary,
} from '@stockkart/attendance-protocol';

import { renderThemed } from '../../test-support/render';
import { NotAuthenticated, NotReachable } from '../api/transport';
import type { AppDeps } from '../app/deps';
import type { ShellActions } from '../app/useAppState';
import { HIDDEN_AMOUNT } from '../pay/money';
import { PayslipCache } from '../pay/PayslipCache';
import { MemoryDatabase } from '../queue/memoryDb';
import { EPFO_PASSBOOK_URL, PayModule, dayRows, methodText, salaryText } from './PayModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

const PAY: WorkerPayResponse = {
  salary: {
    payType: 'ANNUAL',
    amount: 360000,
    effectiveFrom: '2026-10',
    monthly: 28301.88,
    split: [
      { label: 'Basic', amount: 11320.75 },
      { label: 'Special allowance', amount: 16981.13 },
    ],
  },
  statutory: { pf: true, esi: false, professionalTax: true, uan: '100200300400', esiNumber: null },
  advance: {
    outstanding: 5692,
    monthlyDeduction: 15000,
    rows: [
      {
        date: '2026-10-10',
        kind: 'GIVEN',
        advanceId: 'a1',
        amount: 15000,
        balance: 15000,
        cancelled: false,
      },
      {
        date: '2026-11-05',
        kind: 'RECOVERED',
        advanceId: 'a1',
        period: '2026-11',
        amount: 9308,
        balance: 5692,
        cancelled: false,
      },
    ],
  },
  month: {
    period: '2026-12',
    fromDate: '2026-11-06',
    toDate: '2026-12-05',
    days: { present: 20, absent: 1, weekOff: 4, unmarked: 2, halfDays: 0 },
  },
  review: {
    period: '2026-11',
    fromDate: '2026-10-06',
    toDate: '2026-11-05',
    submitBy: '2026-11-08',
  },
};

const SLIPS: WorkerPayslipSummary[] = [
  {
    lineId: 'l1',
    runId: 'r1',
    period: '2026-11',
    net: 16243,
    paymentStatus: 'PAID',
    paidAt: '2026-12-03',
    fromDate: '2026-10-06',
    toDate: '2026-11-05',
  },
];

const SLIP: WorkerPayslipResponse = {
  lineId: 'l1',
  period: '2026-11',
  fromDate: '2026-10-06',
  toDate: '2026-11-05',
  payType: 'MONTHLY',
  rateAmount: 18000,
  dayCounts: { employedDays: 31, present: 26, absent: 1, weekOff: 4, paidDays: 30, basisDays: 31 },
  earnings: [
    { kind: 'BASIC', label: 'Basic', amount: 8709.68 },
    { kind: 'SPECIAL_ALLOWANCE', label: 'Special allowance', amount: 8709.67 },
  ],
  deductions: [
    { kind: 'PF', label: 'Provident fund (PF)', amount: 1045 },
    { kind: 'ESI', label: 'ESI', amount: 131 },
  ],
  statutory: {
    pfWages: 8709.68,
    pfEmployee: 1045,
    pfEmployerPension: 726,
    pfEmployerFund: 319,
    esiWages: 17419.35,
    esiEmployee: 131,
    esiEmployer: 567,
    professionalTax: 0,
  },
  gross: 17419.35,
  totalDeductions: 1176,
  rounding: -0.35,
  net: 16243,
  advanceOutstandingAfter: null,
  paymentStatus: 'PAID',
  paidAt: '2026-12-03',
  paymentMethod: 'UPI',
  uan: '100200300400',
  esiNumber: '3100123456',
};

/** The hide-amounts choice as `AuthStore` keeps it, in memory. */
function prefs(hidden = false) {
  let value = hidden;
  return {
    hideAmounts: vi.fn(async () => value),
    setHideAmounts: vi.fn(async (hide: boolean) => {
      value = hide;
    }),
  };
}

interface HarnessOptions {
  authStore?: ReturnType<typeof prefs>;
  payslipCache?: PayslipCache;
}

function harness(pay: WorkerPayResponse | Error = PAY, options: HarnessOptions = {}) {
  const account = {
    pay: vi.fn(async () => {
      if (pay instanceof Error) throw pay;
      return pay;
    }),
    payslips: vi.fn(async () => SLIPS),
    payslip: vi.fn(async () => SLIP),
    payQuery: vi.fn(async () => ({ sent: true })),
    payslipPdfSource: vi.fn(async () => ({
      uri: 'https://api.test.invalid/api/v1/hr/worker/payslips/l1/pdf',
      headers: { Authorization: 'Bearer t' },
    })),
  };
  const payslipFiles = {
    share: vi.fn(async (_lineId: string, _fileName: string, source: () => Promise<unknown>) => {
      await source();
    }),
  };
  const openUrl = vi.fn(async () => undefined);
  const authStore = options.authStore ?? prefs();
  const payslipCache = options.payslipCache ?? new PayslipCache(new MemoryDatabase());
  const shell: ShellActions = {
    refresh: vi.fn(async () => undefined),
    apply: vi.fn(async () => undefined),
    handleError: vi.fn((e: unknown) => e instanceof NotAuthenticated),
    confirm: vi.fn(async () => true),
  };
  renderThemed(
    <PayModule
      deps={{ account, payslipFiles, openUrl, authStore, payslipCache } as unknown as AppDeps}
      shell={shell}
      onBack={vi.fn()}
    />,
  );
  return { account, payslipFiles, openUrl, shell, authStore, payslipCache };
}

describe('My pay', () => {
  it('shows amounts by default; the top bar\u2019s eye hides them and the choice is kept (team-app-fixes R5)', async () => {
    const h = harness();
    const list = await screen.findByTestId('pay-payslips');
    expect(await within(list).findByText('₹16,243')).toBeTruthy();
    expect(screen.getByText('₹3,60,000 a year')).toBeTruthy();
    expect(screen.getByText('Comes to ₹28,301.88 a month')).toBeTruthy();
    // No text toggle in the body: the eye sits in the top bar.
    const eye = screen.getByRole('button', { name: 'Hide amounts' });
    expect(screen.getByTestId('screen-pay-top-bar').contains(eye)).toBe(true);

    fireEvent.click(eye);
    expect(within(list).getByText(HIDDEN_AMOUNT)).toBeTruthy();
    expect(screen.queryByText('₹16,243')).toBeNull();
    await waitFor(() => expect(h.authStore.setHideAmounts).toHaveBeenCalledWith(true));

    // Leaving My pay and coming back: still hidden.
    cleanup();
    harness(PAY, { authStore: h.authStore });
    const again = await screen.findByTestId('pay-payslips');
    await screen.findByRole('button', { name: 'Show amounts' });
    expect(within(again).getByText(HIDDEN_AMOUNT)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show amounts' }));
    expect(within(again).getByText('₹16,243')).toBeTruthy();
    await waitFor(() => expect(h.authStore.setHideAmounts).toHaveBeenLastCalledWith(false));
  });

  it('shows the days counted so far, without any amount', async () => {
    harness();
    const days = await screen.findByTestId('pay-month-days');
    expect(within(days).getByText('Present')).toBeTruthy();
    expect(within(days).getByText('Not marked yet')).toBeTruthy();
    expect(within(days).queryByText('Half days')).toBeNull();
    expect(within(days).queryByText(/₹/)).toBeNull();
  });

  it('a count with dates opens a sheet listing them; leave says its type and pay (team-app-fixes R11)', async () => {
    harness({
      ...PAY,
      month: {
        period: '2026-12',
        fromDate: '2026-11-06',
        toDate: '2026-12-05',
        days: { present: 18, absent: 1, paidLeave: 1, unpaidLeave: 0.5, weekOff: 4, unmarked: 1 },
        dates: {
          absent: ['2026-11-12'],
          leave: [
            { date: '2026-11-20', typeName: 'Casual', paid: true, half: false },
            { date: '2026-11-25', typeName: 'Unpaid leave', paid: false, half: true },
          ],
          halfDay: [],
          unmarked: ['2026-12-01'],
        },
      },
    });
    await screen.findByTestId('pay-month-days');
    // Present and Week off have no dates: not buttons.
    expect(screen.getByTestId('pay-day-present').tagName).not.toBe('BUTTON');
    expect(screen.getByTestId('pay-day-weekOff').tagName).not.toBe('BUTTON');

    fireEvent.click(screen.getByTestId('pay-day-absent'));
    const sheet = await screen.findByTestId('pay-dates-sheet-panel');
    expect(within(sheet).getByRole('heading').textContent).toBe('Absent');
    expect(within(sheet).getByText('Thu, 12 Nov 2026')).toBeTruthy();
    fireEvent.click(screen.getByTestId('pay-dates-close'));
    await waitFor(() => expect(screen.queryByTestId('pay-dates-sheet-panel')).toBeNull());

    fireEvent.click(screen.getByTestId('pay-day-unpaidLeave'));
    const leave = await screen.findByTestId('pay-dates-sheet-panel');
    expect(within(leave).getByText('Wed, 25 Nov 2026')).toBeTruthy();
    expect(within(leave).getByText('Unpaid leave · Unpaid · Half day')).toBeTruthy();
    expect(within(leave).queryByText('Fri, 20 Nov 2026')).toBeNull();
  });

  it('opens a payslip in full with what the shop pays on top, and shares its PDF (team-app-fixes R4)', async () => {
    const h = harness();
    fireEvent.click(await screen.findByTestId('pay-slip-l1'));
    await screen.findByTestId('payslip-earnings');

    expect(screen.getByTestId('payslip-period').textContent).toMatch(/^Salary for /);
    const days = screen.getByTestId('payslip-days');
    expect(within(days).getByText('Days employed')).toBeTruthy();
    expect(within(days).getByText('Paid days')).toBeTruthy();
    expect(within(days).getByText('30 of 31')).toBeTruthy();
    const earnings = screen.getByTestId('payslip-earnings');
    expect(within(earnings).getByText('Gross pay')).toBeTruthy();
    expect(within(earnings).getByText('₹17,419.35')).toBeTruthy();
    expect(within(screen.getByTestId('payslip-net')).getByText('-₹0.35')).toBeTruthy();
    expect(screen.getByTestId('payslip-net-amount').textContent).toBe('₹16,243');
    const ids = screen.getByTestId('payslip-ids');
    expect(within(ids).getByText('100200300400')).toBeTruthy();
    expect(within(ids).getByText('3100123456')).toBeTruthy();

    const deductions = screen.getByTestId('payslip-deductions');
    expect(within(deductions).getByText('Provident fund (PF)')).toBeTruthy();
    expect(within(deductions).getByText('₹1,045')).toBeTruthy();
    const employer = screen.getByTestId('payslip-employer');
    expect(within(employer).getByText('PF: pension (EPS)')).toBeTruthy();
    expect(within(employer).getByText('₹567')).toBeTruthy();
    expect(screen.getByText(/Paid on .* by UPI/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Share PDF' }));
    await waitFor(() =>
      // Keyed by line and payment status: a PDF saved before the payment is not reused after.
      expect(h.payslipFiles.share).toHaveBeenCalledWith(
        'l1-PAID',
        'payslip-2026-11.pdf',
        expect.any(Function),
      ),
    );
    expect(h.account.payslipPdfSource).toHaveBeenCalledWith('l1');
  });

  it('says so when the PDF cannot be fetched, and a 401 goes to the shell instead (team-app-fixes R4.3)', async () => {
    const h = harness();
    h.payslipFiles.share.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(await screen.findByTestId('pay-slip-l1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Share PDF' }));
    expect(await screen.findByText(/Couldn't get the payslip PDF/)).toBeTruthy();

    const signedOut = new NotAuthenticated('response has status 401');
    h.payslipFiles.share.mockRejectedValueOnce(signedOut);
    fireEvent.click(screen.getByRole('button', { name: 'Share PDF' }));
    await waitFor(() => expect(h.shell.handleError).toHaveBeenCalledWith(signedOut));
    await waitFor(() => expect(screen.queryByTestId('payslip-error')).toBeNull());
  });

  it('shows the payslip kept on the phone first, then the server\u2019s, and keeps that (team-app-fixes R4.2)', async () => {
    const payslipCache = new PayslipCache(new MemoryDatabase());
    await payslipCache.put({
      ...SLIP,
      paymentStatus: 'PENDING',
      paidAt: null,
      paymentMethod: null,
    });
    let answer: (slip: WorkerPayslipResponse) => void = () => undefined;
    const h = harness(PAY, { payslipCache });
    h.account.payslip.mockImplementationOnce(
      () => new Promise<WorkerPayslipResponse>((resolve) => (answer = resolve)),
    );
    fireEvent.click(await screen.findByTestId('pay-slip-l1'));
    // From the phone, before the server answered: no placeholders.
    expect(await screen.findByTestId('payslip-earnings')).toBeTruthy();
    expect(screen.queryByTestId('payslip-loading')).toBeNull();
    expect(within(screen.getByTestId('payslip-net')).getByText('Not paid yet')).toBeTruthy();

    answer(SLIP);
    expect(await screen.findByText(/Paid on .* by UPI/)).toBeTruthy();
    await waitFor(async () => expect((await payslipCache.get('l1'))?.paymentMethod).toBe('UPI'));
  });

  it('lists PF, ESI and professional tax with the ids and opens the EPFO passbook', async () => {
    const h = harness();
    const st = await screen.findByTestId('pay-statutory');
    expect(within(st).getByText('100200300400')).toBeTruthy();
    expect(within(st).getByText('Not added yet')).toBeTruthy();
    expect(within(st).getAllByText('Taken')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Open EPFO passbook' }));
    expect(h.openUrl).toHaveBeenCalledWith(EPFO_PASSBOOK_URL);
  });

  it('shows the advance and its statement, newest first', async () => {
    harness();
    fireEvent.click(await screen.findByTestId('pay-advance-all'));
    const rows = await screen.findByTestId('pay-advance-rows');
    const labels = within(rows)
      .getAllByText(/Advance given|Taken from/)
      .map((n) => n.textContent);
    expect(labels).toEqual(['Taken from November 2026 pay', 'Advance given']);
  });

  it('sends "something wrong" about the month being checked', async () => {
    const h = harness();
    expect(await screen.findByText('November 2026 is being checked')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Something wrong?' }));
    await screen.findByTestId('screen-pay-query');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Write what looks wrong.')).toBeTruthy();
    expect(h.account.payQuery).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('What looks wrong'), {
      target: { value: ' I was present on 15 Oct ' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() =>
      expect(h.account.payQuery).toHaveBeenCalledWith({
        period: '2026-11',
        date: null,
        note: 'I was present on 15 Oct',
      }),
    );
    expect(await screen.findByText('Sent. The payroll person will see it.')).toBeTruthy();
  });

  it('says it cannot reach Stockkart when offline', async () => {
    harness(new NotReachable('CONNECTION'));
    expect(await screen.findByText(/My pay shows again when you have network/)).toBeTruthy();
  });
});

describe('My pay text', () => {
  it('writes the salary by pay type, the method in plain words and only the days that happened', () => {
    const base = { effectiveFrom: '2026-10', monthly: 700, split: [] };
    expect(salaryText({ ...base, payType: 'DAILY', amount: 700 }, true)).toBe('₹700 a day');
    expect(salaryText({ ...base, payType: 'MONTHLY', amount: 18000 }, true)).toBe(
      '₹18,000 a month',
    );
    expect(methodText('BANK')).toBe('bank transfer');
    expect(dayRows({ present: 0, halfDays: 0.5 }).map((r: { value: string }) => r.value)).toEqual([
      '0',
      '0.5',
    ]);
    // Without dates (an older server, or a payslip) no row carries any.
    expect(dayRows({ present: 2, absent: 1 }).some((r) => r.dates)).toBe(false);
    const withDates = dayRows(
      { present: 2, paidLeave: 1 },
      {
        absent: [],
        leave: [{ date: '2026-11-20', typeName: null, paid: true, half: true }],
        halfDay: [],
        unmarked: [],
      },
    );
    expect(withDates[1].dates).toEqual([{ date: '2026-11-20', line: 'Leave · Paid · Half day' }]);
  });
});
