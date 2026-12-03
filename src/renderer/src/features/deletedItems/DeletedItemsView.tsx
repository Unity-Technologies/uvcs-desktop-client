import { ArchiveRestore, Trash2 } from 'lucide-react';
import { useMemo } from 'react';
import type { DeletedItem } from '@shared/domain/deletedItem';
import { workspacePathOf } from '@shared/domain/place';
import { usePlaceUser } from '../../app/account/accounts';
import { useViewSelection } from '../../app/navigation/viewSelectionStore';
import { usePlace } from '../../app/workspace/useWorkspace';
import { DateRangePicker } from '../../components/dateRange/DateRangePicker';
import { DetailsToggleButton } from '../../components/DetailsToggleButton';
import { ItemRow } from '../../components/ItemRow';
import { MetaTag } from '../../components/MetaTag';
import { ObjectListView } from '../../components/ObjectListView';
import { PathLabel } from '../../components/PathLabel';
import { PeopleFilter } from '../../components/people/PeopleFilter';
import { usePeopleSeen } from '../../components/people/usePeopleSeen';
import { ViewRefreshButton } from '../../components/ViewRefreshButton';
import { longerRangeHint } from '../../lib/longerRangeHint';
import { matchesWordFilter } from '../../lib/matchesAllWords';
import { matchesPeople, PICKING_PAUSE_MS } from '../../lib/peopleFilter';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { isFiltering } from '../../lib/viewFilters';
import { UserLabel } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { FilterBar } from '../../ui/FilterBar';
import { FilterField } from '../../ui/FilterField';
import { Highlight } from '../../ui/Highlight';
import { NoMatches } from '../../ui/NoMatches';
import { RelativeTime } from '../../ui/RelativeTime';
import type { Column } from '../../ui/table/column';
import { dateFilter, textFilter, userFilter } from '../../ui/table/columnFilterKinds';
import { ViewHeader } from '../../ui/ViewHeader';
import { openChangesetDiff } from '../changesets/changesetOperations';
import { restoreDeletedItems } from '../diff/restoreDeleted';
import { DeletedItemDetails } from './DeletedItemDetails';
import { deletedItemFilterTexts, deletedItemsQuery, deletionsShown, moreDeletionsNote } from './deletedItemFilters';
import { deletedItemMenu } from './deletedItemMenu';
import { deletedItemPairs, deletedItemRestores } from './deletedItemRestores';
import { useDeletedItemsViewStore } from './deletedItemsViewStore';
import { useDeletedItems } from './useDeletedItems';
import styles from './DeletedItemsView.module.css';

const ABOUT = 'Files and folders deleted in this repository, on any branch, to bring back into your workspace.';

/** The columns, the item's row marking the `.meta` that shares it. */
function columnsOf(metaOf: (item: DeletedItem) => DeletedItem | undefined): Column<DeletedItem>[] {
  return [
    {
      id: 'path',
      header: 'Item',
      grow: 3,
      // `cm find removed` doesn't say whether it was a file or a folder: one icon for both.
      render: (item) => <ItemRow icon={<Trash2 size={14} className={styles.icon} />} label={<PathLabel path={item.path} fitContent />} extras={metaOf(item) && <MetaTag />} />,
      sortValue: (item) => item.path,
      filter: textFilter((item) => item.path),
    },
    {
      id: 'owner',
      header: 'Deleted by',
      grow: 1,
      render: (item) => <UserLabel user={item.owner} />,
      sortValue: (item) => item.owner,
      filter: userFilter((item) => item.owner),
    },
    {
      id: 'date',
      header: 'Deleted',
      width: 120,
      secondary: true,
      render: (item) => <RelativeTime date={item.date} />,
      sortValue: (item) => item.date,
      filter: dateFilter((item) => item.date),
    },
    {
      id: 'changeset',
      header: 'Changeset',
      width: 100,
      secondary: true,
      hideBelow: 760,
      render: (item) => <Highlight text={String(item.changesetId)} />,
      sortValue: (item) => item.changesetId,
      filter: textFilter((item) => String(item.changesetId)),
    },
    {
      id: 'branch',
      header: 'Branch',
      grow: 1,
      secondary: true,
      hideBelow: 900,
      render: (item) => <PathLabel path={item.branch} />,
      sortValue: (item) => item.branch,
      filter: textFilter((item) => item.branch),
    },
  ];
}

