import { commandFailure, fakeApi } from '../../testing/fakeWindow';
import { beforeEach, describe, expect, it } from 'vitest';
import type { BranchIncomingChanges, PartialIncomingChanges } from '@shared/domain/incoming';
import type { Changeset } from '@shared/domain/changeset';
import { useNavigation } from '../../app/navigation/navigationStore';
import { useRunningOperationsStore } from '../../app/operations/runningOperationsStore';
import { pressToastAction, shownToasts, watchRefreshes, whereTheWindowIs, type WorkspaceArea } from '../../testing/operationOutcome';
import { useSuccessMomentStore } from '../pendingChanges/successMoment';
import { explainUpdateConflicts, shelveBlockedAndUpdate, showUpdatedMoment, updateBringingChanges, updatePartialToIncoming, updateResolvingConflicts, updateToBranchHead, updateToIncoming } from './updateOperations';

const ws = '/ws';
const CONFLICTS = 'The update operation detected conflicts. Please, run the update from the GUI.';
const READ_ONLY_XLINKS = 'Read-only Xlinks changes are not currently supported by the Incoming Changes. Please just run a regular merge to get the latest changes.';

const changeset = (id: number, owner: string): Changeset => ({ id, guid: `g${id}`, branch: '/main', comment: '', owner, date: '', parent: id - 1, repository: 'game@local' });

function incoming(...changesets: Changeset[]): BranchIncomingChanges {
  return {
    branch: '/main',
    loadedChangeset: 10,
    headChangeset: changesets[0]!.id,
    changesetCount: changesets.length,
    countCapped: false,
    moreChangesets: false,
    authors: [...new Set(changesets.map((each) => each.owner))],
    changesets,
    files: [],
    conflicts: [],
    blockedPaths: [],
  };
}

const twoIn = incoming(changeset(12, 'ana'), changeset(11, 'bob'));

/** What Changes shows of the workspace's success moment, if any. */
function moment() {
  const shown = useSuccessMomentStore.getState().moments[ws];
  if (!shown) return undefined;
  const { at: _at, ...words } = shown;
  return words;
}

/** What an update changes: the workspace and what it has loaded, never the labels, shelves, attributes, reviews or left changes. */
const REFRESHED_BY_UPDATE: WorkspaceArea[] = ['annotate', 'branchExplorer', 'branches', 'changesets', 'explorer', 'history', 'incoming', 'info', 'locks', 'pendingChanges', 'review', 'workingObjectComment'];

beforeEach(() => useSuccessMomentStore.setState({ moments: {} }));

describe('updateToIncoming', () => {
  it('updates, says what came in and from whom, and shows it in Changes', async () => {
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    expect(await updateToIncoming(ws, twoIn)).toBe(true);

    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Updated to cs:12 · 2 changesets from Ana, Bob', action: 'View' }]);
    expect(moment()).toEqual({ verb: 'Updated to', changesetId: 12, fromChangeset: 10, detail: '2 changesets from Ana, Bob' });
  });

  it('refreshes what an update changes, and nothing it leaves alone', async () => {
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));
    const refreshed = watchRefreshes(ws);

    await updateToIncoming(ws, twoIn);

    expect(refreshed()).toEqual(REFRESHED_BY_UPDATE);
  });

  it('views one changeset that came in as that changeset, several as the range', async () => {
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));
    await updateToIncoming(ws, incoming(changeset(12, 'ana')));
    pressToastAction('Updated to cs:12 · 1 changeset from Ana');
    await updateToIncoming(ws, twoIn);
    pressToastAction('Updated to cs:12 · 2 changesets from Ana, Bob');

    expect(whereTheWindowIs().pages).toEqual([
      { kind: 'diff', title: 'Changeset 12', target: { kind: 'changeset', changesetId: 12 } },
      { kind: 'diff', title: 'Changesets 11 to 12', target: { kind: 'range', fromSpec: 'cs:10', toSpec: 'cs:12' } },
    ]);
  });

  it('leads to Incoming when local changes collide, instead of failing', async () => {
    fakeApi.answer('workspaces.update', () => {
      throw commandFailure(CONFLICTS);
    });

    expect(await updateToIncoming(ws, twoIn)).toBe(false);

    expect(shownToasts()).toEqual([
      { kind: 'error', title: 'Update needs your decision', detail: 'Some files you changed were also changed, moved or deleted on the branch.', action: 'Open Incoming' },
    ]);
    pressToastAction('Update needs your decision');
    expect(whereTheWindowIs().view).toBe('incoming');
    expect(moment()).toBeUndefined();
  });

  it("leads to Incoming when it would move a read-only xlink over pending changes, in the app's words", async () => {
    fakeApi.answer('workspaces.update', () => {
      throw commandFailure(READ_ONLY_XLINKS);
    });

    expect(await updateToIncoming(ws, twoIn)).toBe(false);

    expect(shownToasts()).toEqual([
      { kind: 'error', title: 'Update needs your changes set aside', detail: "The branch moved a read-only xlink, which can't update while you have changes.", action: 'Open Incoming' },
    ]);
    pressToastAction('Update needs your changes set aside');
    expect(whereTheWindowIs().view).toBe('incoming');
  });

  it('reports any other failure as one', async () => {
    fakeApi.answer('workspaces.update', () => {
      throw commandFailure('Server unreachable');
    });

    expect(await updateToIncoming(ws, twoIn)).toBe(false);

    expect(shownToasts()).toEqual([{ kind: 'error', title: 'Updating workspace failed', detail: 'Server unreachable' }]);
  });

  it('never starts while another update runs on the workspace', async () => {
    useRunningOperationsStore.getState().start({ id: 'other', workspacePath: ws, kind: 'switch', title: 'Switching to /main/task' });
    try {
      expect(await updateToIncoming(ws, twoIn)).toBe(false);
      expect(fakeApi.methods()).toEqual([]);
      expect(shownToasts()).toEqual([expect.objectContaining({ kind: 'info', title: 'Switching to /main/task is still running' })]);
    } finally {
      useRunningOperationsStore.getState().finish('other');
    }
  });
});

