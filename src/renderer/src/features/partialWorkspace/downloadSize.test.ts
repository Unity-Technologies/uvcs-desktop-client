import { describe, expect, it } from 'vitest';
import type { FilesSize, TreeItem } from '@shared/domain/explorer';
import type { ItemType } from '@shared/domain/pendingChanges';
import { downloadedPaths, downloadSizeOf, downloadSummary, readsTreeSize, sizeFromListings, type DownloadSize, type SizeRead } from './downloadSize';

function item(path: string, itemType: ItemType, size = 0): TreeItem {
  return {
    path,
    name: path.slice(path.lastIndexOf('/') + 1),
    itemType,
    size,
    date: '',
    isPrivate: false,
    isCheckedOut: false,
    changeset: 1,
    branch: '/main',
    owner: '',
    revisionId: 1,
    parentRevisionId: -1,
    repository: 'game@local',
    itemId: 1,
  };
}

/** A repository holding `Assets/{Textures/,hero.fbx,Player.cs}`, `Lib` (an xlink) and `readme.md`. */
const listings = new Map<string, TreeItem[]>([
  ['', [item('Assets', 'directory'), item('Lib', 'xlink'), item('readme.md', 'file', 10)]],
  ['Assets', [item('Assets/Textures', 'directory'), item('Assets/hero.fbx', 'binaryFile', 3_000_000), item('Assets/Player.cs', 'file', 2048)]],
]);

describe('downloadedPaths', () => {
  it('keeps the paths Apply downloads, in order, and leaves out what it removes', () => {
    expect(downloadedPaths([{ path: 'b', load: true }, { path: 'c', load: false }, { path: 'a', load: true }])).toEqual(['b', 'a']);
  });
});

describe('sizeFromListings', () => {
  it('adds up the files the folder listings read, in the root and below it', () => {
    expect(sizeFromListings(['readme.md', 'Assets/hero.fbx', 'Assets/Player.cs'], listings)).toEqual({ files: 3, bytes: 3_002_058 });
  });

  it('leaves a folder or an xlink to the whole tree, which alone tells the files below it', () => {
    expect(sizeFromListings(['readme.md', 'Assets/Textures'], listings)).toBeNull();
    expect(sizeFromListings(['Lib'], listings)).toBeNull();
  });

  it('leaves to the whole tree a path whose folder is not read', () => {
    expect(sizeFromListings(['Docs/guide.md'], listings)).toBeNull();
  });

  it('tells nothing to download as no files', () => {
    expect(sizeFromListings([], listings)).toEqual({ files: 0, bytes: 0 });
  });
});

describe('readsTreeSize', () => {
  it('reads the whole tree for a folder or an xlink, once there is a tree', () => {
    expect(readsTreeSize(['Assets'], null, 12)).toBe(true);
    expect(readsTreeSize(['Assets'], null, null)).toBe(false);
  });

  it('never reads it for files the listings sum, or when nothing is downloaded', () => {
    expect(readsTreeSize(['readme.md'], { files: 1, bytes: 10 }, 12)).toBe(false);
    expect(readsTreeSize([], null, 12)).toBe(false);
  });
});

describe('downloadSizeOf', () => {
  const read = (overrides: Partial<SizeRead>): SizeRead => ({ current: true, data: undefined, failed: false, ...overrides });

  it('shows the listings sum at once, with no read', () => {
    expect(downloadSizeOf({ files: 2, bytes: 30 }, null)).toEqual({ size: { files: 2, bytes: 30 }, counting: false });
  });

  it("counts while the tree's read runs, or is still of the paths chosen before", () => {
    expect(downloadSizeOf(null, read({}))).toEqual({ size: undefined, counting: true });
    expect(downloadSizeOf(null, read({ current: false, data: { files: 9, bytes: 9 } }))).toEqual({ size: undefined, counting: true });
    expect(downloadSizeOf(null, read({ current: false, failed: true }))).toEqual({ size: undefined, counting: true });
  });

  it("shows the tree's read once it is of the paths chosen now", () => {
    expect(downloadSizeOf(null, read({ data: { files: 31_832, bytes: 7_226_000_000 } }))).toEqual({ size: { files: 31_832, bytes: 7_226_000_000 }, counting: false });
  });

  it('leaves the size untold when the read failed, or there is nothing to read', () => {
    expect(downloadSizeOf(null, read({ failed: true }))).toEqual({ size: undefined, counting: false });
    expect(downloadSizeOf(null, null)).toEqual({ size: undefined, counting: false });
  });
});

describe('downloadSummary', () => {
  const told = (size: FilesSize): DownloadSize => ({ size, counting: false });
  const untold: DownloadSize = { size: undefined, counting: false };
  const download = { path: 'a', load: true };
  const removal = { path: 'c', load: false };

  it('says the files Apply downloads and their size once told', () => {
    expect(downloadSummary([download], told({ files: 31_832, bytes: 7_226_000_000 }))).toBe('31,832 files (6.7 GB) to download');
    expect(downloadSummary([download], told({ files: 1, bytes: 2048 }))).toBe('1 file (2.0 KB) to download');
    expect(downloadSummary([download, removal], told({ files: 4, bytes: 100 }))).toBe('4 files (100 B) to download, 1 to remove');
  });

  it('counts the items Apply downloads until the size is told, or when they hold no file', () => {
    expect(downloadSummary([download], untold)).toBe('1 item to download');
    expect(downloadSummary([download, { path: 'b', load: true }, removal], untold)).toBe('2 items to download, 1 to remove');
    expect(downloadSummary([download], told({ files: 0, bytes: 0 }))).toBe('1 item to download');
  });

  it('says while it counts the files', () => {
    expect(downloadSummary([download, removal], { size: undefined, counting: true })).toBe('1 item to download, 1 to remove (counting files…)');
  });

  it('says what Apply removes alone, or that nothing changes', () => {
    expect(downloadSummary([removal, { path: 'd', load: false }], told({ files: 0, bytes: 0 }))).toBe('2 items to remove');
    expect(downloadSummary([], untold)).toBe('No changes');
  });
});
