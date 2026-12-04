import { describe, expect, it } from 'vitest';
import type { DirectoryConflict } from '@shared/domain/merge';
import { mergePlanOf } from '../cm/mergeOutput';
import { withKnownXlinkChangesets } from './knownXlinkChangesets';

// As `cm merge` printed them for scripts/sandboxes/xlink-conflicts.sh: a read-only xlink changed on both sides.
const SHADERS = ['DIR_CONFLICT', 'XLINK', 'Xlink conflict', 'Changed.', 'Changed Xlink to: xlink:Shaders:/@2@shaders@local', 'Changed Xlink to: xlink:Shaders:/@3@shaders@local', '8f51a15c-9207-4d94-aaa1-3d83aa54d7b9', 'True', 'CHG', '/Packages/Shaders', 'CHG', '/Packages/Shaders'];
// The same xlink conflict once a directory decision is applied: `cm` names its changesets by their GUIDs.
const SHADERS_STORED = [
  ...SHADERS.slice(0, 4),
  'Changed Xlink to: xlink:8f51a15c-9207-4d94-aaa1-3d83aa54d7b9:Shaders:/@9d5b9d0d-9315-49e9-9f2c-454b05509a0a@shaders@local',
  'Changed Xlink to: xlink:8f51a15c-9207-4d94-aaa1-3d83aa54d7b9:Shaders:/@ba7cbe9e-0d81-4e07-8621-09187b826de0@shaders@local',
  ...SHADERS.slice(6),
];
const LEGACY = ['DIR_CONFLICT', 'RM_CHG', 'Delete/Change conflict', 'Deleted.', 'Deleted /Runtime/Legacy.cs', 'Modified /Runtime/Legacy.cs', '19', 'False', 'RM', '/Runtime/Legacy.cs', 'CHG', '/Runtime/Legacy.cs'];

const conflictsOf = (...records: string[][]): DirectoryConflict[] => mergePlanOf(records).directoryConflicts;

describe('withKnownXlinkChangesets', () => {
  it('gives an xlink conflict known before a decision the changesets cm now names by their GUIDs', () => {
    const [after] = withKnownXlinkChangesets(conflictsOf(SHADERS_STORED), conflictsOf(SHADERS));
    expect([after!.source.xlink, after!.destination.xlink]).toEqual([
      { repository: 'shaders@local', folder: '/', changeset: 2 },
      { repository: 'shaders@local', folder: '/', changeset: 3 },
    ]);
  });

  it('leaves a conflict it never knew, and any other kind, as cm printed it', () => {
    const stored = conflictsOf(SHADERS_STORED, LEGACY);
    expect(withKnownXlinkChangesets(stored, [])).toEqual(stored);
    expect(withKnownXlinkChangesets(conflictsOf(LEGACY), conflictsOf(LEGACY))).toEqual(conflictsOf(LEGACY));
  });
});
