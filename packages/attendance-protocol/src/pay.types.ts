/**
 * My pay in the Stockkart Team app (team-app-pay): `/hr/worker/pay`, `/hr/worker/payslips/**`
 * and `/hr/worker/pay-queries`. Amounts are rupees as numbers (the server's BigDecimal).
 */

/** Backend `PayType`. */
export type WorkerPayType = 'MONTHLY' | 'DAILY' | 'ANNUAL' | (string & {});

/** Backend `SalaryPaymentStatus` as the worker sees it. */
export type WorkerPaymentStatus = 'PENDING' | 'PAID' | (string & {});

/** Backend `HrPaymentMethod`. */
export type WorkerPaymentMethod = 'CASH' | 'BANK' | 'UPI' | (string & {});

/** `MyPayslipResponse`: one finalised month in the list, newest first. */
export interface WorkerPayslipSummary {
  lineId: string;
  runId: string;
  /** YYYY-MM. */
  period: string;
  net: number;
  paymentStatus: WorkerPaymentStatus;
  /** yyyy-MM-dd; null = not paid. */
  paidAt?: string | null;
  /** yyyy-MM-dd first and last day of the salary month. */
  fromDate: string;
  toDate: string;
}

/** `PayrollLine.DayCounts`; halves come as 0.5. */
export interface WorkerDayCounts {
  employedDays?: number | null;
  present?: number | null;
  halfDays?: number | null;
  paidLeave?: number | null;
  unpaidLeave?: number | null;
  absent?: number | null;
  weekOff?: number | null;
  holiday?: number | null;
  offDayWorked?: number | null;
  unmarked?: number | null;
  paidDays?: number | null;
  basisDays?: number | null;
}

/** One leave date behind My pay's leave counts. */
export interface WorkerLeaveDate {
  /** yyyy-MM-dd. */
  date: string;
  /** null when the leave type no longer exists. */
  typeName?: string | null;
  paid: boolean;
  half: boolean;
}

/**
 * `WorkerPayResponse.month.dates`: the dates behind the month's counts, each list in date order.
 * A half-day leave whose other half is absent (or unmarked) is in `leave` and in `absent` (or
 * `unmarked`). Days after today are never unmarked.
 */
export interface WorkerMonthDates {
  absent: string[];
  leave: WorkerLeaveDate[];
  halfDay: string[];
  unmarked: string[];
}

/** One earning or deduction line with the label the payslip prints. */
export interface WorkerPayItem {
  kind: string;
  label: string;
  amount: number;
}

/** `PayrollLine.Statutory`: PF, ESI and professional tax of a month; 0 = did not apply. */
export interface WorkerStatutoryAmounts {
  pfWages: number;
  pfEmployee: number;
  pfEmployerPension: number;
  pfEmployerFund: number;
  esiWages: number;
  esiEmployee: number;
  esiEmployer: number;
  professionalTax: number;
}

/** `WorkerPayslipResponse`: one finalised payslip, as the PDF shows it. */
export interface WorkerPayslipResponse {
  lineId: string;
  period: string;
  fromDate: string;
  toDate: string;
  payType?: WorkerPayType | null;
  rateAmount?: number | null;
  dayCounts?: WorkerDayCounts | null;
  earnings: WorkerPayItem[];
  deductions: WorkerPayItem[];
  /** null = PF, ESI and professional tax all off. */
  statutory?: WorkerStatutoryAmounts | null;
  gross: number;
  totalDeductions: number;
  rounding: number;
  net: number;
  /** null = no advance. */
  advanceOutstandingAfter?: number | null;
  paymentStatus: WorkerPaymentStatus;
  paidAt?: string | null;
  /** Only once paid. */
  paymentMethod?: WorkerPaymentMethod | null;
  uan?: string | null;
  esiNumber?: string | null;
}

/** One row of the advance statement, oldest first. */
export interface WorkerAdvanceRow {
  /** yyyy-MM-dd. */
  date: string;
  kind: 'GIVEN' | 'RECOVERED' | (string & {});
  advanceId?: string | null;
  /** The payroll month a recovery came from. */
  period?: string | null;
  amount: number;
  /** Still owed after this row. */
  balance: number;
  cancelled: boolean;
}

/** The salary in force this month. */
export interface WorkerSalary {
  payType: WorkerPayType;
  /** As entered: a month's salary, a day's wage or a year's CTC. */
  amount: number;
  /** YYYY-MM. */
  effectiveFrom: string;
  /** A whole month's salary (a CTC less the employer's PF and ESI); the day's wage for DAILY. */
  monthly: number;
  /** Empty = one amount. */
  split: { label: string; amount: number }[];
}

/** `WorkerPayResponse`: salary, ids, advance, days so far and the month under review. */
export interface WorkerPayResponse {
  /** null = no salary set yet. */
  salary?: WorkerSalary | null;
  statutory?: {
    pf: boolean;
    esi: boolean;
    professionalTax: boolean;
    uan?: string | null;
    esiNumber?: string | null;
  } | null;
  /** null = never had an advance. */
  advance?: {
    outstanding: number;
    monthlyDeduction: number;
    rows: WorkerAdvanceRow[];
  } | null;
  /** The current salary month and its days so far (no amounts). */
  month?: {
    period: string;
    fromDate: string;
    toDate: string;
    /** null = not employed in it. */
    days?: WorkerDayCounts | null;
    /** The dates behind `days`; null only when `days` is null (absent from older servers). */
    dates?: WorkerMonthDates | null;
  } | null;
  /** Last salary month while it is closed and not finalised; null otherwise. */
  review?: {
    period: string;
    fromDate: string;
    toDate: string;
    /** yyyy-MM-dd. */
    submitBy: string;
  } | null;
}

/** `PayQueryRequest`: "Something looks wrong" about the month under review. */
export interface PayQueryRequest {
  period: string;
  /** yyyy-MM-dd inside that month; null = the month as a whole. */
  date?: string | null;
  note: string;
}

/** The longest note (`WorkerPayService.MAX_NOTE`). */
export const PAY_QUERY_MAX_NOTE = 300;

/** Notes a worker may send a day (`WorkerPayService.QUERIES_PER_DAY`). */
export const PAY_QUERIES_PER_DAY = 5;
