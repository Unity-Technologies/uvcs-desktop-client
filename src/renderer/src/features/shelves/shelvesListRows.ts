import type { Shelve } from '@shared/domain/shelve';
import type { SwitchShelveRecord } from '@shared/domain/switchWithChanges';
import { myShelves, withFoundShelves, type MyShelve } from './myShelves';
import { SEARCH_LIMIT, SHOWN_LIMIT, shelvesListNote, type ShelvesScope } from './shelvesScope';

interface ShelvesListInput {
  scope: ShelvesScope;
  /** The scope's recent shelves, newest first. */
  listed: Shelve[];
  /** What the server search for the filter found (`shelvesSearchFilter`), once it answered. */
  found: Shelve[] | undefined;
  /** Whether words are typed in the filter (`isFilteringShelves`): only then do the older shelves found show. */
  filtering: boolean;
  /** This app's records of the shelves it left (`switchShelves`). */
  records: SwitchShelveRecord[];
  /** The user, to tell their shelves from others'. */
  me: string | undefined;
  now?: number;
}

export interface ShelvesListRows {
  /** The newest rows matching the filter, at most `SHOWN_LIMIT`. */
  shown: readonly MyShelve[];
  /** The line under the list (`shelvesListNote`). */
  note: string | null;
}

/**
 * The rows the shelves list in Changes filters (`myShelveFilterTexts`): the scope's shelves and, while filtering, the
 * older ones the search found.
 */
export function shelvesListRows({ scope, listed, found, filtering, records, me, now }: ShelvesListInput): MyShelve[] {
  const shelves = filtering && found ? withFoundShelves(listed, found) : listed;
  return myShelves(shelves, records, { everyone: scope === 'everyone', me }, now);
}

/** What the list shows of the rows the filter kept (`matching`): the newest `SHOWN_LIMIT`, and the note that says what is left out. */
export function shelvesListShown(matching: readonly MyShelve[], found: Shelve[] | undefined, query: string): ShelvesListRows {
  const filtering = isFilteringShelves(query);
  const shown = matching.slice(0, SHOWN_LIMIT);
  const searchFull = filtering && found?.length === SEARCH_LIMIT;
  return { shown, note: shelvesListNote({ shown: shown.length, total: matching.length, searchFull, filtering }) };
}

/** Whether words are typed in the list's filter, which looks for older shelves too. */
export function isFilteringShelves(query: string): boolean {
  return query.trim() !== '';
}
