/**
 * The phone's payslip files over `expo-file-system` (replaced here by an in-memory file tree): the
 * PDF is written to `<name>.part` and moved into place only after a whole download, so a download
 * that breaks off (Android writes as it receives) is never shared later; an empty file counts as
 * not saved; log out deletes the folder.
 *
 * **Validates: Requirements team-app-fixes R4.3**
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const FILES = vi.hoisted(() => new Map<string, number>());
const DOWNLOAD = vi.hoisted(() => ({ fail: false }));

vi.mock('expo-file-system', () => {
  const join = (parts: unknown[]) =>
    parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
  class FakeFile {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return FILES.has(this.uri);
    }
    get size() {
      return FILES.get(this.uri) ?? 0;
    }
    delete() {
      FILES.delete(this.uri);
    }
    move(to: FakeFile) {
      FILES.set(to.uri, FILES.get(this.uri) ?? 0);
      FILES.delete(this.uri);
      this.uri = to.uri;
    }
    static async downloadFileAsync(_url: string, to: FakeFile) {
      // Android: bytes land in the destination as they arrive.
      FILES.set(to.uri, 1024);
      if (DOWNLOAD.fail) {
        throw new Error('connection reset');
      }
      return to;
    }
  }
  class FakeDirectory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return [...FILES.keys()].some((key) => key.startsWith(`${this.uri}/`));
    }
    create() {
      // folders exist once a file is in them
    }
    delete() {
      for (const key of [...FILES.keys()]) {
        if (key.startsWith(`${this.uri}/`)) FILES.delete(key);
      }
    }
  }
  return { File: FakeFile, Directory: FakeDirectory, Paths: { cache: { uri: 'cache' } } };
});
vi.mock('expo-sharing', () => ({ shareAsync: vi.fn(async () => undefined) }));

import * as Sharing from 'expo-sharing';

import { expoPayslipFiles } from './expoPayslipFiles';

const SOURCE = { uri: 'https://api.test.invalid/pdf', headers: { Authorization: 'Bearer t' } };

beforeEach(() => {
  FILES.clear();
  DOWNLOAD.fail = false;
  vi.mocked(Sharing.shareAsync).mockClear();
});

describe('expoPayslipFiles', () => {
  it('moves a whole download into place and shares it', async () => {
    await expoPayslipFiles.share('l1-PAID', 'payslip-2026-11.pdf', async () => SOURCE);
    expect([...FILES.keys()]).toEqual(['cache/payslips/l1-PAID/payslip-2026-11.pdf']);
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      'cache/payslips/l1-PAID/payslip-2026-11.pdf',
      expect.objectContaining({ mimeType: 'application/pdf' }),
    );
  });

  it('leaves nothing behind when the download breaks off, so the next share downloads again', async () => {
    DOWNLOAD.fail = true;
    await expect(
      expoPayslipFiles.share('l1-PAID', 'payslip-2026-11.pdf', async () => SOURCE),
    ).rejects.toThrow('connection reset');
    expect(FILES.size).toBe(0);
    expect(Sharing.shareAsync).not.toHaveBeenCalled();

    DOWNLOAD.fail = false;
    const source = vi.fn(async () => SOURCE);
    await expoPayslipFiles.share('l1-PAID', 'payslip-2026-11.pdf', source);
    expect(source).toHaveBeenCalledTimes(1);
    expect(Sharing.shareAsync).toHaveBeenCalledTimes(1);
  });

  it('downloads again over an empty file, and log out deletes every saved PDF', async () => {
    FILES.set('cache/payslips/l1-PAID/payslip-2026-11.pdf', 0);
    const source = vi.fn(async () => SOURCE);
    await expoPayslipFiles.share('l1-PAID', 'payslip-2026-11.pdf', source);
    expect(source).toHaveBeenCalledTimes(1);
    expect(FILES.get('cache/payslips/l1-PAID/payslip-2026-11.pdf')).toBe(1024);

    await expoPayslipFiles.clear();
    expect(FILES.size).toBe(0);
  });
});
