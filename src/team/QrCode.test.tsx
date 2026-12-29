/**
 * The pairing QR code: a real QR matrix of the payload, drawn as runs of dark cells on white.
 *
 * **Validates: Requirements team-app-manager R5.3, D9**
 */
import qrcode from 'qrcode-generator';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { renderThemed } from '../../test-support/render';
import { QrCode, qrRuns } from './QrCode';

afterEach(cleanup);

const PAYLOAD = 'https://stockkart.in/attendance/pair#ABCD2345';

describe('qrRuns', () => {
  it('covers exactly the dark modules of the encoder, row by row', () => {
    const { size, rows } = qrRuns(PAYLOAD);
    const qr = qrcode(0, 'M');
    qr.addData(PAYLOAD);
    qr.make();
    expect(size).toBe(qr.getModuleCount());
    for (let r = 0; r < size; r++) {
      const dark = new Set<number>();
      for (const [start, length] of rows[r]) {
        for (let c = start; c < start + length; c++) {
          dark.add(c);
        }
      }
      for (let c = 0; c < size; c++) {
        expect(dark.has(c)).toBe(qr.isDark(r, c));
      }
    }
  });
});

describe('QrCode', () => {
  it('is one image to TalkBack, with its label', () => {
    renderThemed(
      <QrCode value={PAYLOAD} size={240} accessibilityLabel="Pairing QR code" testID="qr" />,
    );
    const image = screen.getByTestId('qr');
    expect(
      image.getAttribute('aria-label') ?? image.getAttribute('data-accessibility-label'),
    ).toBeTruthy();
  });
});
