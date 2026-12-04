import { Archive } from 'lucide-react';
import { useMemo } from 'react';
import type { Shelve } from '@shared/domain/shelve';
import { spec } from '@shared/domain/specs';
import { usePlaceUser } from '../../app/account/accounts';
import { useCopyCommand } from '../../app/commands/useCopyCommand';
import { useViewSelection } from '../../app/navigation/viewSelectionStore';
import { usePlace } from '../../app/workspace/useWorkspace';
import { useShowInFollowingWindow } from '../../app/pageWindow/useShowInFollowingWindow';
import { DetailsToggleButton } from '../../components/DetailsToggleButton';
import { authorColumn, avatarColumn, commentColumn, dateColumn, numberColumn, secondaryColumn } from '../../components/historyColumns';
import { ObjectListView } from '../../components/ObjectListView';
import { PeopleFilter } from '../../components/people/PeopleFilter';
import { usePeopleSeen } from '../../components/people/usePeopleSeen';
import { ViewRefreshButton } from '../../components/ViewRefreshButton';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { isOnlyMine, peopleRowFilter, pickedOwners, PICKING_PAUSE_MS } from '../../lib/peopleFilter';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { isFiltering } from '../../lib/viewFilters';
import { EmptyState } from '../../ui/EmptyState';
import { FilterBar } from '../../ui/FilterBar';
import { FilterField } from '../../ui/FilterField';
import { NoMatches } from '../../ui/NoMatches';
import type { Column } from '../../ui/table/column';
import { ViewHeader } from '../../ui/ViewHeader';
import { ShelveDetails } from './ShelveDetails';
import { shelveCopyTexts, shelveMenu } from './shelveMenu';
import { shelveDiffPage, showShelveChanges } from './shelveOperations';
import { useShelvesViewStore } from './shelvesViewStore';
import { useShelves } from './useShelves';
import { shelveFilterTexts } from './shelveFilterTexts';

/** Read like the changesets list; where a changeset shows its branch, a shelve shows the changeset it was made on. */
const COLUMNS: Column<Shelve>[] = [
  avatarColumn(),
  numberColumn('Shelve'),
  commentColumn(),
  secondaryColumn('parent', 'Based on', {
    text: (shelve) => spec.changeset(shelve.parentChangeset),
    tip: (shelve) => `Changeset ${shelve.parentChangeset}`,
    sortValue: (shelve) => shelve.parentChangeset,
  }),
  authorColumn(),
  dateColumn(),
];

export function ShelvesView() {
  const place = usePlace();
  const filters = useShelvesViewStore();
  const { text: search, people, update } = filters;
  const me = usePlaceUser();
  const queriedPeople = useDebouncedValue(people, PICKING_PAUSE_MS);
  const { data: shelves, isPending, isFetching, error } = useShelves({ owners: pickedOwners(queriedPeople) });
  const offered = usePeopleSeen('shelves', shelves, ownerOf);
  const [selection, setSelection] = useViewSelection('shelves');

  const byPeople = useMemo(() => peopleRowFilter(people, me, ownerOf), [people, me]);
  const { shown: visible, shownQuery } = useListFilter(shelves ?? NO_SHELVES, shelveFilterTexts, search, byPeople);
  const selected = visible.find((shelve) => shelveKey(shelve) === selection.anchor);
  useShowInFollowingWindow(selected ? shelveDiffPage(selected) : null);
  useCopyCommand('Shelves', 'Shelve', selection.selected.size === 1 && selected ? shelveCopyTexts(place, selected) : undefined);

  return (
    <>
      <ViewHeader
        title="Shelves"
        detailsToggle={<DetailsToggleButton detailsKey="shelves" />}
        count={shelves && visible.length}
        total={shelves?.length}
        actions={<ViewRefreshButton fetching={isFetching} />}
      >
        <FilterBar
          text={<FilterField value={search} onChange={(text) => update({ text })} placeholder="Filter shelves" />}
          people={<PeopleFilter value={people} onChange={(value) => update({ people: value })} people={offered} mineTip="Shelves you created" />}
        />
      </ViewHeader>
      <ObjectListView
        detailsKey="shelves"
        loading={isPending}
        error={error}
        errorTitle="Couldn't load shelves"
        filtering={isFiltering({ ...filters, text: shownQuery })}
        noMatches={<NoMatches icon={<Archive size={22} />} noun="shelves" hint={isOnlyMine(people) && !shownQuery.trim() ? 'You have no shelves.' : undefined} onClear={filters.clear} />}
        emptyState={<EmptyState icon={<Archive size={22} />} title="No shelves" description="Shelve pending changes from the Changes view to save them without checking in." />}
        query={shownQuery}
        rows={visible}
        columns={COLUMNS}
        rowKey={shelveKey}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={showShelveChanges}
        contextMenu={(selectedShelves) => shelveMenu(place, selectedShelves)}
        initialSort={{ columnId: 'id', descending: true }}
        noun="shelve"
        details={selected && <ShelveDetails key={selected.id} place={place} shelve={selected} menu={shelveMenu(place, [selected])} />}
      />
    </>
  );
}

const ownerOf = (shelve: Shelve): string => shelve.owner;

const NO_SHELVES: Shelve[] = [];

/** What the row shows: its number, comment, the changeset it's based on and its author. */
function shelveKey(shelve: Shelve): string {
  return String(shelve.id);
}
