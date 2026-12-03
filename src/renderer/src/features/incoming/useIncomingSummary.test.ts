import { fakeApi } from '../../testing/fakeWindow';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { workspacePlace } from '@shared/domain/place';
import type { IncomingChanges, IncomingSummary } from '@shared/domain/incoming';
import { DEFAULT_SETTINGS } from '@shared/domain/settings';
import type { WorkspaceInfo } from '@shared/domain/workspace';
import { queryKeys } from '../../api/queryKeys';
import { useRunningOperationsStore } from '../../app/operations/runningOperationsStore';
import { queryClient } from '../../app/queryClient';
import { watchRefreshes } from '../../testing/operationOutcome';
import { notifyIncoming } from './incomingNotifications';
import { incomingChangesKey } from './incomingChangesRead';
import { recheckIncoming } from './useIncomingSummary';

const ws = '/ws';

function workspaceOn(selector: WorkspaceInfo['selector'], loadedChangeset: number | null): void {
  const info: WorkspaceInfo = { name: 'game', path: ws, repository: 'game@local', repositoryName: 'game', server: 'local', selector, loadedChangeset, kind: 'standard' };
  queryClient.setQueryData(queryKeys.inWorkspace(ws, 'info'), info);
}

const behind = (headChangeset: number, changesetCount: number, loadedChangeset = 10): IncomingSummary => ({
  branch: '/main',
  loadedChangeset,
  headChangeset,
  changesetCount,
  countCapped: false,
  authors: ['ana'],
});

/** `merge.incomingSummary` answers each check with the next summary. */
function serverAnswers(...summaries: IncomingSummary[]): void {
  fakeApi.answer('merge.incomingSummary', () => summaries.shift());
}

/** The notification the window sends the OS, once it does. */
function notificationSent(): Promise<unknown[]> {
  return new Promise((resolve) => fakeApi.answer('system.notifyIncoming', (...args: unknown[]) => resolve(args)));
}

afterEach(() => vi.restoreAllMocks());

describe('recheckIncoming', () => {
  it('asks the server where the branch head is from where the workspace info says it stands', async () => {
    workspaceOn({ kind: 'branch', name: '/main' }, 10);
    serverAnswers(behind(12, 2));

    expect(await recheckIncoming(ws)).toEqual(behind(12, 2));

    expect(fakeApi.argsOf('merge.incomingSummary')).toEqual([[ws, { branch: '/main', loadedChangeset: 10 }]]);
  });

  it('asks about no branch for a workspace on a shelve, a label or a changeset', async () => {
    workspaceOn({ kind: 'shelve', name: '3' }, null);
    serverAnswers({ branch: null, changesetCount: 0 } as IncomingSummary);

    await recheckIncoming(ws);

    expect(fakeApi.argsOf('merge.incomingSummary')).toEqual([[ws, null]]);
  });

  it('asks nothing while the workspace info is unknown', async () => {
    expect(await recheckIncoming(ws)).toBeUndefined();
    expect(fakeApi.methods()).toEqual([]);
  });

  it("refreshes the repository views when someone else's checkin moved the head, not the workspace's own lists", async () => {
    workspaceOn({ kind: 'branch', name: '/main' }, 10);
    serverAnswers(behind(12, 2), behind(13, 3));
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    await recheckIncoming(ws);
    const refreshed = watchRefreshes(ws);
    workspaceOn({ kind: 'branch', name: '/main' }, 10);

    await recheckIncoming(ws);

    expect(refreshed()).toEqual(['branchExplorer', 'branches', 'changesets', 'history', 'incoming', 'locks', 'workingObjectComment']);
  });

  it('refreshes nothing when the head stayed, or when the workspace moved itself', async () => {
    workspaceOn({ kind: 'branch', name: '/main' }, 10);
    serverAnswers(behind(12, 2), behind(12, 2), behind(12, 0, 12));
    await recheckIncoming(ws);
    const refreshed = watchRefreshes(ws);
    workspaceOn({ kind: 'branch', name: '/main' }, 10);

    await recheckIncoming(ws);
    workspaceOn({ kind: 'branch', name: '/main' }, 12);
    await recheckIncoming(ws);

    expect(refreshed()).toEqual([]);
  });
});

describe('recheckIncoming in a workspace that has downloaded nothing', () => {
  // `cm workspace create` leaves a new workspace on /main at changeset 0, where it stays until its first update ends.
  const newWorkspace = () => workspaceOn({ kind: 'branch', name: '/main' }, 0);
  const firstUpdate = { id: 'first-update', workspacePath: ws, kind: 'update', title: 'Updating workspace' } as const;

  afterEach(() => useRunningOperationsStore.setState({ operations: [], rewritesEndedAt: {} }));

  it('asks the server nothing while its first update runs: that update brings the whole branch', async () => {
    newWorkspace();
    useRunningOperationsStore.getState().start(firstUpdate);

    expect(await recheckIncoming(ws)).toBeUndefined();

    expect(fakeApi.methods()).toEqual([]);
  });

  it('answers what it last saw while it waits, asking nothing: Update still knows the branch is to be downloaded', async () => {
    const nothingDownloaded: IncomingSummary = { branch: '/main', nothingDownloaded: true, headChangeset: 432654 };
    newWorkspace();
    serverAnswers(nothingDownloaded);
    await recheckIncoming(ws);
    useRunningOperationsStore.getState().start(firstUpdate);

    expect(await recheckIncoming(ws)).toEqual(nothingDownloaded);

    expect(fakeApi.argsOf('merge.incomingSummary')).toHaveLength(1);
  });

  it('asks where it stands once nothing rewrites it, as a failed or stopped first update leaves it', async () => {
    newWorkspace();
    serverAnswers({ branch: '/main', nothingDownloaded: true, headChangeset: 432654 });

    expect(await recheckIncoming(ws)).toEqual({ branch: '/main', nothingDownloaded: true, headChangeset: 432654 });

    expect(fakeApi.argsOf('merge.incomingSummary')).toEqual([[ws, { branch: '/main', loadedChangeset: 0 }]]);
  });

  it('checks a workspace that downloaded something while it updates, as ever', async () => {
    workspaceOn({ kind: 'branch', name: '/main' }, 10);
    useRunningOperationsStore.getState().start(firstUpdate);
    serverAnswers(behind(12, 2));

    expect(await recheckIncoming(ws)).toEqual(behind(12, 2));
  });
});

