import { useCallback, useMemo, useState } from 'react';
import { usePlaceUser } from '../../app/account/accounts';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { EVERYONE, peopleRowFilter, type PeoplePick } from '../../lib/peopleFilter';
import { useLabelsByChangeset } from '../labels/useLabelsByChangeset';
import { historyTextsOf } from './historyFilters';
import { ownerOf, type HistoryRow } from './historyRows';

/**
 * The history's filters, which last as long as its page: another file's history starts with everyone's revisions and
 * no search. `otherRepository`: the repository of a file under an xlink, whose changesets carry its own labels.
 */
export function useHistoryFilters(rows: readonly HistoryRow[], otherRepository: string | undefined) {
  const [search, setSearch] = useState('');
  const [people, setPeople] = useState<PeoplePick>(EVERYONE);
  const me = usePlaceUser();
  const labelsByChangeset = useLabelsByChangeset(otherRepository);
  const authors = useMemo(() => rows.map(ownerOf), [rows]);
  const textsOf = useMemo(() => historyTextsOf(labelsByChangeset), [labelsByChangeset]);
  const byPeople = useMemo(() => peopleRowFilter(people, me, ownerOf), [people, me]);
  const { shown: visible, shownQuery } = useListFilter(rows, textsOf, search, byPeople);
  const clear = useCallback(() => {
    setSearch('');
    setPeople(EVERYONE);
  }, []);
  return { search, setSearch, shownQuery, people, setPeople, authors, visible, clear };
}
