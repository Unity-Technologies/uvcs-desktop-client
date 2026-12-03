import { describe, expect, it } from 'vitest';
import { directoryConflictIdentity } from '@shared/domain/directoryConflictIdentity';
import type { DirectoryConflict } from '@shared/domain/merge';
import { mergePlanOf } from '../cm/mergeOutput';
import { recordsIn, recordsOutput } from '../cm/testing/cmOutput';
import { TREE_ITEMS } from '../cm/treeItems';
import { conflictFolderOf, readConflictListing, withDirectoryRepositories } from './directoryConflictRepositories';

// As `cm merge` printed them for scripts/sandboxes/xlink-conflicts.sh: a read-only xlink in the merged repository, and a
// file and a read-only xlink inside the writable xlink /Packages/Engine.
const SHADERS = ['DIR_CONFLICT', 'XLINK', 'Xlink conflict', 'Changed.', 'Changed Xlink to: xlink:Shaders:/@2@shaders@local', 'Changed Xlink to: xlink:Shaders:/@3@shaders@local', '8f51a15c-9207-4d94-aaa1-3d83aa54d7b9', 'True', 'CHG', '/Packages/Shaders', 'CHG', '/Packages/Shaders'];
const LEGACY = ['DIR_CONFLICT', 'RM_CHG', 'Delete/Change conflict', 'Deleted.', 'Deleted /Packages/Engine/Runtime/Legacy.cs', 'Modified /Packages/Engine/Runtime/Legacy.cs', '19', 'False', 'RM', '/Packages/Engine/Runtime/Legacy.cs', 'CHG', '/Packages/Engine/Runtime/Legacy.cs'];
const FONTS = ['DIR_CONFLICT', 'XLINK', 'Xlink conflict', 'Changed.', 'Changed Xlink to: xlink:Fonts:/@2@fonts@local', 'Changed Xlink to: xlink:Fonts:/@3@fonts@local', '63aa2be7-bc8d-4a54-b293-cf6c7d05f38f', 'True', 'CHG', '/Packages/Engine/Fonts', 'CHG', '/Packages/Engine/Fonts'];
// The same xlink conflict once a directory decision is applied: `cm` names its changesets by their GUIDs.
const SHADERS_STORED = [
  ...SHADERS.slice(0, 4),
  'Changed Xlink to: xlink:8f51a15c-9207-4d94-aaa1-3d83aa54d7b9:Shaders:/@9d5b9d0d-9315-49e9-9f2c-454b05509a0a@shaders@local',
  'Changed Xlink to: xlink:8f51a15c-9207-4d94-aaa1-3d83aa54d7b9:Shaders:/@ba7cbe9e-0d81-4e07-8621-09187b826de0@shaders@local',
  ...SHADERS.slice(6),
];

const conflictsOf = (...records: string[][]): DirectoryConflict[] => mergePlanOf(records).directoryConflicts;
const FOLDERS = new Map([
  ['/Packages', 'game@local'],
  ['/Packages/Engine', 'engine@local'],
  ['/Packages/Engine/Runtime', 'engine@local'],
]);

describe('conflictFolderOf', () => {
  it('is the folder holding the item, the root for an item at the root', () => {
    const [legacy, fonts] = conflictsOf(LEGACY, FONTS);
    expect(conflictFolderOf(legacy!)).toBe('/Packages/Engine/Runtime');
    expect(conflictFolderOf(fonts!)).toBe('/Packages/Engine');
    expect(conflictFolderOf({ ...legacy!, destination: { ...legacy!.destination, path: '/README.md' } })).toBe('/');
  });
});

describe('readConflictListing', () => {
  it("reads a listed folder's own entry as the folder, with the repository holding it, and the rest as items", () => {
    const listing = recordsOutput(
      TREE_ITEMS,
      { name: '.', wkpath: '/Packages/Engine', type: 'dir', repspec: 'rep:engine@local', revid: 41, itemid: 3 },
      { name: 'Fonts -> xlink -> / 3@fonts@local', wkpath: '/Packages/Engine/Fonts', type: 'dir', repspec: 'rep:fonts@local', revid: 7, itemid: 3 },
    );
    expect(recordsIn(listing, readConflictListing)).toEqual([
      { kind: 'folder', path: '/Packages/Engine', repository: 'engine@local' },
      { kind: 'item', item: expect.objectContaining({ path: 'Packages/Engine/Fonts', repository: 'fonts@local' }) },
    ]);
  });
});

describe('withDirectoryRepositories', () => {
  it('names the repository each conflict is in from the folder holding it: an xlinked one inside a writable xlink', () => {
    const completed = withDirectoryRepositories(conflictsOf(SHADERS, LEGACY, FONTS), FOLDERS, new Map());
    expect(completed.map(({ destination, repository }) => [destination.path, repository])).toEqual([
      ['/Packages/Shaders', 'game@local'],
      ['/Packages/Engine/Runtime/Legacy.cs', 'engine@local'],
      ['/Packages/Engine/Fonts', 'engine@local'],
    ]);
  });

  it("leaves the repository unknown when the destination's tree has no folder for the conflict", () => {
    expect(withDirectoryRepositories(conflictsOf(LEGACY), new Map(), new Map())[0]!.repository).toBeUndefined();
  });

  it('takes a conflict known before a decision as it was: its repository, and the changesets cm now names by GUID', () => {
    const [before] = withDirectoryRepositories(conflictsOf(SHADERS), FOLDERS, new Map());
    const known = new Map([[directoryConflictIdentity(before!), before!]]);

    const [after] = withDirectoryRepositories(conflictsOf(SHADERS_STORED), new Map(), known);

    expect(after!.repository).toBe('game@local');
    expect(after!.source.xlink).toEqual({ repository: 'shaders@local', folder: '/', changeset: 2 });
    expect(after!.destination.xlink).toEqual({ repository: 'shaders@local', folder: '/', changeset: 3 });
  });
});
