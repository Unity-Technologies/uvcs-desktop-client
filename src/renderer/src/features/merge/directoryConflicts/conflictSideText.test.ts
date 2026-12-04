import { describe, expect, it } from 'vitest';
import type { ConflictSide } from '@shared/domain/merge';
import { conflictSideText } from './conflictSideText';

const changedXlink = (xlink: ConflictSide['xlink']): ConflictSide => ({
  operation: 'changed',
  path: '/Packages/Shaders',
  description: 'Changed Xlink to: xlink:Shaders:/@2@shaders@local',
  xlink,
});

describe('conflictSideText', () => {
  it("says where a side points an xlink, in words, never cm's spec", () => {
    expect(conflictSideText(changedXlink({ repository: 'shaders@local', folder: '/', changeset: 2 }))).toEqual({ text: 'Points to changeset 2 of shaders@local', isPath: false });
  });

  it('names the folder a partial xlink shows', () => {
    expect(conflictSideText(changedXlink({ repository: 'shaders@local', folder: '/Water', changeset: 2 })).text).toBe('Points to /Water in changeset 2 of shaders@local');
  });

  it('names no number when cm gave the changeset by its GUID alone', () => {
    expect(conflictSideText(changedXlink({ repository: 'shaders@local', folder: '/' })).text).toBe('Points to a changeset of shaders@local');
  });

  it("keeps cm's description of any other side, which names paths", () => {
    const deleted: ConflictSide = { operation: 'deleted', path: '/Legacy.cs', description: 'Deleted /Legacy.cs' };
    expect(conflictSideText(deleted)).toEqual({ text: 'Deleted /Legacy.cs', isPath: true });
  });
});
