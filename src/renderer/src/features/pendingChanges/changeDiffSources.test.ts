import { describe, expect, it } from 'vitest';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { changeDiffSources, offersUndoCheckout } from './changeDiffSources';

const change = (kinds: PendingChange['kinds']): PendingChange => ({ path: 'src/a.ts', kinds, itemType: 'file', size: 1, lastModified: '' });
const onDisk = { kind: 'workspaceFile', path: 'src/a.ts' };
const loaded = { kind: 'workspaceBase', path: 'src/a.ts' };
const nothing = { kind: 'empty' };

describe('changeDiffSources', () => {
  it('compares the loaded revision with the file on disk for an edit or a move', () => {
    expect(changeDiffSources(change(['checkedOut', 'changed']))).toEqual({ original: loaded, modified: onDisk });
    expect(changeDiffSources(change(['moved', 'changed']))).toEqual({ original: loaded, modified: onDisk });
  });

  it("compares a file moved on disk with the revision loaded at its old path, where the workspace's tree still has it", () => {
    const moved: PendingChange = { ...change(['locallyMoved']), oldPath: 'src/old.ts' };
    expect(changeDiffSources(moved)).toEqual({ original: { kind: 'workspaceBase', path: 'src/old.ts', of: 'src/a.ts' }, modified: onDisk });
  });

  it('shows a file with no revision yet as all new', () => {
    for (const kinds of [['added'], ['private'], ['ignored'], ['cloaked']] as PendingChange['kinds'][]) {
      expect(changeDiffSources(change(kinds))).toEqual({ original: nothing, modified: onDisk });
    }
  });

  it('shows a deleted file as all gone, reading nothing from disk', () => {
    expect(changeDiffSources(change(['deleted']))).toEqual({ original: loaded, modified: nothing });
    expect(changeDiffSources(change(['locallyDeleted']))).toEqual({ original: loaded, modified: nothing });
  });
});

describe('offersUndoCheckout', () => {
  it('offers to undo the checkout of a file edited back to its loaded revision', () => {
    expect(offersUndoCheckout(change(['checkedOut', 'changed']))).toBe(true);
  });

  it('offers nothing for a file not checked out', () => {
    expect(offersUndoCheckout(change(['changed']))).toBe(false);
  });

  it('offers nothing for a checkout moved on disk: undoing it would bring the file back at its old path beside the moved one', () => {
    expect(offersUndoCheckout({ ...change(['checkedOut', 'locallyMoved']), oldPath: 'src/old.ts' })).toBe(false);
  });
});
