import { describe, expect, it } from 'vitest';
import type { TreeItem } from '@shared/domain/explorer';
import type { ChangeKind, PendingChange } from '@shared/domain/pendingChanges';
import { fileMenuTargets, hasRevisionsToShow, historyPageOf, itemViews } from './fileMenuTargets';
import { PendingChangesIndex } from './itemStatus';

const item = (path: string, overrides: Partial<TreeItem> = {}): TreeItem => ({
  path,
  name: path.slice(path.lastIndexOf('/') + 1),
  itemType: 'file',
  size: 1,
  date: '',
  isPrivate: false,
  isCheckedOut: false,
  changeset: 1,
  branch: '/main',
  owner: 'jane',
  revisionId: 2,
  parentRevisionId: -1,
  repository: 'game@local',
  itemId: 3,
  ...overrides,
});

const change = (path: string, kind: ChangeKind): PendingChange => ({ path, kinds: [kind], itemType: 'file', size: 1, lastModified: '' });

describe('fileMenuTargets', () => {
  it('offers no undo for private items, which the pending changes list too', () => {
    const index = new PendingChangesIndex([change('notes.txt', 'private'), change('app.ts', 'changed')]);
    const targets = fileMenuTargets([item('notes.txt', { isPrivate: true }), item('app.ts')], index);
    expect(targets.undoable.map((undoable) => undoable.path)).toEqual(['app.ts']);
    expect(targets.privateItems.map((privateItem) => privateItem.path)).toEqual(['notes.txt']);
  });

  it('checks out only controlled items with nothing pending', () => {
    const index = new PendingChangesIndex([change('app.ts', 'changed')]);
    const targets = fileMenuTargets([item('app.ts'), item('lib.ts'), item('co.ts', { isCheckedOut: true }), item('new.txt', { isPrivate: true })], index);
    expect(targets.checkoutCandidates.map((candidate) => candidate.path)).toEqual(['lib.ts']);
  });

  it('changes the revision type of files only, never through a link', () => {
    const targets = fileMenuTargets([item('a.txt'), item('link', { itemType: 'symlink' }), item('src', { itemType: 'directory' })], new PendingChangesIndex([]));
    expect(targets.typedFiles.map((file) => file.path)).toEqual(['a.txt']);
  });
});

describe('fileMenuTargets checkinable', () => {
  it('checks in the selected new file and changed folder, nothing else pending', () => {
    const index = new PendingChangesIndex([change('notes.txt', 'private'), change('src/app.ts', 'changed'), change('docs/a.md', 'changed')]);
    const targets = fileMenuTargets([item('notes.txt', { isPrivate: true }), item('src', { itemType: 'directory' })], index);
    expect(targets.checkinable.map((checkin) => checkin.path).sort()).toEqual(['notes.txt', 'src/app.ts']);
  });

  it('has nothing to check in for items with nothing pending', () => {
    expect(fileMenuTargets([item('lib.ts')], new PendingChangesIndex([change('app.ts', 'changed')])).checkinable).toEqual([]);
  });
});

describe('hasRevisionsToShow', () => {
  it('holds for controlled items, not for private or just added ones', () => {
    const index = new PendingChangesIndex([change('new.ts', 'added'), change('app.ts', 'changed')]);
    expect(hasRevisionsToShow(item('app.ts'), index)).toBe(true);
    expect(hasRevisionsToShow(item('lib.ts'), index)).toBe(true);
    expect(hasRevisionsToShow(item('new.ts', { revisionId: -1 }), index)).toBe(false);
    expect(hasRevisionsToShow(item('notes.txt', { isPrivate: true }), index)).toBe(false);
  });
});

describe('itemViews', () => {
  const none = new PendingChangesIndex([]);

  it("leads a controlled file to its history, its annotations and its diff", () => {
    expect(itemViews(item('app.ts'), none)).toEqual({ history: true, annotate: true, changes: true, byPath: true });
  });

  it('leads a folder to its history only, and the workspace root nowhere: its history is the whole repository', () => {
    expect(itemViews(item('src', { itemType: 'directory' }), none)).toEqual({ history: true, annotate: false, changes: false, byPath: true });
    expect(itemViews(item('', { itemType: 'directory' }), none)).toEqual({ history: false, annotate: false, changes: false, byPath: true });
  });

  it('has no history or annotations for a file without revisions yet', () => {
    const added = new PendingChangesIndex([change('new.ts', 'added')]);
    expect(itemViews(item('new.ts'), added)).toEqual({ history: false, annotate: false, changes: true, byPath: true });
    expect(itemViews(item('notes.txt', { isPrivate: true }), none)).toEqual({ history: false, annotate: false, changes: false, byPath: true });
  });
});

describe('historyPageOf', () => {
  it("reads a workspace file's history by its path", () => {
    expect(historyPageOf(item('src/a.cs'))).toEqual({ kind: 'history', path: 'src/a.cs' });
  });

  it('reads it by its revision outside a workspace, or when it was moved on disk: cm knows neither path then', () => {
    const revision = { revisionId: 2, repository: 'game@local' };
    expect(historyPageOf(item('src/a.cs'), { inWorkspace: false })).toEqual({ kind: 'history', path: 'src/a.cs', revision });
    expect(historyPageOf(item('src/b.cs', { loadedPath: 'src/a.cs' }))).toEqual({ kind: 'history', path: 'src/b.cs', revision });
  });
});

describe('an item moved on disk', () => {
  const moved = item('src/Gun.cs', { loadedPath: 'src/Weapon.cs' });
  const inMovedFolder = item('Folder2/A.cs', { loadedPath: 'Folder/A.cs' });
  const movedChange: PendingChange = { path: 'src/Gun.cs', oldPath: 'src/Weapon.cs', kinds: ['locallyMoved'], itemType: 'file', size: 1, lastModified: '' };
  const index = new PendingChangesIndex([movedChange]);

  it('offers nothing cm runs on its path: cm takes neither path until the move is recorded', () => {
    const targets = fileMenuTargets([moved, inMovedFolder], index);
    expect(targets.checkoutCandidates).toEqual([]);
    expect(targets.typedFiles).toEqual([]);
    expect(itemViews(moved, index)).toEqual({ history: true, annotate: false, changes: true, byPath: false });
    expect(itemViews(inMovedFolder, index)).toMatchObject({ history: true, annotate: false, byPath: false });
  });

  it('undoes its move, which cm records at its new path', () => {
    expect(fileMenuTargets([moved], index).undoable).toEqual([movedChange]);
  });
});