describe('updatePartialToIncoming', () => {
  const item = (path: string) => ({ kind: 'changed', path, isDirectory: false, conflict: false, loadedRevisionId: 1, headRevisionId: 2 }) as const;
  const partialIn = (...paths: string[]): PartialIncomingChanges => ({ branch: '/main', partial: true, headChangeset: 12, items: paths.map(item) });

  it('updates, says how many items came from the branch, and shows them in Changes', async () => {
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));

    expect(await updatePartialToIncoming(ws, partialIn('Code/Ship.cs', 'Code/Hull.cs'))).toBe(true);

    expect(fakeApi.argsOf('workspaces.update')).toEqual([[ws, expect.any(String), undefined]]);
    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Updated 2 items from main' }]);
    expect(moment()).toEqual({ verb: 'Updated to', changesetId: 12, detail: '2 items' });
  });

  it('updates just the paths the checked items need, and counts what they bring', async () => {
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));
    const changes = partialIn('Code/Ship.cs', 'Code/Hull.cs', 'Art/sky.png');

    expect(await updatePartialToIncoming(ws, changes, { paths: ['Code/Ship.cs'], brought: [changes.items[0]!] })).toBe(true);

    expect(fakeApi.argsOf('workspaces.update')).toEqual([[ws, expect.any(String), ['Code/Ship.cs']]]);
    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Updated 1 item from main' }]);
    expect(moment()).toEqual({ verb: 'Updated to', changesetId: 12, detail: '1 item' });
  });

  it('does not count the conflicts it brings, which keep the local version', async () => {
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));
    const changes = partialIn('Code/Ship.cs', 'Code/Hull.cs', 'Art/sky.png');
    const hull = { ...changes.items[1]!, conflict: true };

    expect(await updatePartialToIncoming(ws, changes, { paths: ['Code'], brought: [changes.items[0]!, hull] })).toBe(true);

    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Updated 1 item from main' }]);
    expect(moment()).toEqual({ verb: 'Updated to', changesetId: 12, detail: '1 item' });
  });

  it('merges the files it brings that changed on both sides, counts them, and offers the backups of the local versions', async () => {
    fakeApi.answer('merge.updatePartialResolvingConflicts', () => ({ backupDirectory: '/tmp/backups' }));
    fakeApi.answer('system.revealInFileManager', () => undefined);
    const changes = partialIn('Code/Ship.cs', 'Code/Player.cs', 'Art/sky.png');
    const player = { ...changes.items[1]!, conflict: true };
    const conflicts = [{ path: 'Code/Player.cs', isBinary: false, baseRevisionId: 1, incomingRevisionId: 2, repository: 'game@local' }];
    const resolutions = { 'Code/Player.cs': { choice: 'destination' } } as const;

    expect(await updatePartialToIncoming(ws, changes, { paths: ['Code'], brought: [changes.items[0]!, player] }, { conflicts, resolutions })).toBe(true);
    pressToastAction('Updated 2 items from main');

    expect(fakeApi.argsOf('merge.updatePartialResolvingConflicts')).toEqual([[ws, { paths: ['Code'], conflicts, resolutions }, expect.any(String)]]);
    expect(fakeApi.argsOf('system.revealInFileManager')).toEqual([['/tmp/backups']]);
    expect(moment()).toEqual({ verb: 'Updated to', changesetId: 12, detail: '2 items' });
  });

  it('merges with no path when the selection brings every item', async () => {
    fakeApi.answer('merge.updatePartialResolvingConflicts', () => ({ backupDirectory: '/tmp/backups' }));
    const changes = partialIn('Code/Player.cs');
    const conflicts = [{ path: 'Code/Player.cs', isBinary: false, baseRevisionId: 1, incomingRevisionId: 2, repository: 'game@local' }];
    const resolutions = { 'Code/Player.cs': { choice: 'destination' } } as const;

    await updatePartialToIncoming(ws, changes, { paths: 'all', brought: changes.items }, { conflicts, resolutions });

    expect(fakeApi.argsOf('merge.updatePartialResolvingConflicts')).toEqual([[ws, { conflicts, resolutions }, expect.any(String)]]);
  });

  it('names no path when the selection brings every item', async () => {
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));
    const changes = partialIn('Code/Ship.cs');

    await updatePartialToIncoming(ws, changes, { paths: 'all', brought: changes.items });

    expect(fakeApi.argsOf('workspaces.update')[0]![2]).toBeUndefined();
  });

  it('refreshes what an update changes, and nothing it leaves alone', async () => {
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));
    const refreshed = watchRefreshes(ws);

    await updatePartialToIncoming(ws, partialIn('Code/Ship.cs'));

    expect(refreshed()).toEqual(REFRESHED_BY_UPDATE);
  });

  it('leads to Incoming when local changes collide, instead of failing', async () => {
    fakeApi.answer('workspaces.update', () => {
      throw commandFailure(CONFLICTS);
    });

    expect(await updatePartialToIncoming(ws, partialIn('Code/Ship.cs'))).toBe(false);

    expect(shownToasts()).toEqual([
      { kind: 'error', title: 'Update needs your decision', detail: 'Some files you changed were also changed, moved or deleted on the branch.', action: 'Open Incoming' },
    ]);
    expect(moment()).toBeUndefined();
  });
});

