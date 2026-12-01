import { describe, expect, it } from 'vitest';
import type { TreeItem } from '@shared/domain/explorer';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { directoriesHoldingMoved, localMovesOf, withLocalMoves } from './localMoves';

function controlled(path: string, itemType: TreeItem['itemType'] = 'file'): TreeItem {
  return {
    path,
    name: path.split('/').at(-1)!,
    itemType,
    size: 20,
    date: '2026-11-30',
    isPrivate: false,
    isCheckedOut: false,
    changeset: 7,
    branch: '/main',
    owner: 'ana',
    revisionId: 70,
    parentRevisionId: 60,
    repository: 'game@local',
    itemId: 700,
  };
}

function onDisk(path: string, itemType: TreeItem['itemType'] = 'file'): TreeItem {
  return { ...controlled(path, itemType), size: 21, date: '2026-12-01', isPrivate: true, changeset: null, branch: '', owner: '', revisionId: -1, parentRevisionId: -1, repository: '', itemId: -1 };
}

function movedOnDisk(oldPath: string, path: string, itemType: PendingChange['itemType'] = 'file'): PendingChange {
  return { path, oldPath, kinds: ['locallyMoved'], itemType, size: 21, lastModified: '' };
}

describe('localMovesOf', () => {
  it('takes the items moved on disk whose old path cm knows', () => {
    const moves = localMovesOf([
      movedOnDisk('Renamed.cs', 'Renamed2.cs'),
      { path: 'Moved.cs', oldPath: 'Dir/Moved.cs', kinds: ['moved'], itemType: 'file', size: 1, lastModified: '' },
      { path: 'Lost.cs', kinds: ['locallyMoved'], itemType: 'file', size: 1, lastModified: '' },
    ]);
    expect(moves).toEqual([{ path: 'Renamed2.cs', oldPath: 'Renamed.cs' }]);
  });
});

describe('withLocalMoves', () => {
  it('shows a file renamed on disk once, at its new name, with the revision it was loaded from', () => {
    const listings = new Map([['', [controlled('Renamed.cs'), controlled('Kept.cs'), onDisk('Renamed2.cs')]]]);

    const shown = withLocalMoves(listings, localMovesOf([movedOnDisk('Renamed.cs', 'Renamed2.cs')]));

    expect(shown.get('')).toEqual([
      controlled('Kept.cs'),
      { ...controlled('Renamed.cs'), path: 'Renamed2.cs', name: 'Renamed2.cs', size: 21, date: '2026-12-01', loadedPath: 'Renamed.cs' },
    ]);
  });

  it('finds the revision of a file moved to another folder in its old folder', () => {
    const listings = new Map([
      ['', [controlled('Old', 'directory'), controlled('New', 'directory')]],
      ['Old', [controlled('Old/a.cs')]],
      ['New', [onDisk('New/a.cs')]],
    ]);

    const shown = withLocalMoves(listings, localMovesOf([movedOnDisk('Old/a.cs', 'New/a.cs')]));

    expect(shown.get('Old')).toEqual([]);
    expect(shown.get('New')).toEqual([{ ...controlled('Old/a.cs'), path: 'New/a.cs', name: 'a.cs', size: 21, date: '2026-12-01', loadedPath: 'Old/a.cs' }]);
  });

  it('shows what a folder renamed on disk holds as the revisions under its old name', () => {
    const listings = new Map([
      ['', [controlled('Folder', 'directory'), onDisk('Folder2', 'directory')]],
      ['Folder', [controlled('Folder/A.cs')]],
      ['Folder2', [onDisk('Folder2/A.cs'), onDisk('Folder2/notes.txt')]],
    ]);

    const shown = withLocalMoves(listings, localMovesOf([movedOnDisk('Folder', 'Folder2', 'directory')]));

    expect(shown.get('')!.map((item) => [item.path, item.loadedPath, item.isPrivate])).toEqual([['Folder2', 'Folder', false]]);
    expect(shown.get('Folder2')).toEqual([
      { ...controlled('Folder/A.cs'), path: 'Folder2/A.cs', name: 'A.cs', size: 21, date: '2026-12-01', loadedPath: 'Folder/A.cs' },
      onDisk('Folder2/notes.txt'),
    ]);
  });

  it('leaves the new name private until its old folder is listed', () => {
    const listings = new Map([['New', [onDisk('New/a.cs')]]]);

    const shown = withLocalMoves(listings, localMovesOf([movedOnDisk('Old/a.cs', 'New/a.cs')]));

    expect(shown.get('New')).toEqual([onDisk('New/a.cs')]);
  });

  it('keeps the listings themselves when nothing was moved on disk, so the tree is not rebuilt', () => {
    const listings = new Map([['', [controlled('Kept.cs')]]]);

    expect(withLocalMoves(listings, [])).toBe(listings);
    const shown = withLocalMoves(new Map([...listings, ['Old', [controlled('Old/a.cs')]]]), localMovesOf([movedOnDisk('Old/a.cs', 'New/a.cs')]));
    expect(shown.get('')).toBe(listings.get(''));
  });
});

describe('directoriesHoldingMoved', () => {
  const moves = localMovesOf([movedOnDisk('Old/a.cs', 'New/a.cs'), movedOnDisk('Folder', 'Folder2', 'directory'), movedOnDisk('Renamed.cs', 'Renamed2.cs')]);

  it('names the old folders of the items moved into a listed folder, and of a listed folder renamed on disk', () => {
    expect(directoriesHoldingMoved(moves, ['', 'New', 'Folder2', 'Folder2/Sub'])).toEqual(['Old', 'Folder', 'Folder/Sub']);
  });

  it('names none for folders that hold nothing moved on disk', () => {
    expect(directoriesHoldingMoved(moves, ['Assets'])).toEqual([]);
  });
});
