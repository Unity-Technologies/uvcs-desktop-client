import { describe, expect, it } from 'vitest';
import type { ChangeKind, PendingChange } from '@shared/domain/pendingChanges';
import { canBeDeleted, categoryOf, hasRevisions, isShelvable, matchesBranch, movedOnDiskFrom, showsNoEdits } from './changeCategories';

const change = (...kinds: ChangeKind[]): PendingChange => ({ path: 'a.txt', kinds, itemType: 'file', size: 1, lastModified: '' });

describe('categoryOf', () => {
  it('takes the first category of any of its kinds, in precedence order', () => {
    expect(categoryOf(change('checkedOut', 'changed'))).toBe('changed');
    expect(categoryOf(change('changed', 'moved'))).toBe('moved');
    expect(categoryOf(change('moved', 'deleted'))).toBe('deleted');
    expect(categoryOf(change('checkedOut', 'copied'))).toBe('added');
    expect(categoryOf(change('locallyMoved'))).toBe('moved');
    expect(categoryOf(change('private'))).toBe('private');
    expect(categoryOf(change('hiddenChanged', 'cloaked'))).toBe('cloaked');
  });

  it('reads a change of no known kind as changed', () => {
    expect(categoryOf(change())).toBe('changed');
  });
});

describe('matchesBranch', () => {
  it('holds while only files never checked in are pending', () => {
    expect(matchesBranch([change('private'), change('ignored'), change('cloaked')])).toBe(true);
    expect(matchesBranch([change('private'), change('checkedOut', 'changed')])).toBe(false);
    expect(matchesBranch([change('added')])).toBe(false);
  });
});

describe('showsNoEdits', () => {
  it('marks a file checked out and left as it was', () => {
    expect(showsNoEdits(change('checkedOut'))).toBe(true);
    expect(showsNoEdits({ ...change('checkedOut'), itemType: 'binaryFile' })).toBe(true);
  });

  it('leaves out a checkout that changed, moved or is being added', () => {
    expect(showsNoEdits(change('checkedOut', 'changed'))).toBe(false);
    expect(showsNoEdits(change('checkedOut', 'moved'))).toBe(false);
    expect(showsNoEdits(change('checkedOut', 'copied'))).toBe(false);
    expect(showsNoEdits(change('changed'))).toBe(false);
    expect(showsNoEdits(change())).toBe(false);
  });

  it('leaves out a checkout a merge brought: checking it in records the merge', () => {
    expect(showsNoEdits({ ...change('checkedOut'), mergeInfo: 'Merge from 2' })).toBe(false);
  });

  it('leaves out a checked-out folder: what changed under it is its edit', () => {
    expect(showsNoEdits({ ...change('checkedOut'), path: 'Assets', itemType: 'directory' })).toBe(false);
  });
});

describe('isShelvable', () => {
  it('takes what is under version control, links aside: cm would shelve the files they point to', () => {
    expect(isShelvable(change('checkedOut', 'changed'))).toBe(true);
    expect(isShelvable(change('added'))).toBe(true);
    expect(isShelvable(change('private'))).toBe(false);
    expect(isShelvable(change('ignored'))).toBe(false);
    expect(isShelvable({ ...change('added'), itemType: 'symlink' })).toBe(false);
  });
});

describe('hasRevisions', () => {
  it('holds for items already in the repository', () => {
    expect(hasRevisions(change('checkedOut', 'changed'))).toBe(true);
    expect(hasRevisions(change('moved'))).toBe(true);
  });

  it('fails for items not checked in yet', () => {
    expect(hasRevisions(change('added'))).toBe(false);
    expect(hasRevisions(change('copied'))).toBe(false);
    expect(hasRevisions(change('private'))).toBe(false);
  });
});

describe('canBeDeleted', () => {
  it('holds for items whose delete a checkin can take: added, edited, deleted from disk, moved', () => {
    const deletable: ChangeKind[][] = [
      ['added'], ['copied'], ['checkedOut'], ['checkedOut', 'changed'], ['changed'], ['hiddenChanged', 'changed'], ['locallyDeleted'], ['moved'], ['moved', 'changed'],
    ];
    for (const kinds of deletable) expect(canBeDeleted(change(...kinds)), kinds.join()).toBe(true);
    expect(canBeDeleted({ ...change('moved'), itemType: 'directory' })).toBe(true);
  });

  it('holds for a move made on disk, deleted at its old path', () => {
    expect(canBeDeleted({ ...change('locallyMoved'), oldPath: 'b.txt' })).toBe(true);
    expect(canBeDeleted({ ...change('locallyMoved', 'changed'), oldPath: 'b.txt' })).toBe(true);
    expect(canBeDeleted(change('locallyMoved'))).toBe(false);
  });

  it('fails for items already deleted or not under version control', () => {
    const kept: ChangeKind[][] = [['deleted'], ['moved', 'deleted'], ['private'], ['ignored'], ['cloaked'], ['hiddenChanged']];
    for (const kinds of kept) expect(canBeDeleted(change(...kinds)), kinds.join()).toBe(false);
  });

  it('fails for what a pending merge brought, whose delete was never tried', () => {
    expect(canBeDeleted(change('replaced'))).toBe(false);
    expect(canBeDeleted({ ...change('changed'), mergeInfo: 'Merge from 2' })).toBe(false);
  });
});

describe('movedOnDiskFrom', () => {
  it('is the old path of an item moved on disk, and nothing for any other change', () => {
    expect(movedOnDiskFrom({ ...change('locallyMoved'), oldPath: 'old.txt' })).toBe('old.txt');
    expect(movedOnDiskFrom({ ...change('moved'), oldPath: 'old.txt' })).toBeUndefined();
    expect(movedOnDiskFrom(undefined)).toBeUndefined();
  });
});