describe('updateToBranchHead', () => {
  const nothingDownloaded = { branch: '/main', nothingDownloaded: true, headChangeset: 432654 } as const;

  it('brings the whole branch to a workspace that has downloaded nothing, says the head it reached and refreshes what an update changes', async () => {
    fakeApi.answer('workspaces.update', () => ({ notUpdated: [] }));
    const refreshed = watchRefreshes(ws);

    expect(await updateToBranchHead(ws, nothingDownloaded)).toBe(true);

    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Updated to cs:432654' }]);
    expect(moment()).toEqual({ verb: 'Updated to', changesetId: 432654 });
    expect(refreshed()).toEqual(REFRESHED_BY_UPDATE);
  });

  it('says what to do with files of its own that are also on the branch, leading to Changes: Incoming has nothing to merge', async () => {
    fakeApi.answer('workspaces.update', () => {
      throw commandFailure(CONFLICTS);
    });

    useNavigation.getState().goToView('incoming');

    expect(await updateToBranchHead(ws, nothingDownloaded)).toBe(false);

    expect(shownToasts()).toEqual([
      { kind: 'error', title: "Couldn't download main", detail: 'Files you added stop the download. Shelve them or undo them, then update.', action: 'Open Changes' },
    ]);
    pressToastAction("Couldn't download main");
    expect(whereTheWindowIs().view).toBe('changes');
  });

  it('offers no way to Changes when Changes is already on screen', async () => {
    fakeApi.answer('workspaces.update', () => {
      throw commandFailure(CONFLICTS);
    });

    expect(await updateToBranchHead(ws, nothingDownloaded)).toBe(false);

    expect(shownToasts()).toEqual([{ kind: 'error', title: "Couldn't download main", detail: 'Files you added stop the download. Shelve them or undo them, then update.' }]);
  });

  it('shows no moment when it fails', async () => {
    fakeApi.answer('workspaces.update', () => {
      throw new Error('disk full');
    });

    expect(await updateToBranchHead(ws, nothingDownloaded)).toBe(false);

    expect(moment()).toBeUndefined();
  });
});

describe('explainUpdateConflicts', () => {
  it('explains only an update stopped by colliding changes', () => {
    expect(explainUpdateConflicts(new Error(CONFLICTS))).toBe(false);
    expect(shownToasts()).toEqual([]);
  });
});

