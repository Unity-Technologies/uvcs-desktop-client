import { describe, expect, it } from 'vitest';
import type { DiffEntry } from '@shared/domain/diff';
import { diffEntryKey, pathOfDiffEntryKey } from './diffEntryKey';

const entry = (status: DiffEntry['status'], replaced?: true): DiffEntry => ({
  status,
  path: 'src/Boss.cs',
  itemType: 'file',
  baseRevisionId: status === 'added' ? -1 : 5,
  revisionId: status === 'deleted' ? -1 : 6,
  repository: 'game@local',
  replaced,
});

describe('diffEntryKey', () => {
  it('is the path of a file, deleted or not', () => {
    expect(diffEntryKey(entry('changed'))).toBe('src/Boss.cs');
    expect(diffEntryKey(entry('deleted'))).toBe('src/Boss.cs');
  });

  it('tells the deleted item and the added one of a replaced path apart', () => {
    const keys = [entry('deleted', true), entry('added', true)].map(diffEntryKey);

    expect(new Set(keys).size).toBe(2);
    expect(keys[1]).toBe('src/Boss.cs');
  });
});

describe('pathOfDiffEntryKey', () => {
  it('gives the path of every kind of key', () => {
    expect(pathOfDiffEntryKey(diffEntryKey(entry('deleted', true)))).toBe('src/Boss.cs');
    expect(pathOfDiffEntryKey(diffEntryKey(entry('added', true)))).toBe('src/Boss.cs');
    expect(pathOfDiffEntryKey('src/a.ts')).toBe('src/a.ts');
  });
});
