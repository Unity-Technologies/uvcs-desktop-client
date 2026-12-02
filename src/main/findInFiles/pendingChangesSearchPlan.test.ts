import { describe, expect, it } from 'vitest';
import type { ChangeKind, PendingChange } from '@shared/domain/pendingChanges';
import { pendingChangesSearchPlan } from './pendingChangesSearchPlan';

function change(path: string, kinds: ChangeKind[], more: Partial<PendingChange> = {}): PendingChange {
  return { path, kinds, itemType: 'file', size: 10, lastModified: '', ...more };
}

/** Each version planned as `<side> <path> from <where>`, with how its lines are told. */
function planned(changes: PendingChange[], fileTypes: string[] = []): string[] {
  return pendingChangesSearchPlan(changes, fileTypes).map(({ side, path, read, onlyVersion, bothSides, textUnknown }) => {
    const from = read.kind === 'loaded' ? `loaded at ${read.treePath}` : read.kind;
    const told = [onlyVersion && 'only', bothSides && 'both', !textUnknown && 'known text'].filter(Boolean).join(' ');
    return `${side} ${path} from ${from}${told ? ` (${told})` : ''}`;
  });
}

describe('pendingChangesSearchPlan', () => {
  it('reads a changed file in both versions: the revision loaded before, the file on disk after', () => {
    expect(planned([change('a.cs', ['changed']), change('b.cs', ['checkedOut', 'changed']), change('c.cs', ['replaced']), change('d.cs', ['hiddenChanged'])])).toEqual([
      'before a.cs from loaded at a.cs',
      'after a.cs from disk',
      'before b.cs from loaded at b.cs',
      'after b.cs from disk',
      'before c.cs from loaded at c.cs',
      'after c.cs from disk',
      'before d.cs from loaded at d.cs',
      'after d.cs from disk',
    ]);
  });

  it('reads an added, copied or private file from the disk alone, every line of it added', () => {
    expect(planned([change('a.cs', ['added']), change('b.cs', ['copied']), change('c.cs', ['private']), change('d.cs', ['ignored'])])).toEqual([
      'after a.cs from disk (only)',
      'after b.cs from disk (only)',
      'after c.cs from disk (only)',
      'after d.cs from disk (only)',
    ]);
  });

  it('reads the item now at a path, not the deleted item whose path it has, in either order', () => {
    const deleted = change('a.cs', ['deleted'], { pathTaken: true });
    const nowPrivate = change('a.cs', ['private']);

    expect(planned([deleted, nowPrivate])).toEqual(['after a.cs from disk (only)']);
    expect(planned([nowPrivate, deleted])).toEqual(['after a.cs from disk (only)']);
  });

  it('reads a deleted file whose path nothing shown has', () => {
    expect(planned([change('a.cs', ['deleted'], { pathTaken: true })])).toEqual(['before a.cs from removed (only)']);
  });

  it('reads a deleted file before alone, every line of it removed: removed with cm rm, or from the disk', () => {
    expect(planned([change('a.cs', ['deleted']), change('b.cs', ['locallyDeleted'])])).toEqual(['before a.cs from removed (only)', 'before b.cs from loaded at b.cs (only)']);
  });

  it("reads a moved file's version before where the workspace's tree has it: the new path after cm mv, the old one after a move on disk", () => {
    expect(planned([change('New.cs', ['moved', 'changed'], { oldPath: 'Old.cs' }), change('Here.cs', ['locallyMoved'], { oldPath: 'There.cs' })])).toEqual([
      'before New.cs from loaded at New.cs',
      'after New.cs from disk',
      'before Here.cs from loaded at There.cs',
      'after Here.cs from disk',
    ]);
  });

  it('reads once, from the disk, a file whose two versions are the same: a checkout with no edits, a move alone', () => {
    expect(planned([change('a.cs', ['checkedOut']), change('New.cs', ['moved'], { oldPath: 'Old.cs' }), change('b.cs', ['moved', 'checkedOut'], { oldPath: 'c.cs' })])).toEqual([
      'after a.cs from disk (both)',
      'after New.cs from disk (both)',
      'after b.cs from disk (both)',
    ]);
  });

  it('reads no folder, link or xlink, and only the file types asked', () => {
    const changes = [
      change('Assets', ['added'], { itemType: 'directory' }),
      change('link', ['added'], { itemType: 'symlink' }),
      change('lib', ['changed'], { itemType: 'xlink' }),
      change('Skin.png', ['changed'], { itemType: 'binaryFile' }),
      change('a.cs', ['added']),
      change('b.txt', ['added']),
    ];

    expect(planned(changes, ['.cs'])).toEqual(['after a.cs from disk (only)']);
  });

  it("tells every version's text unknown until read: a binary is told apart only by reading it", () => {
    expect(pendingChangesSearchPlan([change('a.cs', ['changed'])], []).every((version) => version.textUnknown)).toBe(true);
  });
});
