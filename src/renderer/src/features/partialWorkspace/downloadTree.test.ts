import { describe, expect, it } from 'vitest';
import type { TreeItem } from '@shared/domain/explorer';
import type { ItemType } from '@shared/domain/pendingChanges';
import type { WorkspaceSelector } from '@shared/domain/workspace';
import { downloadRules, toggled } from './downloadSelection';
import {
  downloadChangeMarker,
  downloadKey,
  downloadRows,
  downloadSearchOf,
  downloadTreeOf,
  downloadTreePoint,
  foldersToReadLoaded,
  revealedDownload,
  rootStatus,
  type DownloadRow,
} from './downloadTree';

function item(path: string, itemType: ItemType): TreeItem {
  return {
    path,
    name: path.slice(path.lastIndexOf('/') + 1),
    itemType,
    size: 0,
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

/** A repository holding `Assets/{Textures/a.png,hero.fbx}`, `Lib` (an xlink) and `readme.md`. */
const listings = new Map<string, TreeItem[]>([
  ['', [item('Assets', 'directory'), item('Lib', 'xlink'), item('readme.md', 'file')]],
  ['Assets', [item('Assets/Textures', 'directory'), item('Assets/hero.fbx', 'binaryFile')]],
  ['Assets/Textures', [item('Assets/Textures/a.png', 'binaryFile')]],
]);

/** Each row as `level name [check] marker`: `+` closed folder, `-` open one, `…` being read, `!` failed. */
function summary(rows: readonly DownloadRow[]): string[] {
  return rows.map((row) => {
    const check = row.check === 'mixed' ? '~' : row.check ? 'x' : ' ';
    const marker = !row.expandable ? '' : row.expanded ? ' -' : ' +';
    const note = row.note === 'loading' ? ' …' : row.note === 'failed' ? ' !' : '';
    return `${'  '.repeat(row.level)}${row.name} [${check}]${marker}${note}`;
  });
}

describe('downloadTreeOf', () => {
  it('lists each folder as Files does: folders and xlinks first, then files, each by name', () => {
    const doc = new Map([
      ['', [item('doc/drawings.vsd', 'binaryFile'), item('doc/guide-gui', 'directory'), item('doc/Lib', 'xlink'), item('doc/extensions', 'directory'), item('doc/a.md', 'file')]],
    ]);
    expect(downloadTreeOf(doc, new Map([['', []]])).items.get('')?.map((found) => found.path)).toEqual([
      'doc/extensions',
      'doc/guide-gui',
      'doc/Lib',
      'doc/a.md',
      'doc/drawings.vsd',
    ]);
  });

  it('takes folders and xlinks as folders to open, and everything else as items downloaded whole', () => {
    const tree = downloadTreeOf(listings, new Map([['', []]]));
    expect(tree.items.get('')).toEqual([
      { path: 'Assets', isDirectory: true, iconType: 'directory' },
      { path: 'Lib', isDirectory: true, iconType: 'xlink' },
      { path: 'readme.md', isDirectory: false, iconType: 'file' },
    ]);
    expect(tree.loadedIn.get('')).toEqual([]);
  });

  it('takes a folder `cm ls` lists with an xlink target as an xlink to open', () => {
    const xlinked: TreeItem = {
      ...item('Lib', 'directory'),
      xlink: { writable: false, path: '/', changeset: 12, repository: 'lib', server: 'local' },
    };
    const tree = downloadTreeOf(new Map([['', [xlinked]]]), new Map([['', []]]));
    expect(tree.items.get('')).toEqual([{ path: 'Lib', isDirectory: true, iconType: 'xlink' }]);
  });

  it('opens an xlink to the items of its repository, and downloads one picked inside it by its path', () => {
    const withLib = new Map([...listings, ['Lib', [item('Lib/Runtime', 'directory'), item('Lib/Physics.cs', 'file')]]]);
    const tree = downloadTreeOf(withLib, new Map([['', ['Lib']], ['Lib', ['Lib/Runtime']]]));
    const choices = toggled('Lib/Physics.cs', tree, new Map());
    expect(summary(downloadRows(tree, choices, new Set(['Lib']), new Map()))).toEqual([
      'Assets [ ] +',
      'Lib [x] -',
      '  Runtime [x] +',
      '  Physics.cs [x]',
      'readme.md [ ]',
    ]);
    expect(downloadRules(tree, choices)).toEqual([{ path: 'Lib/Physics.cs', load: true }]);
  });
});

describe('foldersToReadLoaded', () => {
  it('reads what the root and each open loaded folder hold, once', () => {
    const tree = downloadTreeOf(listings, new Map([['', ['Assets']]]));
    expect(foldersToReadLoaded(tree, new Set(['Assets', 'Assets/Textures']))).toEqual(['', 'Assets']);
  });

  it('never asks about a folder that isn’t loaded, which cm can’t list', () => {
    const tree = downloadTreeOf(listings, new Map([['', []]]));
    expect(foldersToReadLoaded(tree, new Set(['Assets']))).toEqual(['']);
  });

  it('asks about a folder inside one only once that one is read', () => {
    const before = downloadTreeOf(listings, new Map([['', ['Assets']]]));
    expect(foldersToReadLoaded(before, new Set(['Assets', 'Assets/Textures']))).not.toContain('Assets/Textures');
    const after = downloadTreeOf(listings, new Map([['', ['Assets']], ['Assets', ['Assets/Textures']]]));
    expect(foldersToReadLoaded(after, new Set(['Assets', 'Assets/Textures']))).toContain('Assets/Textures');
  });
});

describe('downloadRows', () => {
  const nothingLoaded = downloadTreeOf(listings, new Map([['', []]]));

  it('shows the root’s items, closed, unticked when nothing is loaded', () => {
    expect(summary(downloadRows(nothingLoaded, new Map(), new Set(), new Map()))).toEqual([
      'Assets [ ] +',
      'Lib [ ] +',
      'readme.md [ ]',
    ]);
  });

  it('tags only the folder a whole download or removal starts at, not every item it holds', () => {
    const rows = downloadRows(nothingLoaded, new Map([['Assets', true]]), new Set(['Assets', 'Assets/Textures']), new Map());
    expect(rows.map((row) => [row.path, row.marker])).toEqual([
      ['Assets', 'Download'],
      ['Assets/Textures', undefined],
      ['Assets/Textures/a.png', undefined],
      ['Assets/hero.fbx', undefined],
      ['Lib', undefined],
      ['readme.md', undefined],
    ]);
  });

  it('tags a folder removed whole once, on its own row', () => {
    const loaded = downloadTreeOf(listings, new Map([['', ['Assets']], ['Assets', ['Assets/Textures', 'Assets/hero.fbx']], ['Assets/Textures', ['Assets/Textures/a.png']]]));
    const rows = downloadRows(loaded, new Map([['Assets', false]]), new Set(['Assets', 'Assets/Textures']), new Map());
    expect(rows.filter((row) => row.marker).map((row) => [row.path, row.marker])).toEqual([['Assets', 'Remove']]);
  });

  it('tags each item ticked on its own in a folder partly picked', () => {
    const rows = downloadRows(nothingLoaded, new Map([['Assets/hero.fbx', true]]), new Set(['Assets']), new Map());
    expect(rows.filter((row) => row.marker).map((row) => [row.path, row.marker])).toEqual([['Assets/hero.fbx', 'Download']]);
  });

  it('gives each row the icon Files draws for it', () => {
    const rows = downloadRows(nothingLoaded, new Map(), new Set(['Assets']), new Map());
    expect(rows.map((row) => row.iconType)).toEqual(['directory', 'directory', 'binaryFile', 'xlink', 'file']);
  });

  it('shows an open folder’s items below it, and its check from them', () => {
    const choices = toggled('Assets/hero.fbx', nothingLoaded, new Map());
    expect(summary(downloadRows(nothingLoaded, choices, new Set(['Assets']), new Map()))).toEqual([
      'Assets [~] -',
      '  Textures [ ] +',
      '  hero.fbx [x]',
      'Lib [ ] +',
      'readme.md [ ]',
    ]);
  });

  it('notes an open folder still being read, and one that failed', () => {
    const partlyRead = downloadTreeOf(new Map([['', listings.get('')!], ['Assets', listings.get('Assets')!]]), new Map([['', []]]));
    const rows = downloadRows(partlyRead, new Map(), new Set(['Assets', 'Assets/Textures']), new Map());
    expect(summary(rows)).toContain('  Textures [ ] - …');
    const failed = downloadRows(partlyRead, new Map(), new Set(['Assets', 'Assets/Textures']), new Map([['Assets/Textures', 'Couldn’t read this folder']]));
    expect(summary(failed)).toContain('  Textures [ ] - !');
    expect(failed.find((row) => row.path === 'Assets/Textures')?.failure).toBe('Couldn’t read this folder');
  });

  it('shows a folder of nothing as not expandable once read', () => {
    const empty = downloadTreeOf(new Map([['', [item('Empty', 'directory')]], ['Empty', []]]), new Map([['', []]]));
    expect(summary(downloadRows(empty, new Map(), new Set(['Empty']), new Map()))).toEqual(['Empty [ ]']);
  });

  it('ticks a loaded folder whose loaded items are being read, and notes it', () => {
    const tree = downloadTreeOf(listings, new Map([['', ['Assets']]]));
    expect(summary(downloadRows(tree, new Map(), new Set(['Assets']), new Map()))[0]).toBe('Assets [x] - …');
  });

  it('says what Apply changes on each row: what it loads, unloads, keeps, leaves out, or changes in part', () => {
    const changeOf = (rows: readonly DownloadRow[]) => Object.fromEntries(rows.map((row) => [row.path, row.change]));

    const assetsLoaded = downloadTreeOf(listings, new Map([['', ['Assets']]]));
    expect(changeOf(downloadRows(assetsLoaded, new Map(), new Set(), new Map()))).toEqual({ Assets: 'kept', Lib: 'none', 'readme.md': 'none' });
    const swapped = toggled('readme.md', assetsLoaded, toggled('Assets', assetsLoaded, new Map()));
    expect(changeOf(downloadRows(assetsLoaded, swapped, new Set(), new Map()))).toEqual({ Assets: 'unload', Lib: 'none', 'readme.md': 'load' });

    const heroChosen = toggled('Assets/hero.fbx', nothingLoaded, new Map());
    expect(changeOf(downloadRows(nothingLoaded, heroChosen, new Set(['Assets']), new Map()))).toEqual({
      Assets: 'mixed',
      'Assets/Textures': 'none',
      'Assets/hero.fbx': 'load',
      Lib: 'none',
      'readme.md': 'none',
    });
  });
});

describe('downloadChangeMarker', () => {
  it('names what Apply downloads and what it removes', () => {
    expect(downloadChangeMarker('load')).toBe('Download');
    expect(downloadChangeMarker('unload')).toBe('Remove');
  });

  it('marks nothing Apply keeps, leaves out or changes in part', () => {
    for (const change of ['kept', 'none', 'mixed'] as const) expect(downloadChangeMarker(change)).toBeUndefined();
  });
});

describe('downloadKey', () => {
  const tree = downloadTreeOf(listings, new Map([['', []]]));
  const closed = downloadRows(tree, new Map(), new Set(), new Map());
  const open = downloadRows(tree, new Map(), new Set(['Assets']), new Map());

  it('moves with the arrows, Home and End', () => {
    expect(downloadKey(closed, 'Assets', 'ArrowDown')).toEqual({ select: 'Lib' });
    expect(downloadKey(closed, 'Lib', 'ArrowUp')).toEqual({ select: 'Assets' });
    expect(downloadKey(closed, 'Assets', 'End')).toEqual({ select: 'readme.md' });
    expect(downloadKey(closed, 'readme.md', 'Home')).toEqual({ select: 'Assets' });
  });

  it('opens and closes folders with → and ←, and goes in and out of them', () => {
    expect(downloadKey(closed, 'Assets', 'ArrowRight')).toEqual({ expand: 'Assets' });
    expect(downloadKey(open, 'Assets', 'ArrowRight')).toEqual({ select: 'Assets/Textures' });
    expect(downloadKey(open, 'Assets/hero.fbx', 'ArrowLeft')).toEqual({ select: 'Assets' });
    expect(downloadKey(open, 'Assets', 'ArrowLeft')).toEqual({ expand: 'Assets' });
    expect(downloadKey(closed, 'readme.md', 'ArrowRight')).toEqual({});
    expect(downloadKey(closed, 'Assets', 'ArrowLeft')).toEqual({});
  });

  it('ticks or unticks the selected item with Space', () => {
    expect(downloadKey(closed, 'readme.md', ' ')).toEqual({ check: 'readme.md' });
  });

  it('lets any other key through', () => {
    expect(downloadKey(closed, 'Assets', 'Enter')).toBeUndefined();
    expect(downloadKey(closed, 'Assets', 'a')).toBeUndefined();
  });

  it('starts from the first row when nothing is selected yet', () => {
    expect(downloadKey(closed, '', 'ArrowDown')).toEqual({ select: 'Lib' });
  });
});

describe('rootStatus', () => {
  it('waits for both sides of the root, then shows its items or says it holds none', () => {
    expect(rootStatus(downloadTreeOf(new Map(), new Map([['', []]])), new Map())).toBe('loading');
    expect(rootStatus(downloadTreeOf(listings, new Map()), new Map())).toBe('loading');
    expect(rootStatus(downloadTreeOf(listings, new Map([['', []]])), new Map())).toBe('ready');
    expect(rootStatus(downloadTreeOf(new Map([['', []]]), new Map([['', []]])), new Map())).toBe('empty');
  });

  it('says so when the root couldn’t be read', () => {
    expect(rootStatus(downloadTreeOf(new Map(), new Map()), new Map([['', 'Couldn’t read this folder']]))).toBe('failed');
  });
});

describe('downloadTreePoint', () => {
  const on = (selector: WorkspaceSelector, loadedChangeset: number | null) => ({ selector, loadedChangeset });

  it("shows the tree of the changeset the workspace loaded", () => {
    expect(downloadTreePoint(on({ kind: 'label', name: 'v1' }, 12))).toEqual({ kind: 'changeset', changeset: 12 });
  });

  it("shows a branch's tree when a partial workspace on it loaded no one changeset", () => {
    expect(downloadTreePoint(on({ kind: 'branch', name: '/main/task' }, null))).toEqual({ kind: 'branch', branch: '/main/task' });
  });

  it('shows nothing on a shelve, whose tree is no changeset of the repository', () => {
    expect(downloadTreePoint(on({ kind: 'shelve', name: '7' }, null))).toBeNull();
  });
});

describe('revealedDownload', () => {
  it('opens every folder above a found item and selects it', () => {
    const revealed = revealedDownload('Assets/Textures/a.png', new Set());
    expect([...revealed.expanded].sort()).toEqual(['Assets', 'Assets/Textures']);
    expect(revealed.selected).toBe('Assets/Textures/a.png');
  });

  it('keeps the folders already open, and leaves a found folder itself closed', () => {
    const revealed = revealedDownload('Assets/Textures', new Set(['Lib']));
    expect([...revealed.expanded].sort()).toEqual(['Assets', 'Lib']);
    expect(revealed.selected).toBe('Assets/Textures');
  });

  it('adds nothing when the folders above the item are open already', () => {
    const revealed = revealedDownload('Assets/a.png', new Set(['Assets']));
    expect([...revealed.expanded]).toEqual(['Assets']);
    expect(revealed.selected).toBe('Assets/a.png');
  });

  it('selects an item of the root without opening anything', () => {
    expect(revealedDownload('readme.md', new Set())).toEqual({ expanded: new Set(), selected: 'readme.md' });
  });
});

describe('downloadSearchOf', () => {
  it('searches the changeset the tree shows, and names it so', () => {
    expect(downloadSearchOf({ kind: 'changeset', changeset: 12 }, undefined)).toEqual({ changeset: 12, name: 'changeset 12' });
  });

  it("searches a branch's head once it is read, named by the branch, and nothing before", () => {
    expect(downloadSearchOf({ kind: 'branch', branch: '/main/task' }, 40)).toEqual({ changeset: 40, name: '/main/task' });
    expect(downloadSearchOf({ kind: 'branch', branch: '/main/task' }, undefined)).toBeNull();
  });

  it('searches nothing without a tree', () => {
    expect(downloadSearchOf(null, 40)).toBeNull();
  });
});
