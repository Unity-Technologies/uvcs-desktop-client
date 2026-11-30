import { fakeApi } from '../../testing/fakeWindow';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const dialogs = vi.hoisted(() => ({
  undo: undefined as { backup: boolean } | undefined,
  askedToUndo: [] as unknown[],
}));
vi.mock('./UndoChangesDialog', () => ({
  askUndoChanges: async (changes: unknown) => {
    dialogs.askedToUndo.push(changes);
    return dialogs.undo;
  },
}));
vi.mock('../../ui/dialog/confirm', () => import('../../testing/fakeDialogs'));
vi.mock('../../ui/dialog/prompt', () => import('../../testing/fakeDialogs'));

import type { PendingChange } from '@shared/domain/pendingChanges';
import { answerConfirms, askedDialogs } from '../../testing/fakeDialogs';
import { pressToastAction, shownToasts, watchRefreshes, whereTheWindowIs } from '../../testing/operationOutcome';
import { absolutePath, addToSourceControl, addedToDelete, checkout, deleteAddedItems, deleteAddedQuestion, deletePrivateFiles, undoChanges, undoChangesLabel } from './pendingChangeOperations';
import { BACKUP_SHELVE_COMMENT } from './undoPlan';

const ws = '/ws';
const change = (path: string, kinds: PendingChange['kinds'], itemType: PendingChange['itemType'] = 'file'): PendingChange => ({ path, kinds, itemType, size: 1, lastModified: '' });

beforeEach(() => {
  dialogs.undo = undefined;
  dialogs.askedToUndo = [];
});

describe('undoChanges', () => {
  const edited = change('src/a.ts', ['checkedOut', 'changed']);
  const added = change('src/new.ts', ['added']);
  const link = change('src/link', ['changed'], 'symlink');
  const privateFile = change('notes.txt', ['private']);

  it('asks only about the changes under version control, and undoes those', async () => {
    dialogs.undo = { backup: false };
    fakeApi.answer('pendingChanges.undo', () => undefined);

    await undoChanges(ws, [edited, privateFile, added]);

    expect(dialogs.askedToUndo).toEqual([[edited, added]]);
    expect(fakeApi.argsOf('pendingChanges.undo')).toEqual([[ws, ['src/a.ts', 'src/new.ts']]]);
    expect(shownToasts()).toEqual([{ kind: 'success', title: 'Undid 2 changes' }]);
  });

  it('refreshes the workspace and its locks, not the repository', async () => {
    dialogs.undo = { backup: false };
    fakeApi.answer('pendingChanges.undo', () => undefined);
    const refreshed = watchRefreshes(ws);

    await undoChanges(ws, [edited]);

    expect(refreshed()).toEqual(['explorer', 'info', 'locks', 'pendingChanges', 'review']);
  });

  it('asks nothing when only private files are picked', async () => {
    await undoChanges(ws, [privateFile]);

    expect(dialogs.askedToUndo).toEqual([]);
  });

  it('undoes nothing when the dialog is cancelled', async () => {
    await undoChanges(ws, [edited]);

    expect(fakeApi.methods()).toEqual([]);
  });

  it('shelves a backup of what a shelve can take first, then undoes everything, and leads to the backup', async () => {
    dialogs.undo = { backup: true };
    fakeApi.answer('pendingChanges.shelve', () => 31);
    fakeApi.answer('pendingChanges.undo', () => undefined);

    await undoChanges(ws, [edited, link]);

    expect(fakeApi.methods()).toEqual(['pendingChanges.shelve', 'pendingChanges.undo']);
    expect(fakeApi.argsOf('pendingChanges.shelve')[0]!.slice(0, 3)).toEqual([ws, ['src/a.ts'], BACKUP_SHELVE_COMMENT]);
    expect(fakeApi.argsOf('pendingChanges.undo')).toEqual([[ws, ['src/a.ts', 'src/link']]]);
    pressToastAction('Undid 2 changes · backed up in shelve 31');
    expect(whereTheWindowIs().pages).toEqual([{ kind: 'diff', title: 'Shelve 31', target: { kind: 'shelve', shelveId: 31 } }]);
  });

  it('undoes nothing when the backup fails, and says so', async () => {
    dialogs.undo = { backup: true };
    fakeApi.answer('pendingChanges.shelve', () => {
      throw new Error('server down');
    });

    await undoChanges(ws, [edited]);

    expect(fakeApi.methods()).toEqual(['pendingChanges.shelve']);
    expect(shownToasts()).toEqual([{ kind: 'error', title: "Couldn't shelve a backup, so nothing was undone", detail: 'server down' }]);
  });

  it('reports a failed undo without claiming success', async () => {
    dialogs.undo = { backup: false };
    fakeApi.answer('pendingChanges.undo', () => {
      throw new Error('locked');
    });

    await undoChanges(ws, [edited]);

    expect(shownToasts()).toEqual([{ kind: 'error', title: "Couldn't undo the changes", detail: 'locked' }]);
  });
});

