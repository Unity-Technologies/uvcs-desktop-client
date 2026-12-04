import { describe, expect, it } from 'vitest';
import { changesByPath, isUnchangedCheckout, loadedPathOf, type PendingChange } from './pendingChanges';

function change(kinds: PendingChange['kinds']): PendingChange {
  return { path: 'a.txt', kinds, itemType: 'file', size: 1, lastModified: '' };
}

describe('isUnchangedCheckout', () => {
  it('is a checkout and nothing else', () => {
    expect(isUnchangedCheckout(change(['checkedOut']))).toBe(true);
  });

  it('is not a checkout with edits, a moved checkout or a change without checkout', () => {
    expect(isUnchangedCheckout(change(['checkedOut', 'changed']))).toBe(false);
    expect(isUnchangedCheckout(change(['checkedOut', 'moved']))).toBe(false);
    expect(isUnchangedCheckout(change(['changed']))).toBe(false);
    expect(isUnchangedCheckout(change([]))).toBe(false);
  });
});

describe('loadedPathOf', () => {
  const change = (kinds: PendingChange['kinds'], oldPath?: string): PendingChange => ({ path: 'src/new.cs', ...(oldPath && { oldPath }), kinds, itemType: 'file', size: 0, lastModified: '' });

  it("is a file moved on disk's old path, where the workspace's tree still holds it", () => {
    expect(loadedPathOf(change(['locallyMoved'], 'src/old.cs'))).toBe('src/old.cs');
  });

  it("is the change's own path otherwise: a move with cm mv is in the tree at its new path", () => {
    expect(loadedPathOf(change(['moved', 'changed'], 'src/old.cs'))).toBe('src/new.cs');
    expect(loadedPathOf(change(['changed']))).toBe('src/new.cs');
    expect(loadedPathOf(change(['locallyMoved']))).toBe('src/new.cs');
  });
});

describe('changesByPath', () => {
  it('names the item now at a path rather than the deleted item whose path it has, in either order', () => {
    const deleted: PendingChange = { ...change(['deleted']), pathTaken: true };
    const nowPrivate = change(['private']);

    expect(changesByPath([deleted, nowPrivate]).get('a.txt')).toBe(nowPrivate);
    expect(changesByPath([nowPrivate, deleted]).get('a.txt')).toBe(nowPrivate);
  });

  it('names a deleted item whose path nothing shown has', () => {
    const deleted: PendingChange = { ...change(['deleted']), pathTaken: true };

    expect(changesByPath([deleted]).get('a.txt')).toBe(deleted);
  });
});
