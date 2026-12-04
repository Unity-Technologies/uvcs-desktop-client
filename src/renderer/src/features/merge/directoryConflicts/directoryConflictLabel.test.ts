import { describe, expect, it } from 'vitest';
import type { DirectoryConflict } from '@shared/domain/merge';
import { directoryConflictLabel } from './directoryConflictLabel';

const conflict = (source: DirectoryConflict['source']): DirectoryConflict => ({
  type: 'xlink',
  title: 'Xlink changed on both sides',
  explanation: '',
  itemId: Number.NaN,
  isDirectory: true,
  source,
  destination: source,
});

describe('directoryConflictLabel', () => {
  it("says where an xlink's incoming side points it, never cm's spec", () => {
    const side = { operation: 'changed' as const, path: '/Packages/Shaders', description: 'Changed Xlink to: xlink:Shaders:/@2@shaders@local', xlink: { repository: 'shaders@local', folder: '/', changeset: 2 } };
    expect(directoryConflictLabel(conflict(side))).toBe('Xlink changed on both sides: Points to changeset 2 of shaders@local');
  });

  it("names any other item's incoming change as cm describes it", () => {
    const side = { operation: 'added' as const, path: '/twin.txt', description: 'Added /twin.txt' };
    expect(directoryConflictLabel({ ...conflict(side), title: 'Added on both sides with the same name' })).toBe('Added on both sides with the same name: Added /twin.txt');
  });
});
