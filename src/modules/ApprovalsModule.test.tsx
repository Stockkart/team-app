/**
 * Approvals: the lists a login may read, oldest first, pills with counts; a decision calls the
 * web route, takes the row out and re-reads the state; a refusal shows the server's sentence; a
 * join approval links the suggested employee or creates one.
 *
 * **Validates: Requirements team-app-manager R2.1–R2.5, R7.1**
 */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { teamHarness, teamState } from '../../test-support/team-harness';
import { renderThemed } from '../../test-support/render';
import { ServerRefusal } from '../api/transport';
import { STRINGS_EN, t } from '../i18n';
import { ApprovalsModule } from './ApprovalsModule';

vi.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

afterEach(cleanup);

function render(permissions?: string[]) {
  const h = teamHarness();
  const onBack = vi.fn();
  renderThemed(
    <ApprovalsModule
      deps={h.deps}
      shell={h.shell}
      state={teamState(permissions)}
      onBack={onBack}
    />,
  );
  return { ...h, onBack };
}

describe('ApprovalsModule', () => {
  it('lists every kind it may decide, oldest first, with counts on the pills', async () => {
    const h = render();
    expect(screen.getByTestId('approvals-loading')).toBeTruthy();
    const list = await screen.findByTestId('approvals-list');
    const ids = Array.from(list.querySelectorAll('[data-testid^="approval-"]'))
      .map((n) => n.getAttribute('data-testid'))
      .filter((id) => /^approval-[a-z]\d$/.test(id ?? ''));
    expect(ids).toEqual([
      'approval-l1',
      'approval-p1',
      'approval-c1',
      'approval-a1',
      'approval-j1',
    ]);
    expect(screen.getByTestId('approvals-filter-all').textContent).toBe('All 5');
    expect(screen.getByTestId('approvals-filter-leave').textContent).toBe('Leave 2');
    expect(h.account.teamLeaveRequests).toHaveBeenCalledWith('PENDING');
    expect(h.account.teamLeaveRequests).toHaveBeenCalledWith('CANCEL_REQUESTED');
  });

  it('reads only the lists its permissions allow', async () => {
    const h = render(['APPROVE_LEAVE']);
    await screen.findByTestId('approvals-list');
    expect(h.account.teamAttendanceRequests).not.toHaveBeenCalled();
    expect(h.account.teamProfileChanges).not.toHaveBeenCalled();
    expect(h.account.teamJoinRequests).not.toHaveBeenCalled();
    expect(screen.queryByTestId('approvals-filter-join')).toBeNull();
  });

  it('a pill filters the list', async () => {
    render();
    await screen.findByTestId('approvals-list');
    fireEvent.click(screen.getByTestId('approvals-filter-attendance'));
    expect(screen.queryByTestId('approval-l1')).toBeNull();
    expect(screen.getByTestId('approval-a1')).toBeTruthy();
  });

  it('approving a leave sends the note, removes the row and re-reads the state', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('approval-l1'));
    expect(screen.getByTestId('approval-name').textContent).toBe('Ravi Kumar');
    fireEvent.change(screen.getByTestId('approval-note-input'), { target: { value: 'Enjoy' } });
    fireEvent.click(screen.getByTestId('approval-approve'));
    await waitFor(() =>
      expect(h.account.teamDecideLeave).toHaveBeenCalledWith('l1', 'approve', 'Enjoy'),
    );
    await screen.findByTestId('approvals-list');
    expect(screen.queryByTestId('approval-l1')).toBeNull();
    expect(h.shell.refresh).toHaveBeenCalled();
  });

  it('a cancel request is approved or kept, after a confirm for keep', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('approval-c1'));
    expect(screen.getByTestId('approval-approve').textContent).toContain(
      STRINGS_EN['teamApprovals.approveCancel'],
    );
    fireEvent.click(screen.getByTestId('approval-reject'));
    fireEvent.click(await screen.findByTestId('approval-reject-sheet-confirm'));
    await waitFor(() =>
      expect(h.account.teamDecideLeave).toHaveBeenCalledWith('c1', 'cancel/keep', null),
    );
  });

  it('a join approval links the suggested employee, or creates one', async () => {
    const h = render();
    fireEvent.click(await screen.findByTestId('approval-j1'));
    await screen.findByTestId('approval-join-choice');
    fireEvent.click(screen.getByTestId('approval-approve'));
    await waitFor(() =>
      expect(h.account.teamApproveJoin).toHaveBeenCalledWith('j1', {
        mode: 'LINK',
        employeeId: 'e3',
      }),
    );

    cleanup();
    const h2 = render();
    fireEvent.click(await screen.findByTestId('approval-j1'));
    fireEvent.click(await screen.findByTestId('approval-join-create'));
    fireEvent.click(screen.getByTestId('approval-approve'));
    await waitFor(() =>
      expect(h2.account.teamApproveJoin).toHaveBeenCalledWith('j1', { mode: 'CREATE' }),
    );
  });

  it("a refusal shows the server's sentence and reads the lists again", async () => {
    const h = render();
    h.account.teamDecideProfileChange.mockRejectedValueOnce(
      new ServerRefusal(409, 'Someone already decided this request'),
    );
    fireEvent.click(await screen.findByTestId('approval-p1'));
    fireEvent.click(screen.getByTestId('approval-approve'));
    expect((await screen.findByTestId('approvals-error')).textContent).toContain(
      'Someone already decided this request',
    );
    await waitFor(() => expect(h.account.teamProfileChanges).toHaveBeenCalledTimes(2));
  });

  it('a 403 means the permission went: the state is read again and the screen says so', async () => {
    const h = teamHarness();
    h.account.teamAttendanceRequests.mockRejectedValue(new ServerRefusal(403, 'Access denied'));
    renderThemed(
      <ApprovalsModule deps={h.deps} shell={h.shell} state={teamState()} onBack={vi.fn()} />,
    );
    expect((await screen.findByTestId('approvals-error')).textContent).toContain(
      t('team.noAccess'),
    );
    expect(h.shell.refresh).toHaveBeenCalled();
    expect(screen.getByTestId('approval-l1')).toBeTruthy();
  });

  it('says when nothing is waiting', async () => {
    const h = teamHarness();
    h.account.teamLeaveRequests.mockResolvedValue({
      items: [],
      page: { page: 0, size: 100, totalItems: 0, totalPages: 0 },
    });
    renderThemed(
      <ApprovalsModule
        deps={h.deps}
        shell={h.shell}
        state={teamState(['APPROVE_LEAVE'])}
        onBack={vi.fn()}
      />,
    );
    expect((await screen.findByTestId('approvals-empty')).textContent).toBe(
      STRINGS_EN['teamApprovals.none'],
    );
  });
});
