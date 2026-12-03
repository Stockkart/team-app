/**
 * My pay (team-app-pay): amounts hidden until shown, the days so far, the payslips list and one
 * payslip with what the shop pays on top, the PDF download through the port, the salary with its
 * split and the PF/ESI ids and links, the advance statement, and "Something wrong?" while last
 * month is being checked.
 *
 * **Validates: Requirements team-app-pay A2, A4–A7**
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type {
  WorkerPayResponse,
  WorkerPayslipResponse,
  WorkerPayslipSummary,
} from '@stockkart/attendance-protocol';

import { renderThemed } from '../../test-support/render';
import { NotReachable } from '../api/transport';
import type { AppDeps } from '../app/deps';
import type { ShellActions } from '../app/useAppState';
import { HIDDEN_AMOUNT } from '../pay/money';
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
  dayCounts: { present: 26, absent: 1, weekOff: 4, paidDays: 30, basisDays: 31 },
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

function harness(pay: WorkerPayResponse | Error = PAY) {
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
  const payslipFiles = { saveAndShare: vi.fn(async () => undefined) };
  const openUrl = vi.fn(async () => undefined);
  const shell: ShellActions = {
    refresh: vi.fn(async () => undefined),
    apply: vi.fn(async () => undefined),
    handleError: vi.fn(() => false),
    confirm: vi.fn(async () => true),
  };
  renderThemed(
    <PayModule
      deps={{ account, payslipFiles, openUrl } as unknown as AppDeps}
      shell={shell}
      onBack={vi.fn()}
    />,
  );
  return { account, payslipFiles, openUrl, shell };
}

describe('My pay', () => {
  it('hides every amount until Show amounts is tapped', async () => {
    harness();
    const list = await screen.findByTestId('pay-payslips');
    expect(within(list).getByText(HIDDEN_AMOUNT)).toBeTruthy();
    expect(screen.queryByText('₹16,243')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Show amounts' }));
    expect(within(list).getByText('₹16,243')).toBeTruthy();
    expect(screen.getByText('₹3,60,000 a year')).toBeTruthy();
    expect(screen.getByText('Comes to ₹28,301.88 a month')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide amounts' }));
    expect(screen.queryByText('₹16,243')).toBeNull();
  });

  it('shows the days counted so far, without any amount', async () => {
    harness();
    const days = await screen.findByTestId('pay-month-days');
    expect(within(days).getByText('Present')).toBeTruthy();
    expect(within(days).getByText('Not marked yet')).toBeTruthy();
    expect(within(days).queryByText('Half days')).toBeNull();
    expect(within(days).queryByText(/₹/)).toBeNull();
  });

  it('opens a payslip with what the shop pays on top, and shares its PDF', async () => {
    const h = harness();
    fireEvent.click(await screen.findByTestId('pay-slip-l1'));
    await screen.findByTestId('payslip-earnings');
    fireEvent.click(screen.getByRole('button', { name: 'Show amounts' }));

    const deductions = screen.getByTestId('payslip-deductions');
    expect(within(deductions).getByText('Provident fund (PF)')).toBeTruthy();
    expect(within(deductions).getByText('₹1,045')).toBeTruthy();
    const employer = screen.getByTestId('payslip-employer');
    expect(within(employer).getByText('PF: pension (EPS)')).toBeTruthy();
    expect(within(employer).getByText('₹567')).toBeTruthy();
    expect(screen.getByText(/Paid on .* by UPI/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Download payslip' }));
    await waitFor(() =>
      expect(h.payslipFiles.saveAndShare).toHaveBeenCalledWith(
        'https://api.test.invalid/api/v1/hr/worker/payslips/l1/pdf',
        { Authorization: 'Bearer t' },
        'payslip-2026-11.pdf',
      ),
    );
  });

  it('says so when the payslip cannot be downloaded', async () => {
    const h = harness();
    h.payslipFiles.saveAndShare.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(await screen.findByTestId('pay-slip-l1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Download payslip' }));
    expect(await screen.findByText(/Couldn't download the payslip/)).toBeTruthy();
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
  });
});