describe('recheckIncoming in a partial workspace', () => {
  const partialOnMain = () => workspaceOn({ kind: 'branch', name: '/main' }, null);
  const changes = (headChangeset: number, paths: string[]): IncomingChanges => ({
    branch: '/main',
    partial: true,
    headChangeset,
    items: paths.map((path) => ({ kind: 'changed', path, isDirectory: false, conflict: false, loadedRevisionId: 1, headRevisionId: 2 })),
  });

  it('compares its items with the branch head, and keeps the comparison for Incoming', async () => {
    partialOnMain();
    fakeApi.answer('merge.branchHead', () => 7);
    fakeApi.answer('merge.incomingChanges', () => changes(7, ['Code/Ship.cs', 'Code/Hull.cs']));

    expect(await recheckIncoming(ws)).toEqual({ branch: '/main', partial: true, headChangeset: 7, itemCount: 2 });

    expect(fakeApi.argsOf('merge.branchHead')).toEqual([[ws, '/main']]);
    expect(queryClient.getQueryData(incomingChangesKey(ws, { branch: '/main', partial: true }))).toEqual(changes(7, ['Code/Ship.cs', 'Code/Hull.cs']));
  });

  it('reads only the head while it stays where it was', async () => {
    partialOnMain();
    fakeApi.answer('merge.branchHead', () => 7);
    fakeApi.answer('merge.incomingChanges', () => changes(7, ['Code/Ship.cs']));
    await recheckIncoming(ws);

    expect(await recheckIncoming(ws)).toEqual({ branch: '/main', partial: true, headChangeset: 7, itemCount: 1 });

    expect(fakeApi.argsOf('merge.branchHead')).toHaveLength(2);
    expect(fakeApi.argsOf('merge.incomingChanges')).toHaveLength(1);
  });

  it('compares again under the same head once an operation refreshed the comparison, as its own update does', async () => {
    partialOnMain();
    const answers = [changes(7, ['Code/Ship.cs']), changes(7, [])];
    fakeApi.answer('merge.branchHead', () => 7);
    fakeApi.answer('merge.incomingChanges', () => answers.shift());
    await recheckIncoming(ws);
    await queryClient.invalidateQueries({ queryKey: incomingChangesKey(ws, { branch: '/main', partial: true }) });

    expect(await recheckIncoming(ws)).toEqual({ branch: '/main', partial: true, headChangeset: 7, itemCount: 0 });
  });

  it('brings nothing from a branch with no changeset yet', async () => {
    partialOnMain();
    fakeApi.answer('merge.branchHead', () => null);

    expect(await recheckIncoming(ws)).toEqual({ branch: null, changesetCount: 0, countCapped: false, authors: [] });
    expect(fakeApi.methods()).toEqual(['merge.branchHead']);
  });
});

describe('notifyIncoming', () => {
  const settings = (notifyOnIncoming: boolean) => fakeApi.answer('settings.get', () => ({ ...DEFAULT_SETTINGS, notifyOnIncoming }));

  it('tells the OS who checked in what, while the window is in the background and the setting is on', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    settings(true);
    fakeApi.answer('changesets.get', () => ({ id: 13, owner: 'ana.diaz@example.com', comment: 'Faster login\nmore' }));
    const sent = notificationSent();

    await notifyIncoming(ws, behind(12, 2), behind(14, 4));

    expect(await sent).toEqual([ws, "Ana Diaz checked in 'Faster login' on main (and 1 more)"]);
    expect(fakeApi.argsOf('changesets.get')).toEqual([[workspacePlace(ws), 14]]);
  });

  it('stays quiet with the setting off, the window focused, or no new head', async () => {
    const focused = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    settings(false);
    await notifyIncoming(ws, behind(12, 2), behind(14, 4));
    expect(fakeApi.methods()).toEqual(['settings.get']);

    queryClient.clear();
    settings(true);
    focused.mockReturnValue(true);
    await notifyIncoming(ws, behind(12, 2), behind(14, 4));
    focused.mockReturnValue(false);
    await notifyIncoming(ws, behind(14, 4), behind(14, 4));
    expect(fakeApi.methods()).toEqual(['settings.get']);
  });

  it('stays quiet about a workspace that has downloaded nothing: it has none of the branch yet', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    settings(true);
    const nothingDownloaded = (headChangeset: number): IncomingSummary => ({ branch: '/main', nothingDownloaded: true, headChangeset });

    await notifyIncoming(ws, nothingDownloaded(40), nothingDownloaded(41));
    await notifyIncoming(ws, behind(0, 0, 0), nothingDownloaded(1));

    expect(fakeApi.methods()).toEqual([]);
  });

  it('gives up quietly when the newest changeset cannot be read', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    settings(true);
    fakeApi.answer('changesets.get', () => {
      throw new Error('offline');
    });

    await expect(notifyIncoming(ws, behind(12, 2), behind(14, 4))).resolves.toBeUndefined();
  });
});
