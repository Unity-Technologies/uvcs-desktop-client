import { describe, expect, it } from 'vitest';
import type { DiffEntry } from '@shared/domain/diff';
import { diffSearchedFiles } from './diffSearchedFiles';

const entry = (path: string, itemType: DiffEntry['itemType'], more: Partial<DiffEntry> = {}): DiffEntry => ({ status: 'changed', path, itemType, baseRevisionId: 1, revisionId: 2, repository: 'game@local', ...more });

describe('diffSearchedFiles', () => {
  it('counts the text files a search reads, never folders, binaries, links or xlinks', () => {
    const entries = (['file', 'file', 'binaryFile', 'directory', 'symlink', 'xlink'] as const).map((itemType, i) => entry(`f${i}`, itemType));
    expect(diffSearchedFiles(entries).fileCount).toBe(2);
  });

  it('searches the entries shown, and heads a file found as the diff list shows it', () => {
    const moved = entry('New.cs', 'file', { status: 'moved', oldPath: 'Old.cs', baseRevisionId: 2 });
    const files = diffSearchedFiles([moved]);

    expect(files.scope).toEqual({ kind: 'diff', entries: [moved] });
    expect(files.byPath.get('New.cs')).toBe(moved);
    expect(files.headerOf(moved)).toEqual({ itemType: 'file', oldPath: 'Old.cs', status: { tone: 'moved', label: 'Moved' } });
  });
});
