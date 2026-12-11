import { commandFailure, fakeApi } from '../../testing/fakeWindow';
import { afterEach, describe, expect, it } from 'vitest';
import { useRunningOperationsStore } from '../../app/operations/runningOperationsStore';
import { queryClient } from '../../app/queryClient';
import { shownToasts, watchRefreshes } from '../../testing/operationOutcome';
import { applyDownloads } from './applyDownloads';

const ws = '/ws';

afterEach(() => queryClient.clear());

describe('applyDownloads', () => {
  it('downloads and removes what the user chose in one go, and refreshes the workspace like an update', async () => {
    fakeApi.answer('workspaces.configurePartial', () => undefined);
    const refreshed = watchRefreshes(ws);
    const rules = [
      { path: 'Assets', load: true },
      { path: 'readme.md', load: false },
    ];

    await applyDownloads(ws, rules, 'partial');

    expect(fakeApi.argsOf('workspaces.configurePartial').map((args) => args.slice(0, 2))).toEqual([[ws, rules]]);
    expect(refreshed()).toContain('pendingChanges');
    expect(refreshed()).toContain('explorer');
    expect(shownToasts()).toContainEqual({ kind: 'success', title: 'Downloads updated' });
  });

  it('tells a standard workspace it is partial now', async () => {
    fakeApi.answer('workspaces.configurePartial', () => undefined);

    await applyDownloads(ws, [{ path: 'Assets', load: false }], 'standard');

    expect(shownToasts()).toContainEqual({ kind: 'success', title: 'This is now a partial workspace' });
  });

  it('says so when cm refuses, and changes nothing', async () => {
    fakeApi.answer('workspaces.configurePartial', () => {
      throw commandFailure('The item /Assets is not found');
    });

    await applyDownloads(ws, [{ path: 'Assets', load: true }], 'partial');

    expect(shownToasts().map((toast) => toast.kind)).toContain('error');
  });

  it('never starts while an update or a switch runs on the workspace, and says so, so the dialog keeps the picks', () => {
    useRunningOperationsStore.getState().start({ id: 'other', workspacePath: ws, kind: 'switch', title: 'Switching to /main/task' });
    try {
      expect(applyDownloads(ws, [{ path: 'Assets', load: true }], 'partial')).toBeNull();
      expect(fakeApi.methods()).toEqual([]);
      expect(shownToasts()).toEqual([expect.objectContaining({ kind: 'info', title: 'Switching to /main/task is still running' })]);
    } finally {
      useRunningOperationsStore.getState().finish('other');
    }
  });
});
