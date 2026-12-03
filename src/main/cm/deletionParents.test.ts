import { describe, expect, it } from 'vitest';
import { deletionParentsReads, FOUND_CHANGESET_PARENTS, PARENTS_RANGE_GAP } from './deletionParents';
import { findQueryArgs } from './findQuery';
import { recordsIn, recordsOutput } from './testing/cmOutput';

const rangeRead = (first: number, last: number) =>
  findQueryArgs(FOUND_CHANGESET_PARENTS, `where ignorehidden = 'true' and changesetid >= ${first} and changesetid <= ${last}`);

describe('deletionParentsReads', () => {
  it('reads nearby deleting changesets in one range, hidden branches too, never ids ORed', () => {
    expect(deletionParentsReads([30, 12, 14])).toEqual([rangeRead(12, 30)]);
  });

  it('reads deletions far apart in a range each, never every changeset between them', () => {
    expect(deletionParentsReads([10, 11, 90000])).toEqual([rangeRead(10, 11), rangeRead(90000, 90000)]);
    expect(deletionParentsReads([10, 10 + PARENTS_RANGE_GAP])).toEqual([rangeRead(10, 10 + PARENTS_RANGE_GAP)]);
    expect(deletionParentsReads([10, 11 + PARENTS_RANGE_GAP])).toHaveLength(2);
  });

  it('refuses to read nothing', () => {
    expect(() => deletionParentsReads([])).toThrow('No deletion');
  });

  it('reads each changeset with its parent', () => {
    expect(recordsIn(recordsOutput(FOUND_CHANGESET_PARENTS, { changesetid: 12, parent: 9 }), FOUND_CHANGESET_PARENTS)).toEqual([[12, 9]]);
  });
});
