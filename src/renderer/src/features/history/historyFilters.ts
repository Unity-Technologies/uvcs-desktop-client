import type { Label } from '@shared/domain/label';
import type { TextsOf } from '../../lib/listFilter/filterTexts';
import { isEveryone, matchesPeople, type PeoplePick } from '../../lib/peopleFilter';
import { ownerOf, type HistoryRow } from './historyRows';
import { historyRowTexts } from './historySearch';

/** What the history's search looks through, a revision found by its changeset's labels too (`historyRowTexts`). */
export function historyTextsOf(labelsByChangeset: ReadonlyMap<number, readonly Label[]>): TextsOf<HistoryRow> {
  return (row) => historyRowTexts(row, row.kind === 'revision' ? labelsByChangeset.get(row.revision.changesetId) : undefined);
}

/** The history's people filter, for `useListFilter`: none while it shows everyone's. `me`: whom "Mine" picks. */
export function historyPeopleFilter(people: PeoplePick, me: string | undefined): ((row: HistoryRow) => boolean) | undefined {
  return isEveryone(people) ? undefined : (row) => matchesPeople(people, me, ownerOf(row));
}