describe('deletePrivateFiles', () => {
  it('moves the files to the trash by their full paths once confirmed', async () => {
    fakeApi.answer('system.moveToTrash', () => undefined);

    await deletePrivateFiles(ws, [{ path: 'build/out.log' }, { path: 'tmp.txt' }]);

    expect(fakeApi.argsOf('system.moveToTrash')).toEqual([[['/ws/build/out.log', '/ws/tmp.txt']]]);
  });

  it('deletes nothing unless confirmed', async () => {
    answerConfirms(false);

    await deletePrivateFiles(ws, [{ path: 'tmp.txt' }]);

    expect(fakeApi.methods()).toEqual([]);
  });
});

describe('deleteAddedItems', () => {
  it('removes the items from version control once confirmed, and refreshes the workspace', async () => {
    fakeApi.answer('pendingChanges.remove', () => undefined);
    const refreshed = watchRefreshes(ws);

    await deleteAddedItems(ws, [{ path: 'src/new.ts' }, { path: 'assets' }]);

    expect(fakeApi.argsOf('pendingChanges.remove')).toEqual([[ws, ['src/new.ts', 'assets']]]);
    expect(refreshed()).toEqual(['explorer', 'info', 'locks', 'pendingChanges', 'review']);
  });

  it('asks about the rows selected, while it removes their .meta files too', async () => {
    fakeApi.answer('pendingChanges.remove', () => undefined);
    const asset = { path: 'Assets/New.png' };

    await deleteAddedItems(ws, [asset, { path: 'Assets/New.png.meta' }], [asset]);

    expect(askedDialogs().map((dialog) => dialog.title)).toEqual(['Delete New.png?']);
    expect(fakeApi.argsOf('pendingChanges.remove')).toEqual([[ws, ['Assets/New.png', 'Assets/New.png.meta']]]);
  });

  it('deletes nothing unless confirmed', async () => {
    answerConfirms(false);

    await deleteAddedItems(ws, [{ path: 'src/new.ts' }]);

    expect(fakeApi.methods()).toEqual([]);
  });
});

describe('addedToDelete', () => {
  const asset = change('Assets/New.png', ['added']);
  const meta = change('Assets/New.png.meta', ['added']);
  const metaOf = (item: PendingChange) => (item === asset ? meta : undefined);

  it('takes the added changes selected with their .meta, and counts only the rows selected', () => {
    const picked = addedToDelete([asset, change('src/a.ts', ['checkedOut', 'changed']), change('notes.txt', ['private'])], metaOf);
    expect(picked).toEqual({ changes: [asset, meta], rows: [asset] });
  });

  it('takes nothing from a selection with no added change', () => {
    expect(addedToDelete([change('src/a.ts', ['changed'])])).toEqual({ changes: [], rows: [] });
  });
});

describe('deleteAddedQuestion', () => {
  it('names one item and counts several', () => {
    expect(deleteAddedQuestion([{ path: 'src/new.ts' }])).toEqual({ title: 'Delete new.ts?', message: "It was never checked in, so it can't be restored." });
    expect(deleteAddedQuestion([{ path: 'a.ts' }, { path: 'b.ts' }])).toEqual({
      title: 'Delete 2 items?',
      message: "They were never checked in, so they can't be restored.",
    });
  });
});

describe('absolutePath', () => {
  it("joins with the workspace's own separator", () => {
    expect(absolutePath('/Users/ana/ws', 'src/a.ts')).toBe('/Users/ana/ws/src/a.ts');
    expect(absolutePath('C:\\ws', 'src/deep/a.ts')).toBe('C:\\ws\\src\\deep\\a.ts');
  });

  it('is the workspace folder itself for the empty path, with no separator after it', () => {
    expect(absolutePath('/Users/ana/ws', '')).toBe('/Users/ana/ws');
    expect(absolutePath('C:\\ws', '')).toBe('C:\\ws');
  });
});

describe('adding and checking out', () => {
  it('refreshes the workspace and its locks, not the repository', async () => {
    fakeApi.answer('pendingChanges.add', () => undefined);
    fakeApi.answer('pendingChanges.checkout', () => undefined);

    const afterAdd = watchRefreshes(ws);
    await addToSourceControl(ws, [change('notes.txt', ['private'])]);
    expect(afterAdd()).toEqual(['explorer', 'info', 'locks', 'pendingChanges', 'review']);

    const afterCheckout = watchRefreshes(ws);
    await checkout(ws, [change('art/hero.psd', ['changed'])]);
    expect(afterCheckout()).toEqual(['explorer', 'info', 'locks', 'pendingChanges', 'review']);
  });
});

describe('undoChangesLabel', () => {
  it('names one change alone, and counts several', () => {
    expect(undoChangesLabel(1)).toBe('Undo changes…');
    expect(undoChangesLabel(3)).toBe('Undo 3 changes…');
  });
});
