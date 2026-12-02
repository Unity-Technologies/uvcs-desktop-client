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
import { absolutePath, addToSourceControl, changesToDelete, checkout, deleteChanges, deleteQuestion, deletePrivateFiles, undoChanges, undoChangesLabel } from './pendingChangeOperations';
import { BACKUP_SHELVE_COMMENT } from './undoPlan';
import { TRASH_NAME } from '../../lib/platform';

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

  it('gives a path once when both a deleted item and the item added at its path are picked', async () => {
    const deleted: PendingChange = { ...change('README.md', ['deleted']), pathTaken: true };
    const addedThere = change('README.md', ['added']);
    dialogs.undo = { backup: true };
    fakeApi.answer('pendingChanges.shelve', () => 32);
    fakeApi.answer('pendingChanges.undo', () => undefined);

    await undoChanges(ws, [deleted, addedThere]);

    expect(fakeApi.argsOf('pendingChanges.shelve')[0]!.slice(0, 2)).toEqual([ws, ['README.md']]);
    expect(fakeApi.argsOf('pendingChanges.undo')).toEqual([[ws, ['README.md']]]);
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

describe('deleteChanges', () => {
  const toDelete = (removed: PendingChange[], trashed: PendingChange[] = [], rows = [...removed, ...trashed]) => ({
    removed: removed.map((item) => item.path),
    trashed: trashed.map((item) => item.path),
    rows,
  });

  it('removes the items from version control once confirmed, and refreshes the workspace', async () => {
    fakeApi.answer('pendingChanges.remove', () => undefined);
    const refreshed = watchRefreshes(ws);

    await deleteChanges(ws, toDelete([change('src/new.ts', ['added']), change('assets', ['added'], 'directory')]));

    expect(fakeApi.argsOf('pendingChanges.remove')).toEqual([[ws, ['src/new.ts', 'assets']]]);
    expect(refreshed()).toEqual(['explorer', 'info', 'locks', 'pendingChanges', 'review']);
  });

  it('moves private items to the trash by their full paths, after one question for the whole selection', async () => {
    fakeApi.answer('system.moveToTrash', () => undefined);
    fakeApi.answer('pendingChanges.remove', () => undefined);

    await deleteChanges(ws, toDelete([change('src/new.ts', ['added'])], [change('notes.txt', ['private'])]));

    expect(askedDialogs().map((dialog) => dialog.title)).toEqual(['Delete 2 items?']);
    expect(fakeApi.methods()).toEqual(['pendingChanges.remove', 'system.moveToTrash']);
    expect(fakeApi.argsOf('system.moveToTrash')).toEqual([[['/ws/notes.txt']]]);
  });

  it('sends nothing to the trash when the delete fails', async () => {
    fakeApi.answer('pendingChanges.remove', () => {
      throw new Error('locked');
    });

    await deleteChanges(ws, toDelete([change('src/new.ts', ['added'])], [change('notes.txt', ['private'])]));

    expect(fakeApi.methods()).toEqual(['pendingChanges.remove']);
  });

  it('asks about the rows selected, while it removes their .meta files too', async () => {
    fakeApi.answer('pendingChanges.remove', () => undefined);
    const asset = change('Assets/New.png', ['added']);

    await deleteChanges(ws, toDelete([asset, change('Assets/New.png.meta', ['added'])], [], [asset]));

    expect(askedDialogs().map((dialog) => dialog.title)).toEqual(['Delete New.png?']);
    expect(fakeApi.argsOf('pendingChanges.remove')).toEqual([[ws, ['Assets/New.png', 'Assets/New.png.meta']]]);
  });

  it('deletes nothing unless confirmed', async () => {
    answerConfirms(false);

    await deleteChanges(ws, toDelete([change('src/new.ts', ['added'])], [change('notes.txt', ['private'])]));

    expect(fakeApi.methods()).toEqual([]);
  });
});

describe('changesToDelete', () => {
  const asset = change('Assets/New.png', ['added']);
  const meta = change('Assets/New.png.meta', ['added']);
  const draft = change('Assets/Draft.png', ['private']);
  const draftMeta = change('Assets/Draft.png.meta', ['private']);
  const metaOf = (item: PendingChange) => (item === asset ? meta : item === draft ? draftMeta : undefined);

  it('takes what a checkin can delete and the private items, with their .meta, and counts only the rows selected', () => {
    const edited = change('src/a.ts', ['checkedOut', 'changed']);
    const picked = changesToDelete([asset, edited, draft, change('src/b.ts', ['deleted'])], metaOf);
    expect(picked).toEqual({
      removed: ['Assets/New.png', 'Assets/New.png.meta', 'src/a.ts'],
      trashed: ['Assets/Draft.png', 'Assets/Draft.png.meta'],
      rows: [asset, edited, draft],
    });
  });

  it('deletes a move made on disk at its old path, and takes the file at its new path to the trash', () => {
    // `cm remove` refuses the new path; at the old one it records the delete and leaves the file as private.
    const renamed: PendingChange = { ...change('src/Hero.cs', ['locallyMoved']), oldPath: 'src/Player.cs' };
    expect(changesToDelete([renamed])).toEqual({ removed: ['src/Player.cs'], trashed: ['src/Hero.cs'], rows: [renamed] });
  });

  it('takes nothing from a selection with nothing to delete', () => {
    expect(changesToDelete([change('src/a.ts', ['deleted']), change('src/b.ts', ['replaced'])])).toEqual({ removed: [], trashed: [], rows: [] });
  });
});

describe('deleteQuestion', () => {
  const added = change('src/new.ts', ['added']);
  const edited = change('src/map.ts', ['checkedOut', 'changed']);
  const gone = change('src/old.ts', ['locallyDeleted']);

  it('says an item never checked in is gone for good, naming one and counting several', () => {
    expect(deleteQuestion([added])).toEqual({ title: 'Delete new.ts?', message: "It was never checked in, so it can't be restored." });
    expect(deleteQuestion([added, change('b.ts', ['added'])])).toEqual({
      title: 'Delete 2 items?',
      message: "They were never checked in, so they can't be restored.",
    });
  });

  it('says undo brings back a checked-in item, without its edits', () => {
    expect(deleteQuestion([gone]).message).toBe('Undo the changes to get it back.');
    expect(deleteQuestion([gone, change('src/moved.ts', ['moved'])]).message).toBe('Undo the changes to get them back.');
    expect(deleteQuestion([edited]).message).toBe('Your edits are lost. Undo the changes to get it back, as last checked in.');
  });

  it('says a file moved on disk goes to the trash, edits and all', () => {
    const renamed: PendingChange = { ...change('src/hero.ts', ['locallyMoved', 'changed']), oldPath: 'src/player.ts' };
    expect(deleteQuestion([renamed]).message).toBe(`It goes to the ${TRASH_NAME}, where you can restore it.`);
    expect(deleteQuestion([renamed, gone]).message).toBe(`hero.ts goes to the ${TRASH_NAME}, where you can restore it. Undo the changes to get the rest back.`);
  });

  it('names what never comes back when the selection mixes them', () => {
    expect(deleteQuestion([added, gone]).message).toBe("new.ts was never checked in, so it can't be restored. Undo the changes to get the rest back.");
    expect(deleteQuestion([added, change('b.ts', ['added']), edited]).message).toBe(
      "2 items were never checked in, so they can't be restored. Edited files lose their edits. Undo the changes to get the rest back, as last checked in.",
    );
  });

  it('says private items can be restored from the trash', () => {
    const draft = change('notes.txt', ['private']);
    expect(deleteQuestion([draft])).toEqual({ title: 'Delete notes.txt?', message: `It goes to the ${TRASH_NAME}, where you can restore it.` });
    expect(deleteQuestion([draft, change('b.txt', ['private'])]).message).toBe(`They go to the ${TRASH_NAME}, where you can restore them.`);
    expect(deleteQuestion([draft, added]).message).toBe(`notes.txt goes to the ${TRASH_NAME}, where you can restore it. new.ts was never checked in, so it can't be restored.`);
    expect(deleteQuestion([draft, change('b.txt', ['private']), edited]).message).toBe(
      `2 items go to the ${TRASH_NAME}, where you can restore them. Edited files lose their edits. Undo the changes to get the rest back, as last checked in.`,
    );
  });

  it('says a folder goes with everything in it', () => {
    expect(deleteQuestion([change('src', ['moved'], 'directory')]).message).toBe('A folder goes with everything in it. Undo the changes to get it back.');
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
