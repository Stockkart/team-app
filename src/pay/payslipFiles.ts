/**
 * Sharing a payslip PDF (team-app-pay A2.3; team-app-fixes R4.3): the PDF is downloaded once per
 * payslip into the app's cache and reused after that (the screen keys it by line id and payment
 * status, so the copy saved before the salary was paid is not reused after), then handed to the
 * phone's share sheet so the worker can save, open or send it. The screen uses the
 * {@link PayslipFiles} port; {@link payslipFilesOver} is the rule over a small file-system port,
 * `expoPayslipFiles.ts` binds it to `expo-file-system` / `expo-sharing`, and tests pass a fake.
 *
 * The download runs natively (with the Bearer header, so the token never sits in a URL), so a 401
 * does not come back as the account client's `NotAuthenticated`. The native error says
 * "response has status 401" (iOS) / "response has status: 401" (Android); that is turned into
 * `NotAuthenticated` here, so the screen hands it to the shell and the worker lands on Sign in.
 */
import { NotAuthenticated } from '../api/transport';

export interface PdfSource {
  uri: string;
  headers: Record<string, string>;
}

export interface PayslipFiles {
  /**
   * Opens the share sheet for the payslip PDF saved under `key` as `fileName`. Downloads it from
   * `source()` first unless that copy is already on the phone.
   */
  share(key: string, fileName: string, source: () => Promise<PdfSource>): Promise<void>;
  /** Deletes every saved PDF (log out). */
  clear(): Promise<void>;
}

/** The file operations the rule needs; `folder` is one per share key. */
export interface PayslipFileSystem {
  /** The file's URI when it is already saved, else null. */
  existing(folder: string, fileName: string): string | null;
  /** Downloads `uri` into the folder (created when missing) and returns the file's URI. */
  download(
    uri: string,
    headers: Record<string, string>,
    folder: string,
    fileName: string,
  ): Promise<string>;
  /** Opens the share sheet for a saved PDF. */
  share(fileUri: string, fileName: string): Promise<void>;
  /** Deletes every folder. */
  clear(): Promise<void>;
}

/** A share key as a folder name: letters, digits, `-` and `_` only. Pure. */
export function payslipFolder(key: string): string {
  return key.replace(/[^A-Za-z0-9_-]/g, '_');
}

/** The native download's "not signed in" answer. Pure. */
export function isUnauthorizedDownload(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /response has status:?\s*401\b/.test(message);
}

export function payslipFilesOver(fs: PayslipFileSystem): PayslipFiles {
  return {
    async share(key, fileName, source) {
      const folder = payslipFolder(key);
      let fileUri = fs.existing(folder, fileName);
      if (fileUri === null) {
        const { uri, headers } = await source();
        try {
          fileUri = await fs.download(uri, headers, folder, fileName);
        } catch (error) {
          if (isUnauthorizedDownload(error)) {
            throw new NotAuthenticated(error instanceof Error ? error.message : String(error));
          }
          throw error;
        }
      }
      await fs.share(fileUri, fileName);
    },
    clear: () => fs.clear(),
  };
}
