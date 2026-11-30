import { describe, expect, it } from 'vitest';
import type { ChangeKind, PendingChange } from '@shared/domain/pendingChanges';
import { canBeDeleted, categoryOf, hasRevisions, isShelvable, matchesBranch } from './changeCategories';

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

  it('fails for items already deleted, moved where only the disk knows it, or not under version control', () => {
    // `cm remove` refuses a locally moved item's new path, and at its old path leaves the file on disk as private.
    const kept: ChangeKind[][] = [['deleted'], ['moved', 'deleted'], ['locallyMoved'], ['locallyMoved', 'changed'], ['private'], ['ignored'], ['cloaked'], ['hiddenChanged']];
    for (const kinds of kept) expect(canBeDeleted(change(...kinds)), kinds.join()).toBe(false);
  });

  it('fails for what a pending merge brought, whose delete was never tried', () => {
    expect(canBeDeleted(change('replaced'))).toBe(false);
    expect(canBeDeleted({ ...change('changed'), mergeInfo: 'Merge from 2' })).toBe(false);
  });
});
