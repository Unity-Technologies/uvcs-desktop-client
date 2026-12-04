import { findQueryArgs } from './findQuery';
import { foundObjects } from './foundObjects';
import { integerValue } from './formatRecords';

/** A changeset and its parent, as `[changeset, parent]`. */
export const FOUND_CHANGESET_PARENTS = foundObjects('changeset', ['changesetid', 'parent'], (value): [number, number] => [integerValue(value('changesetid')), integerValue(value('parent'))]);

/** Changesets this close share one read: reading the few between them costs less than another command. */
export const PARENTS_RANGE_GAP = 200;

/**
 * `cm find changeset` reads of the parents of the changesets that deleted items: one range of ids per cluster of
 * them, split where two are more than `PARENTS_RANGE_GAP` apart, so two deletions far apart don't read every
 * changeset between them. `cm` has no `in (…)` and ids are never ORed (`noOredIdLookups.test.ts`). `ignorehidden`
 * keeps a hidden branch's changesets in.
 */
export function deletionParentsReads(deletedIn: readonly number[]): string[][] {
  if (deletedIn.length === 0) throw new Error('No deletion to read the parent of.');
  return rangesOf([...deletedIn].sort((a, b) => a - b)).map(([first, last]) =>
    findQueryArgs(FOUND_CHANGESET_PARENTS, `where ignorehidden = 'true' and changesetid >= ${first} and changesetid <= ${last}`),
  );
}

function rangesOf(sorted: readonly number[]): [number, number][] {
  const ranges: [number, number][] = [];
  for (const id of sorted) {
    const last = ranges.at(-1);
    if (last && id - last[1] <= PARENTS_RANGE_GAP) last[1] = id;
    else ranges.push([id, id]);
  }
  return ranges;
}