describe('shelveBlockedAndUpdate', () => {
  it('shelves the blocking files, updates, and offers them back in Changes', async () => {
    fakeApi.answer('merge.shelveBlockedAndUpdate', () => ({ shelveId: 7, count: 2, updated: true, backupDirectory: null }));

    expect(await shelveBlockedAndUpdate(ws, twoIn, { 'a.txt': 'source' } as never)).toBe(true);

    expect(fakeApi.argsOf('merge.shelveBlockedAndUpdate')).toEqual([[ws, { 'a.txt': 'source' }, expect.any(String)]]);
    expect(shownToasts()).toEqual([
      { kind: 'success', title: 'Updated to cs:12 · 2 changesets from Ana, Bob · 2 changes shelved in shelve 7', action: 'Restore in Changes' },
    ]);
    expect(moment()).toMatchObject({ verb: 'Updated to', changesetId: 12 });
  });

  it('says what is left to merge when it shelved but could not update yet', async () => {
    fakeApi.answer('merge.shelveBlockedAndUpdate', () => ({ shelveId: 7, count: 1, updated: false, backupDirectory: null }));

    expect(await shelveBlockedAndUpdate(ws, twoIn, null)).toBe(true);

    expect(shownToasts()).toEqual([{ kind: 'success', title: '1 change shelved in shelve 7 · merge the remaining files to update' }]);
    expect(moment()).toBeUndefined();
  });
});

describe('updateBringingChanges', () => {
  it("shelves the changes, switches to the branch's head bringing them, and says what came in", async () => {
    fakeApi.answer('workspaces.switchTo', () => ({ kind: 'brought' }));

    expect(await updateBringingChanges(ws, twoIn)).toBe(true);

    expect(fakeApi.argsOf('workspaces.switchTo')).toEqual([[ws, 'br:/main', expect.any(String), 'bring']]);
    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Updated to cs:12 · 2 changesets from Ana, Bob', detail: 'Your changes came along.', action: 'View' }]);
    expect(moment()).toMatchObject({ verb: 'Updated to', changesetId: 12 });
  });

  it('leads to the merge of the shelve when a file changed on both sides needs a decision', async () => {
    fakeApi.answer('workspaces.switchTo', () => ({ kind: 'bringPending', shelveId: 9, conflictCount: 1, mergesHere: true }));

    expect(await updateBringingChanges(ws, twoIn)).toBe(true);

    expect(shownToasts()).toEqual([
      { kind: 'info', title: 'Updated to cs:12 · 2 changesets from Ana, Bob', detail: '1 file needs your decision to bring your changes. They’re safe in shelve 9.', action: 'Resolve now' },
    ]);
  });

  it('shows no moment when it fails', async () => {
    fakeApi.answer('workspaces.switchTo', () => {
      throw commandFailure('It is not possible to modify items in a readonly xlink.');
    });

    expect(await updateBringingChanges(ws, twoIn)).toBe(false);

    expect(shownToasts()).toEqual([{ kind: 'error', title: 'Updating workspace failed', detail: 'It is not possible to modify items in a readonly xlink.' }]);
    expect(moment()).toBeUndefined();
  });
});

describe('updateResolvingConflicts', () => {
  it('updates with the user’s merges, and offers the backups of the local versions', async () => {
    fakeApi.answer('merge.updateResolvingConflicts', () => ({ backupDirectory: '/tmp/backups' }));
    fakeApi.answer('system.revealInFileManager', () => undefined);

    expect(await updateResolvingConflicts(ws, twoIn, {})).toBe(true);
    pressToastAction('Updated to cs:12 · 2 changesets from Ana, Bob');

    expect(shownToasts()[0]).toMatchObject({ action: 'Show backups' });
    expect(fakeApi.argsOf('system.revealInFileManager')).toEqual([['/tmp/backups']]);
    expect(moment()).toMatchObject({ changesetId: 12 });
  });

  it('refreshes what an update changes, and nothing it leaves alone', async () => {
    fakeApi.answer('merge.updateResolvingConflicts', () => ({ backupDirectory: null }));
    const refreshed = watchRefreshes(ws);

    await updateResolvingConflicts(ws, twoIn, {});

    expect(refreshed()).toEqual(REFRESHED_BY_UPDATE);
  });

  it('offers no backups when nothing was saved', async () => {
    fakeApi.answer('merge.updateResolvingConflicts', () => ({ backupDirectory: null }));

    await updateResolvingConflicts(ws, twoIn, {});

    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Updated to cs:12 · 2 changesets from Ana, Bob' }]);
  });
});

describe('showUpdatedMoment', () => {
  it('tells how many items an update brought a partial workspace, and the head it came from', () => {
    showUpdatedMoment(ws, { branch: '/main', partial: true, headChangeset: 7, itemCount: 2 });

    expect(moment()).toEqual({ verb: 'Updated to', changesetId: 7, detail: '2 items' });
  });

  it('tells the head a first update brought, counting none of the history it took to get there', () => {
    showUpdatedMoment(ws, { branch: '/main', nothingDownloaded: true, headChangeset: 432654 });

    expect(moment()).toEqual({ verb: 'Updated to', changesetId: 432654 });
  });

  it('shows nothing when a partial update brought no item', () => {
    showUpdatedMoment(ws, { branch: '/main', partial: true, headChangeset: 7, itemCount: 0 });

    expect(moment()).toBeUndefined();
  });
});
