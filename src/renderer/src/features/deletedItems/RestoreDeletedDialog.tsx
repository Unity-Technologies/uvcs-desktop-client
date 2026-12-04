import { ArchiveRestore, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DeletedItem } from '@shared/domain/deletedItem';
import { workspacePlace } from '@shared/domain/place';
import { usePlaceUser } from '../../app/account/accounts';
import { DateRangePicker } from '../../components/dateRange/DateRangePicker';
import { ItemRow } from '../../components/ItemRow';
import { MetaTag } from '../../components/MetaTag';
import { objectListState } from '../../components/objectListState';
import { PathLabel } from '../../components/PathLabel';
import { PeopleFilter } from '../../components/people/PeopleFilter';
import { usePeopleSeen } from '../../components/people/usePeopleSeen';
import { longerRangeHint } from '../../lib/longerRangeHint';
import { PICKING_PAUSE_MS } from '../../lib/peopleFilter';
import { EMPTY_SELECTION, type SelectionState } from '../../lib/selection';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { isFiltering } from '../../lib/viewFilters';
import { UserLabel } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/dialog/Dialog';
import { openDialog } from '../../ui/dialog/dialogStore';
import { EmptyState } from '../../ui/EmptyState';
import { FilterBar } from '../../ui/FilterBar';
import { FilterField } from '../../ui/FilterField';
import { Highlight, HighlightQuery } from '../../ui/Highlight';
import { NoMatches } from '../../ui/NoMatches';
import { RelativeTime } from '../../ui/RelativeTime';
import type { Column } from '../../ui/table/column';
import { dateFilter, textFilter, userFilter } from '../../ui/table/columnFilterKinds';
import { DataTable } from '../../ui/table/DataTable';
import { TableSkeleton } from '../../ui/table/TableSkeleton';
import { restoreDeletedItems, restoreDeletedItemTo } from '../diff/restoreDeleted';
import { deletedItemFilterTexts, deletedItemsAbout, deletedItemsQuery, deletionsByPeople, deletionsUnder, deletionsShown, deletionsSummary } from './deletedItemFilters';
import { deletedItemMenu } from './deletedItemMenu';
import { activatedRestores, deletedItemPairs, deletedItemRestores, restoreLabel } from './deletedItemRestores';
import { useDeletedItemsFilters } from './deletedItemsFilterStore';
import { useDeletedItems } from './useDeletedItems';
import styles from './RestoreDeletedDialog.module.css';

/** Finds files and folders deleted in the repository and restores them into the workspace; opened on a folder, those deleted under it. */
export function openRestoreDeleted(workspacePath: string, folder = ''): void {
  openDialog((close) => <RestoreDeletedDialog workspacePath={workspacePath} folder={folder} close={close} />);
}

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
      width: 110,
      secondary: true,
      render: (item) => <RelativeTime date={item.date} />,
      sortValue: (item) => item.date,
      filter: dateFilter((item) => item.date),
    },
    {
      id: 'changeset',
      header: 'Changeset',
      width: 90,
      secondary: true,
      render: (item) => <Highlight text={String(item.changesetId)} />,
      sortValue: (item) => item.changesetId,
      filter: textFilter((item) => String(item.changesetId)),
    },
  ];
}

const ownerOf = (item: DeletedItem): string => item.owner;
const deletionKey = (item: DeletedItem): string => String(item.id);

function RestoreDeletedDialog({ workspacePath, folder, close }: { workspacePath: string; folder: string; close: () => void }) {
  const place = useMemo(() => workspacePlace(workspacePath), [workspacePath]);
  const filters = useDeletedItemsFilters();
  const { text, people, since, update } = filters;
  const me = usePlaceUser();
  const queriedPeople = useDebouncedValue(people, PICKING_PAUSE_MS);
  const { data: read, isPending, error } = useDeletedItems(place, deletedItemsQuery({ since, people: queriedPeople }));
  const [selection, setSelection] = useState<SelectionState>(EMPTY_SELECTION);

  const { deletions, more } = useMemo(() => deletionsShown(read ?? []), [read]);
  const offered = usePeopleSeen('deletedItems', read, ownerOf);
  const pairs = useMemo(() => deletedItemPairs(deletions), [deletions]);
  const columns = useMemo(() => columnsOf(pairs.metaOf), [pairs]);
  const inFolder = useMemo(() => deletionsUnder(pairs.shown, folder), [pairs, folder]);
  const byPeople = useMemo(() => deletionsByPeople(people, me), [people, me]);
  const { shown: visible, shownQuery } = useListFilter(inFolder, deletedItemFilterTexts, text, byPeople);
  const selected = visible.filter((item) => selection.selected.has(deletionKey(item)));
  const restores = deletedItemRestores(selected, pairs.metaOf);
  const state = objectListState({ loading: isPending, rowCount: visible.length, filtering: isFiltering(filters) });

  const restore = (chosen = restores): void => {
    close();
    void restoreDeletedItems(workspacePath, chosen);
  };
  const restoreTo = (): void => {
    close();
    void restoreDeletedItemTo(workspacePath, restores[0]!);
  };

  return (
    <Dialog
      title="Restore deleted files"
      description={deletedItemsAbout(folder)}
      width={820}
      onClose={close}
      footer={
        <>
          <span className={styles.summary}>{read && deletionsSummary({ shown: visible.length, total: inFolder.length, more })}</span>
          <Button onClick={close}>Cancel</Button>
          <Button disabled={restores.length !== 1} onClick={restoreTo}>
            Restore to…
          </Button>
          <Button variant="primary" icon={<ArchiveRestore size={14} />} disabled={restores.length === 0} onClick={() => restore()}>
            {restoreLabel(selected, restores)}
          </Button>
        </>
      }
    >
      <div className={styles.filters}>
        <FilterBar
          text={<FilterField value={text} onChange={(value) => update({ text: value })} placeholder="Filter deleted files" />}
          people={<PeopleFilter value={people} onChange={(value) => update({ people: value })} people={offered} mineTip="Items you deleted" />}
          time={<DateRangePicker value={since} onChange={(value) => update({ since: value })} />}
        />
      </div>
      <div className={styles.frame}>
        {error ? (
          <EmptyState title="Couldn't read the deleted files" description={error.message} />
        ) : state === 'loading' ? (
          <TableSkeleton columns={columns} />
        ) : (
          <HighlightQuery query={shownQuery}>
            <DataTable
              label="Deleted files"
              empty={
                state === 'noMatches' ? (
                  <NoMatches icon={<Trash2 size={22} />} noun="deleted files" hint={longerRangeHint(since, true)} onClear={filters.clear} />
                ) : (
                  <EmptyState icon={<Trash2 size={22} />} title="Nothing was deleted" description={longerRangeHint(since, false)} />
                )
              }
              rows={visible}
              columns={columns}
              rowKey={deletionKey}
              selection={selection}
              onSelectionChange={setSelection}
              onActivate={(row) => restore(activatedRestores(row, selected, pairs.metaOf))}
              contextMenu={(items) => deletedItemMenu(workspacePath, items, pairs.metaOf, close)}
              initialSort={{ columnId: 'date', descending: true }}
            />
          </HighlightQuery>
        )}
      </div>
    </Dialog>
  );
}
