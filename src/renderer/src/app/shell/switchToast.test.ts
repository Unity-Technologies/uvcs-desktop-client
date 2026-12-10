import { describe, expect, it } from 'vitest';
import { switchToast, wholeBranchToast } from './switchToast';

const words = (toast: ReturnType<typeof switchToast>) => ({ kind: toast.kind, title: toast.title, detail: toast.detail, action: toast.action?.label });

describe('switchToast', () => {
  it('says where the workspace went, leaving the line below to what was written when nothing else happened', () => {
    expect(words(switchToast({ kind: 'switched' }, '/main/task', true))).toEqual({ kind: 'success', title: 'Switched to /main/task', detail: undefined, action: undefined });
  });

  it('tells where left changes stayed below the title, which stays short', () => {
    expect(words(switchToast({ kind: 'left', count: 1, sourceName: '/main', shelveId: 2 }, '/main/task', true))).toEqual({
      kind: 'success',
      title: 'Switched to /main/task',
      detail: 'Your change stayed on main, in shelve 2.',
      action: undefined,
    });
    expect(switchToast({ kind: 'left', count: 3, sourceName: '/main', shelveId: 2, restored: { count: 1 } }, '/main/task', true).detail).toBe(
      'Your 3 changes stayed on main, in shelve 2. Restored the 1 change you left here.',
    );
  });

  it('says the changes were undone, as the user chose', () => {
    expect(words(switchToast({ kind: 'discarded', count: 4 }, '/main/task', true))).toEqual({ kind: 'success', title: 'Switched to /main/task', detail: 'Undid 4 changes.', action: undefined });
    expect(switchToast({ kind: 'discarded', count: 1, restored: { count: 2 } }, '/main/task', true).detail).toBe('Undid 1 change. Restored the 2 changes you left here.');
  });

  it('offers the changes restored or brought along', () => {
    expect(words(switchToast({ kind: 'switched', restored: { count: 2 } }, '/main/task', true))).toEqual({
      kind: 'success',
      title: 'Switched to /main/task',
      detail: 'Restored the 2 changes you left here.',
      action: 'View',
    });
    expect(words(switchToast({ kind: 'brought' }, '/main/task', true))).toEqual({ kind: 'success', title: 'Switched to /main/task', detail: 'Your changes came along.', action: 'View' });
  });

  it('leads to the merge when the changes brought along wait for decisions', () => {
    expect(words(switchToast({ kind: 'bringPending', conflictCount: 2, shelveId: 5, mergesHere: true }, '/main/task', true))).toEqual({
      kind: 'info',
      title: 'Switched to /main/task',
      detail: '2 files need your decision to bring your changes. They’re safe in shelve 5.',
      action: 'Resolve now',
    });
    expect(switchToast({ kind: 'bringPending', conflictCount: 0, shelveId: 5, mergesHere: true }, '/main/task', true).detail).toBe('Your changes weren’t applied yet. They’re safe in shelve 5.');
  });

  it('offers no merge in a partial workspace, which can’t take one, and says where the changes can come back', () => {
    expect(words(switchToast({ kind: 'bringPending', conflictCount: 2, shelveId: 5, mergesHere: false }, '/main/task', true))).toEqual({
      kind: 'info',
      title: 'Switched to /main/task',
      detail: '2 files need a merge to bring your changes, which a partial workspace can’t take. They’re safe in shelve 5. To apply it here, download the whole branch: right-click the workspace at the top of the window.',
      action: undefined,
    });
  });

  it('says to switch to a branch first when a partial workspace switched to a changeset', () => {
    expect(switchToast({ kind: 'bringPending', conflictCount: 2, shelveId: 5, mergesHere: false }, 'cs:12', false).detail).toMatch(
      /To apply it here, switch to a branch, then download the whole branch: right-click/,
    );
  });

  it('counts the unchanged checkouts it undid', () => {
    expect(switchToast({ kind: 'undidUnchangedCheckouts', count: 1 }, '/main/task', true).detail).toBe('Undid 1 unchanged checkout.');
  });

  it('tells which private file was in the way and the name cm kept it under', () => {
    const ending = switchToast({ kind: 'switched', renamedPrivates: [{ path: 'src/a.txt', renamedTo: 'src/a.txt.private.0' }] }, '/main/t1', true);

    expect(ending).toMatchObject({ title: 'Switched to /main/t1', detail: 'Your private file a.txt was in the way: it’s kept as a.txt.private.0.' });
  });

  it('adds the private files in the way to what happened to the changes', () => {
    const renamedPrivates = ['a', 'b'].map((name) => ({ path: name, renamedTo: `${name}.private.0` }));
    const ending = switchToast({ kind: 'bringPending', shelveId: 7, conflictCount: 1, mergesHere: true, renamedPrivates }, '/main/t1', true);

    expect(ending.detail).toBe('1 file needs your decision to bring your changes. They’re safe in shelve 7. 2 private files were in the way: they’re kept renamed, as name.private.0.');
  });
});

describe('wholeBranchToast', () => {
  it('says the whole branch is now on disk and the workspace standard, with what happened to the changes below', () => {
    expect(words(wholeBranchToast({ kind: 'switched' }, '/main/task'))).toEqual({
      kind: 'success',
      title: 'Downloaded all of task',
      detail: 'This is now a standard workspace.',
      action: undefined,
    });
    expect(words(wholeBranchToast({ kind: 'brought' }, '/main'))).toEqual({
      kind: 'success',
      title: 'Downloaded all of main',
      detail: 'This is now a standard workspace. Your changes came along.',
      action: 'View',
    });
    expect(wholeBranchToast({ kind: 'discarded', count: 2 }, '/main').detail).toBe('This is now a standard workspace. Undid 2 changes.');
  });
});
