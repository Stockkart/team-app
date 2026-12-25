/**
 * The phone's {@link PayslipFiles}: `expo-file-system` downloads the PDF natively (with the Bearer
 * header, so it never sits in a URL) into `cache/payslips/<folder>/` once, then `expo-sharing`
 * opens the share sheet for that copy.
 *
 * On Android a download that breaks off leaves a partly written file behind, so the PDF is written
 * to `<name>.part` first and moved into place only when the download succeeded; a missing or
 * empty file counts as not saved. Log out deletes the whole `payslips` folder.
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { payslipFilesOver, type PayslipFiles } from './payslipFiles';

const PAYSLIPS_FOLDER = 'payslips';
const PART_SUFFIX = '.part';

export const expoPayslipFiles: PayslipFiles = payslipFilesOver({
  existing(folder, fileName) {
    const file = new File(Paths.cache, PAYSLIPS_FOLDER, folder, fileName);
    return file.exists && file.size > 0 ? file.uri : null;
  },
  async download(uri, headers, folder, fileName) {
    const directory = new Directory(Paths.cache, PAYSLIPS_FOLDER, folder);
    if (!directory.exists) {
      directory.create({ intermediates: true, idempotent: true });
    }
    const part = new File(directory, `${fileName}${PART_SUFFIX}`);
    try {
      await File.downloadFileAsync(uri, part, { headers, idempotent: true });
      const target = new File(directory, fileName);
      if (target.exists) {
        target.delete();
      }
      part.move(target);
      return target.uri;
    } catch (error) {
      if (part.exists) {
        part.delete();
      }
      throw error;
    }
  },
  async share(fileUri, fileName) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: fileName,
    });
  },
  async clear() {
    const directory = new Directory(Paths.cache, PAYSLIPS_FOLDER);
    if (directory.exists) {
      directory.delete();
    }
  },
});
