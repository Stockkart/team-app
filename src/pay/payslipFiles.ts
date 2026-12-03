/**
 * Saving a payslip PDF and handing it to the phone's share sheet (team-app-pay A2.3). The screen
 * uses this port; `expoPayslipFiles.ts` is the phone's adapter and tests pass a fake.
 */
export interface PayslipFiles {
  /**
   * Downloads `uri` with `headers` into the app's cache as `fileName` (replacing an older copy)
   * and opens the share sheet for it, so the worker can save it, open it or send it.
   */
  saveAndShare(uri: string, headers: Record<string, string>, fileName: string): Promise<void>;
}
