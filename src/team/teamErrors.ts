/**
 * One sentence for a failed Team call (team-app-manager R2.4, R2.5, R4.3, R7.1). A 401 goes to the
 * shell first (sign in again); a 403 means this login lost the permission on the web, so the
 * state is read again (the tile goes away) and the screen says so; any other refusal shows the
 * server's own sentence (period closed, over balance, decided by someone else...).
 *
 * Returns null when the shell took the error (nothing to show).
 */
import { accountErrorText } from '../account/session';
import { isServerRefusal } from '../api/transport';
import type { ShellActions } from '../app/useAppState';
import { t } from '../i18n';

export function teamErrorText(
  error: unknown,
  shell: Pick<ShellActions, 'handleError' | 'refresh'>,
): string | null {
  if (shell.handleError(error)) {
    return null;
  }
  if (isServerRefusal(error) && error.status === 403) {
    void shell.refresh();
    return t('team.noAccess');
  }
  return accountErrorText(error, t('team.notReachable'));
}