const ownerOf = (item: DeletedItem): string => item.owner;
const deletionKey = (item: DeletedItem): string => String(item.id);

/** Files and folders deleted in the repository, and bringing them back into the workspace. */
export function DeletedItemsView() {
  const place = usePlace();
  const workspacePath = workspacePathOf(place);
  const filters = useDeletedItemsViewStore();
  const { text: search, people, since, update } = filters;
  const me = usePlaceUser();
  const queriedPeople = useDebouncedValue(people, PICKING_PAUSE_MS);
  const { data: read, isPending, isFetching, error } = useDeletedItems(deletedItemsQuery({ since, people: queriedPeople }));
  const [selection, setSelection] = useViewSelection('deletedItems');

  const { deletions, more } = useMemo(() => deletionsShown(read ?? []), [read]);
  const offered = usePeopleSeen('deletedItems', read, ownerOf);
  const pairs = useMemo(() => deletedItemPairs(deletions), [deletions]);
  const columns = useMemo(() => columnsOf(pairs.metaOf), [pairs]);
  const visible = useMemo(
    () => pairs.shown.filter((item) => matchesPeople(people, me, item.owner) && matchesWordFilter(deletedItemFilterTexts(item), search)),
    [pairs, people, me, search],
  );
  const selected = visible.filter((item) => selection.selected.has(deletionKey(item)));
  const focused = visible.find((item) => deletionKey(item) === selection.anchor);
  const restores = deletedItemRestores(selected, pairs.metaOf);
  const menuOf = (items: DeletedItem[]) => deletedItemMenu(place, items, pairs.metaOf);

  return (
    <>
      <ViewHeader
        title="Deleted items"
        detailsToggle={<DetailsToggleButton detailsKey="deletedItems" />}
        count={read && visible.length}
        total={read && pairs.shown.length}
        subtitle={more && moreDeletionsNote()}
        actions={
          <>
            <ViewRefreshButton fetching={isFetching} />
            {workspacePath !== null && (
              <Button icon={<ArchiveRestore size={14} />} disabled={restores.length === 0} onClick={() => void restoreDeletedItems(workspacePath, restores)}>
                Restore
              </Button>
            )}
          </>
        }
      >
        <FilterBar
          text={<FilterField value={search} onChange={(text) => update({ text })} placeholder="Filter deleted items" />}
          people={<PeopleFilter value={people} onChange={(value) => update({ people: value })} people={offered} mineTip="Items you deleted" />}
          time={<DateRangePicker value={since} onChange={(value) => update({ since: value })} />}
        />
      </ViewHeader>
      <ObjectListView
        detailsKey="deletedItems"
        loading={isPending}
        error={error}
        errorTitle="Couldn't read the deleted items"
        filtering={isFiltering(filters)}
        noMatches={<NoMatches icon={<Trash2 size={22} />} noun="deleted items" hint={longerRangeHint(since, true)} onClear={filters.clear} />}
        emptyState={<EmptyState icon={<Trash2 size={22} />} title="Nothing was deleted" description={longerRangeHint(since, false) ?? ABOUT} />}
        query={search}
        rows={visible}
        columns={columns}
        rowKey={deletionKey}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={(item) => openChangesetDiff({ id: item.changesetId }, item.path)}
        contextMenu={menuOf}
        initialSort={{ columnId: 'date', descending: true }}
        noun="deleted item"
        details={focused && <DeletedItemDetails key={deletionKey(focused)} place={place} item={focused} meta={pairs.metaOf(focused)} menu={menuOf([focused])} />}
      />
    </>
  );
}
