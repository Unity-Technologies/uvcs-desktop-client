import { findQueryArgs } from './findQuery';
import { foundObjects } from './foundObjects';
import { integerValue } from './formatRecords';

/** A changeset and its parent, as `[changeset, parent]`. */
export const FOUND_CHANGESET_PARENTS = foundObjects('changeset', ['changesetid', 'parent'], (value): [number, number] => [integerValue(value('changesetid')), integerValue(value('parent'))]);

/**
 * `cm find changeset` of the parents of the changesets that deleted items: every changeset from the first to the last,
 * one bounded range, as `cm` has no `in (…)` and ids are never ORed (`noOredIdLookups.test.ts`). `ignorehidden` keeps
 * a hidden branch's changesets in.
 */
export function deletionParentsArgs(deletedIn: readonly number[]): string[] {
  if (deletedIn.length === 0) throw new Error('No deletion to read the parent of.');
  const first = Math.min(...deletedIn);
  const last = Math.max(...deletedIn);
  return findQueryArgs(FOUND_CHANGESET_PARENTS, `where ignorehidden = 'true' and changesetid >= ${first} and changesetid <= ${last}`);
}
