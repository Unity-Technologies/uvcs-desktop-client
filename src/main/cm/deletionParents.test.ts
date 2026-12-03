import { describe, expect, it } from 'vitest';
import { deletionParentsArgs, FOUND_CHANGESET_PARENTS } from './deletionParents';
import { findQueryArgs } from './findQuery';
import { recordsIn, recordsOutput } from './testing/cmOutput';

describe('deletionParentsArgs', () => {
  it('reads every changeset from the first deleting one to the last, hidden branches too, never ids ORed', () => {
    expect(deletionParentsArgs([30, 12, 14])).toEqual(
      findQueryArgs(FOUND_CHANGESET_PARENTS, "where ignorehidden = 'true' and changesetid >= 12 and changesetid <= 30"),
    );
  });

  it('refuses to read nothing', () => {
    expect(() => deletionParentsArgs([])).toThrow('No deletion');
  });

  it('reads each changeset with its parent', () => {
    expect(recordsIn(recordsOutput(FOUND_CHANGESET_PARENTS, { changesetid: 12, parent: 9 }), FOUND_CHANGESET_PARENTS)).toEqual([[12, 9]]);
  });
});
