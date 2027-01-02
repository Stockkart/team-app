/**
 * The QR half of the pairing screen (R2.6): `expo-camera`'s `CameraView` limited to QR codes.
 * Asks for the camera permission on first use; when it is denied the worker still has the
 * 8-character field, so the scanner only ever offers "Allow camera" and never blocks the flow.
 *
 * While the permission is read the box is a pulsing placeholder; without permission it explains
 * itself and offers **Allow camera** (team-app-fixes R1: theme colours, `t()` texts).
 *
 * `onScanned` receives the raw payload (`https://stockkart.in/attendance/pair#<CODE>` or the bare
 * code); the parent decides what it holds. Repeated frames of the same QR are throttled here so
 * one scan produces one call.
 */
import { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';

import { AppText, SecondaryButton, Skeleton, SkeletonBlock } from '../components';
import { t } from '../i18n';
import { useTheme } from '../theme';

interface QrScannerProps {
  onScanned: (payload: string) => void;
  /** While true the camera keeps running but scans are ignored (a request is in flight). */
  paused?: boolean;
  /** The camera box's height; `SCANNER_HEIGHT` when left out. */
  height?: number;
  /** Why the camera is needed, while it is not allowed; the pairing code's line when left out. */
  permissionLine?: string;
}

/** Minimum gap between two scan callbacks; the camera reports the same QR many times a second. */
const SCAN_GAP_MS = 1500;

/** The camera box's height. */
export const SCANNER_HEIGHT = 240;

export function QrScanner({
  onScanned,
  paused = false,
  height = SCANNER_HEIGHT,
  permissionLine = t('pairing.allowCameraLine'),
}: QrScannerProps) {
  const { tokens } = useTheme();
  const [permission, requestPermission] = useCameraPermissions();
  const box = {
    height,
    borderRadius: tokens.radius.field,
    overflow: 'hidden' as const,
    marginBottom: tokens.space.md,
  };
  const lastScanAt = useRef(0);

  const handleScan = useCallback(
    ({ data }: { data: string }) => {
      if (paused) {
        return;
      }
      const now = Date.now();
      if (now - lastScanAt.current < SCAN_GAP_MS) {
        return;
      }
      lastScanAt.current = now;
      onScanned(data);
    },
    [onScanned, paused],
  );

  if (!permission) {
    // Permission state still loading: a placeholder the size of the camera.
    return (
      <View style={box}>
        <Skeleton testID="qr-scanner-loading">
          <SkeletonBlock width="100%" height={height} radius={tokens.radius.field} onCanvas />
        </Skeleton>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View
        style={{
          ...box,
          backgroundColor: tokens.color.bgSurface,
          padding: tokens.space.md,
          justifyContent: 'center',
          gap: tokens.space.md,
        }}
        testID="qr-scanner-permission"
      >
        <AppText color="textPrimary" align="center">
          {permissionLine}
        </AppText>
        {permission.canAskAgain ? (
          <SecondaryButton
            label={t('pairing.allowCamera')}
            icon="camera"
            onPress={() => {
              void requestPermission();
            }}
            testID="qr-scanner-allow"
          />
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ ...box, backgroundColor: tokens.color.bgMuted }} testID="qr-scanner">
      <CameraView
        style={styles.camera}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={handleScan}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  camera: { flex: 1 },
});
