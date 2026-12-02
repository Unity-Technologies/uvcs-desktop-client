import { describe, expect, it } from 'vitest';
import type { PartialIncomingItem } from '@shared/domain/incoming';
import { partialUpdateConflicts } from './partialUpdateConflicts';

const item = (kind: PartialIncomingItem['kind'], path: string, extra: Partial<PartialIncomingItem> = {}): PartialIncomingItem => ({
  kind,
  path,
  isDirectory: false,
  conflict: true,
  loadedRevisionId: kind === 'added' ? null : 11,
  headRevisionId: kind === 'removed' ? null : 12,
  ...extra,
});

describe('partialUpdateConflicts', () => {
  it('merges a file changed here and on the branch, from the revision the workspace loaded to the head', () => {
    expect(partialUpdateConflicts([item('changed', 'Assets/Scripts/Player.cs')], 'game@local')).toEqual([
      { path: 'Assets/Scripts/Player.cs', isBinary: false, baseRevisionId: 11, incomingRevisionId: 12, repository: 'game@local' },
    ]);
  });

  it('reads an item inside an xlink in the repository its revisions belong to', () => {
    expect(partialUpdateConflicts([item('changed', 'Libs/core/a.cs', { repository: 'core@local' })], 'game@local')[0]?.repository).toBe('core@local');
  });

  it('leaves out what the branch moved or removed, folders and items with no local changes: those keep what they have', () => {
    const items = [
      item('moved', 'Code/New.cs', { oldPath: 'Code/Old.cs' }),
      item('removed', 'Code/Gone.cs'),
      item('changed', 'Code', { isDirectory: true }),
      item('changed', 'Code/Ship.cs', { conflict: false }),
    ];
    expect(partialUpdateConflicts(items, 'game@local')).toEqual([]);
  });

  it('leaves out a file in a folder the branch moved: updating takes it away from where its merge would be written', () => {
    const items = [item('moved', 'Src', { isDirectory: true, oldPath: 'Code' }), item('changed', 'Src/Player.cs')];
    expect(partialUpdateConflicts(items, 'game@local')).toEqual([]);
  });

  it('merges nothing before the workspace repository is known', () => {
    expect(partialUpdateConflicts([item('changed', 'Code/Player.cs')], undefined)).toEqual([]);
  });
});
