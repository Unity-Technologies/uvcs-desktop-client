import { describe, expect, it } from 'vitest';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { changesSearchedFiles } from './changesSearchedFiles';

const change = (path: string, kinds: PendingChange['kinds'], more: Partial<PendingChange> = {}): PendingChange => ({ path, kinds, itemType: 'file', size: 0, lastModified: '', ...more });

describe('changesSearchedFiles', () => {
  it('searches the pending changes shown, and counts the files a search reads, never a folder or a link', () => {
    const changes = [change('a.cs', ['changed']), change('Assets', ['added'], { itemType: 'directory' }), change('link', ['added'], { itemType: 'symlink' })];
    const files = changesSearchedFiles(changes);

    expect(files.scope).toEqual({ kind: 'pendingChanges', changes });
    expect(files.fileCount).toBe(1);
    expect(files.whose).toBe('your changes');
  });

  it('heads a path found as the item now at it, not as the deleted item whose path it has', () => {
    const deleted = change('a.cs', ['deleted'], { pathTaken: true });
    const nowPrivate = change('a.cs', ['private']);

    expect(changesSearchedFiles([deleted, nowPrivate]).byPath.get('a.cs')).toBe(nowPrivate);
    expect(changesSearchedFiles([nowPrivate, deleted]).byPath.get('a.cs')).toBe(nowPrivate);
  });

  it('heads a file found as its row in Changes shows it: a moved and changed file with both its marks', () => {
    const moved = change('New.cs', ['moved', 'changed'], { oldPath: 'Old.cs' });
    const files = changesSearchedFiles([moved]);

    expect(files.byPath.get('New.cs')).toBe(moved);
    expect(files.headerOf(moved)).toEqual({ itemType: 'file', oldPath: 'Old.cs', status: { tone: 'moved', label: 'Moved', changedLabel: 'Changed' } });
  });
});
