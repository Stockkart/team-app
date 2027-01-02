/** Scan staff card: scan, check the person, confirm; refusals, no network, and no repeated sends. */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderThemed } from '../../test-support/render';
import { CARD, teamHarness } from '../../test-support/team-harness';
import { NotReachable, ServerRefusal } from '../api/transport';
import { STRINGS_EN } from '../i18n';
import { ScanCardModule } from './ScanCardModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn(async () => undefined),
  notificationAsync: vi.fn(async () => undefined),
  ImpactFeedbackStyle: { Medium: 'medium' },
  NotificationFeedbackType: { Error: 'error' },
}));
const camera = vi.hoisted(() => ({ scan: null as null | ((e: { data: string }) => void) }));
vi.mock('expo-camera', () => ({
  CameraView: ({ onBarcodeScanned }: { onBarcodeScanned: (e: { data: string }) => void }) => {
    camera.scan = onBarcodeScanned;
    return <div data-testid="camera" />;
  },
  useCameraPermissions: () => [{ granted: true }, async () => undefined],
}));

afterEach(cleanup);

const QR = 'https://stockkart.in/attendance/card#e7.SECRET';

function open() {
  const h = teamHarness();
  const onBack = vi.fn();
  renderThemed(
    <ScanCardModule deps={h.deps} shell={h.shell} managerName="Anita Sharma" onBack={onBack} />,
  );
  return { ...h, onBack };
}

const scan = () => act(async () => camera.scan?.({ data: QR }));
const button = (name: string) => screen.getByRole('button', { name });

describe('ScanCardModule', () => {
  it('checks the person in only after the manager confirms, then scans the next card', async () => {
    const h = open();
    await scan();
    expect(h.account.teamScanCard).toHaveBeenCalledWith(QR);
    expect(screen.getByText('Mohan Das')).toBeTruthy();
    expect(screen.getByText('EMP-007 · Not checked in')).toBeTruthy();
    expect(h.account.teamPunchCard).not.toHaveBeenCalled();

    await act(async () => fireEvent.click(button('Check in Mohan')));
    expect(h.account.teamPunchCard).toHaveBeenCalledWith({
      card: QR,
      direction: 'IN',
      punchId: 'uuid-1',
    });
    expect(screen.getByText('Mohan is checked in')).toBeTruthy();
    expect(screen.getByText('09:41 · Scanned by Anita')).toBeTruthy();
    fireEvent.click(button('Scan next card'));
    expect(screen.getByTestId('camera')).toBeTruthy();
  });

  it('says Check out for someone who is in', async () => {
    const h = open();
    h.account.teamScanCard.mockResolvedValue({
      ...CARD,
      nextDirection: 'OUT',
      sessions: [{ in: '09:02', out: null }],
    });
    await scan();
    expect(screen.getByText('EMP-007 · Checked in 09:02')).toBeTruthy();
    await act(async () => fireEvent.click(button('Check out Mohan')));
    expect(screen.getByText('Mohan is checked out')).toBeTruthy();
  });

  it('Not this person stores nothing', async () => {
    const h = open();
    await scan();
    fireEvent.click(button('Not this person'));
    expect(screen.getByTestId('camera')).toBeTruthy();
    expect(h.account.teamPunchCard).not.toHaveBeenCalled();
  });

  it('someone who cannot be checked in now: the reason, and no confirm button', async () => {
    const h = open();
    h.account.teamScanCard.mockResolvedValue({ ...CARD, reason: 'This month is closed.' });
    await scan();
    expect(screen.getByText('This month is closed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Check in Mohan' })).toBeNull();
  });

  it('a refused card stops the camera until Scan again', async () => {
    const h = open();
    h.account.teamScanCard.mockRejectedValueOnce(
      new ServerRefusal(422, 'This card does not work any more.'),
    );
    await scan();
    expect(screen.getByText('This card does not work any more.')).toBeTruthy();
    expect(screen.queryByTestId('camera')).toBeNull();
    fireEvent.click(button('Scan again'));
    expect(screen.getByTestId('camera')).toBeTruthy();
  });

  it('no network while confirming: the same punch id is sent again', async () => {
    const h = open();
    h.account.teamPunchCard.mockRejectedValueOnce(new NotReachable('TIMEOUT'));
    await scan();
    await act(async () => fireEvent.click(button('Check in Mohan')));
    expect(screen.getByText(STRINGS_EN['team.notReachable'])).toBeTruthy();
    await act(async () => fireEvent.click(button('Check in Mohan')));
    expect(h.account.teamPunchCard.mock.calls.map(([body]) => body.punchId)).toEqual([
      'uuid-1',
      'uuid-1',
    ]);
    expect(screen.getByText('Mohan is checked in')).toBeTruthy();
  });

  it('a refused punch (someone else did it) goes back to scanning with the reason', async () => {
    const h = open();
    h.account.teamPunchCard.mockRejectedValueOnce(
      new ServerRefusal(409, 'Mohan is already checked in. Scan again.'),
    );
    await scan();
    await act(async () => fireEvent.click(button('Check in Mohan')));
    expect(screen.getByText('Mohan is already checked in. Scan again.')).toBeTruthy();
    expect(screen.queryByText('Is this the person in front of you?')).toBeNull();
  });
});
