/**
 * The phone's {@link PayslipFiles}: `expo-file-system` downloads the PDF natively (with the Bearer
 * header, so it never sits in a URL) into the cache, then `expo-sharing` opens the share sheet.
 */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import type { PayslipFiles } from './payslipFiles';

export const expoPayslipFiles: PayslipFiles = {
  async saveAndShare(uri, headers, fileName) {
    const target = new File(Paths.cache, fileName);
    const file = await File.downloadFileAsync(uri, target, { headers, idempotent: true });
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: fileName,
    });
  },
};
