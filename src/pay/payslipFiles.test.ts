/**
 * Share PDF: downloaded once per payslip line and reused, then the share sheet; the native
 * download's 401 becomes `NotAuthenticated` so the screen sends the worker to Sign in.
 *
 * **Validates: Requirements team-app-fixes R4.3**
 */
import { describe, expect, it, vi } from 'vitest';

import { NotAuthenticated } from '../api/transport';
import {
  isUnauthorizedDownload,
  payslipFilesOver,
  payslipFolder,
  type PayslipFileSystem,
} from './payslipFiles';

const SOURCE = { uri: 'https://api.test.invalid/hr/worker/payslips/l1/pdf', headers: { A: 'b' } };

function fakeFs(): PayslipFileSystem & { saved: Map<string, string> } {
  const saved = new Map<string, string>();
  return {
    saved,
    existing: vi.fn(
      (folder: string, fileName: string) => saved.get(`${folder}/${fileName}`) ?? null,
    ),
    download: vi.fn(
      async (_uri: string, _headers: Record<string, string>, folder: string, fileName: string) => {
        const uri = `file:///cache/payslips/${folder}/${fileName}`;
        saved.set(`${folder}/${fileName}`, uri);
        return uri;
      },
    ),
    share: vi.fn(async () => undefined),
    clear: vi.fn(async () => {
      saved.clear();
    }),
  };
}

describe('payslipFilesOver', () => {
  it('downloads the first time, then shares the same copy without downloading again', async () => {
    const fs = fakeFs();
    const files = payslipFilesOver(fs);
    const source = vi.fn(async () => SOURCE);

    await files.share('l1', 'payslip-2026-11.pdf', source);
    await files.share('l1', 'payslip-2026-11.pdf', source);

    expect(source).toHaveBeenCalledTimes(1);
    expect(fs.download).toHaveBeenCalledTimes(1);
    expect(fs.download).toHaveBeenCalledWith(
      SOURCE.uri,
      SOURCE.headers,
      'l1',
      'payslip-2026-11.pdf',
    );
    expect(fs.share).toHaveBeenCalledTimes(2);
    expect(fs.share).toHaveBeenLastCalledWith(
      'file:///cache/payslips/l1/payslip-2026-11.pdf',
      'payslip-2026-11.pdf',
    );
  });

  it('downloads again for another payslip line', async () => {
    const fs = fakeFs();
    const files = payslipFilesOver(fs);
    await files.share('l1', 'payslip-2026-11.pdf', async () => SOURCE);
    await files.share('l2', 'payslip-2026-11.pdf', async () => SOURCE);
    expect(fs.download).toHaveBeenCalledTimes(2);
  });

  it('turns the native 401 into NotAuthenticated, and leaves other failures as they are', async () => {
    const fs = fakeFs();
    const files = payslipFilesOver(fs);
    vi.mocked(fs.download).mockRejectedValueOnce(new Error('response has status: 401'));
    await expect(files.share('l1', 'p.pdf', async () => SOURCE)).rejects.toBeInstanceOf(
      NotAuthenticated,
    );
    const offline = new Error('The Internet connection appears to be offline.');
    vi.mocked(fs.download).mockRejectedValueOnce(offline);
    await expect(files.share('l1', 'p.pdf', async () => SOURCE)).rejects.toBe(offline);
    expect(fs.share).not.toHaveBeenCalled();
  });
});

describe('clear', () => {
  it('forgets every saved PDF, so the next share downloads again (log out)', async () => {
    const fs = fakeFs();
    const files = payslipFilesOver(fs);
    await files.share('l1', 'p.pdf', async () => SOURCE);
    await files.clear();
    expect(fs.clear).toHaveBeenCalledTimes(1);
    await files.share('l1', 'p.pdf', async () => SOURCE);
    expect(fs.download).toHaveBeenCalledTimes(2);
  });
});

describe('helpers', () => {
  it('reads the 401 of either platform and nothing else', () => {
    expect(isUnauthorizedDownload(new Error('response has status: 401'))).toBe(true);
    expect(isUnauthorizedDownload(new Error('response has status 401'))).toBe(true);
    expect(isUnauthorizedDownload(new Error('response has status: 4010'))).toBe(false);
    expect(isUnauthorizedDownload(new Error('response has status: 500'))).toBe(false);
    expect(isUnauthorizedDownload('offline')).toBe(false);
  });

  it('makes a line id safe as a folder name', () => {
    expect(payslipFolder('66f1a2b3c4d5e6f708192a3b')).toBe('66f1a2b3c4d5e6f708192a3b');
    expect(payslipFolder('../x/y')).toBe('___x_y');
  });
});
