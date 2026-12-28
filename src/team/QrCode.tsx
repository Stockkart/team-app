/**
 * A QR code drawn from plain Views (team-app-manager D9): `qrcode-generator` (pure JavaScript, no
 * native code) gives the module matrix, and each row is drawn as runs of dark cells, so a code of
 * the pairing URL is a few hundred Views. Always the light scheme's ink on its card white with a
 * quiet zone, in dark mode too, so any phone camera reads it.
 */
import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { View } from 'react-native';

import { TOKENS } from '../theme';

/** The dark runs of each row: `[start, length]` pairs. Pure. */
export function qrRuns(value: string): { size: number; rows: [number, number][][] } {
  const qr = qrcode(0, 'M');
  qr.addData(value);
  qr.make();
  const size = qr.getModuleCount();
  const rows: [number, number][][] = [];
  for (let r = 0; r < size; r++) {
    const runs: [number, number][] = [];
    let start = -1;
    for (let c = 0; c <= size; c++) {
      const dark = c < size && qr.isDark(r, c);
      if (dark && start < 0) {
        start = c;
      } else if (!dark && start >= 0) {
        runs.push([start, c - start]);
        start = -1;
      }
    }
    rows.push(runs);
  }
  return { size, rows };
}

/** The light scheme's card white and text ink, in both schemes. */
const QR_LIGHT = TOKENS.light.color.bgElevated;
const QR_DARK = TOKENS.light.color.textPrimary;

/** Quiet zone around the code, in modules (the standard asks for 4). */
const QUIET = 4;

export interface QrCodeProps {
  value: string;
  /** Width of the whole white square in dp. */
  size: number;
  accessibilityLabel: string;
  testID?: string;
}

export function QrCode({ value, size, accessibilityLabel, testID }: QrCodeProps) {
  const matrix = useMemo(() => qrRuns(value), [value]);
  const cell = size / (matrix.size + QUIET * 2);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{ width: size, height: size, backgroundColor: QR_LIGHT, padding: cell * QUIET }}
      testID={testID}
    >
      {matrix.rows.map((runs, r) => (
        <View key={r} style={{ height: cell, flexDirection: 'row' }}>
          {runs.map(([start, length], i) => (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: start * cell,
                width: length * cell,
                height: cell,
                backgroundColor: QR_DARK,
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
