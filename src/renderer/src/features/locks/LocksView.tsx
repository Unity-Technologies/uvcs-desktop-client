import { ExternalLink, Lock as LockIcon, LockOpen } from 'lucide-react';
import { useMemo } from 'react';
import type { Lock } from '@shared/domain/lock';
import { DetailsToggleButton } from '../../components/DetailsToggleButton';
import { ItemPathRow } from '../../components/ItemPathRow';
import { ObjectListView } from '../../components/ObjectListView';
import { PathLabel } from '../../components/PathLabel';
import { ViewRefreshButton } from '../../components/ViewRefreshButton';
import { usePlace } from '../../app/workspace/useWorkspace';
import { useViewSelection } from '../../app/navigation/viewSelectionStore';
import { UserLabel } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Highlight } from '../../ui/Highlight';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import type { Column } from '../../ui/table/column';
import { dateFilter, textFilter, userFilter } from '../../ui/table/columnFilterKinds';
import { lockFilterTexts, readsOnlyMyLocks } from './lockFilters';
import { usePlaceUser } from '../../app/account/accounts';
import { PeopleFilter } from '../../components/people/PeopleFilter';
import { usePeopleSeen } from '../../components/people/usePeopleSeen';
import { isOnlyMine, peopleRowFilter } from '../../lib/peopleFilter';
import { isFiltering } from '../../lib/viewFilters';
import { FilterBar } from '../../ui/FilterBar';
import { FilterField } from '../../ui/FilterField';
import { NoMatches } from '../../ui/NoMatches';
import { useLocksViewStore } from './locksViewStore';
import { RelativeTime } from '../../ui/RelativeTime';
import { ViewHeader } from '../../ui/ViewHeader';
import { LockDetails } from './LockDetails';
import { lockKey } from './lockKey';
import { lockMenu } from './lockMenu';
import { isReleasable, releaseLocks, unlocksIn } from './lockOperations';
import { useLocks } from './useLocks';
import { useLockRulesPage } from './useLockRulesPage';
import { openLockRules, useLockRulesCommand } from './useLockRulesCommand';
import styles from './LocksView.module.css';

const RULES = "Files matching the server's lock rules are locked when someone checks them out, so nobody else edits them at the same time.";

const COLUMNS: Column<Lock>[] = [
  // Only files are locked, and a lock names no item type: the icon goes by the name.
  {
    id: 'path',
    header: 'Item',
    grow: 3,
    render: (lock) => <ItemPathRow path={lock.path.replace(/^\//, '')} itemType="file" />,
    sortValue: (lock) => lock.path,
    filter: textFilter((lock) => lock.path),
  },
  {
    id: 'status',
    header: 'Status',
    width: 110,
    render: (lock) => (
      <span className={styles.status} data-status={lock.status}>
        {lock.status === 'Locked' ? <LockIcon size={12} /> : <LockOpen size={12} />}
        {lock.status}
      </span>
    ),
    sortValue: (lock) => lock.status,
    filter: textFilter((lock) => lock.status),
  },
  {
    id: 'owner',
    header: 'Owner',
    grow: 1,
    render: (lock) => <UserLabel user={lock.owner} />,
    sortValue: (lock) => lock.owner,
    filter: userFilter((lock) => lock.owner),
  },
  {
    id: 'holder',
    header: 'Held on',
    grow: 1,
    secondary: true,
    render: (lock) => <PathLabel path={lock.holderBranch} />,
    sortValue: (lock) => lock.holderBranch,
    filter: textFilter((lock) => lock.holderBranch),
  },
  {
    id: 'destination',
    header: 'Released on',
    width: 120,
    secondary: true,
    hideBelow: 900,
    render: (lock) => <Highlight text={lock.destinationBranch} />,
    filter: textFilter((lock) => lock.destinationBranch),
  },
  {
    id: 'workspace',
    header: 'Workspace',
    grow: 1,
    secondary: true,
    hideBelow: 1000,
    render: (lock) => <Highlight text={lock.workspace} />,
    filter: textFilter((lock) => lock.workspace),
  },
  {
    id: 'date',
    header: 'Locked',
    width: 120,
    secondary: true,
    render: (lock) => <RelativeTime date={lock.date} />,
    sortValue: (lock) => lock.date,
    filter: dateFilter((lock) => lock.date),
  },
];

const ownerOf = (lock: Lock): string => lock.owner;

const NO_LOCKS: Lock[] = [];

/** Exclusive checkouts on the repository: who holds what, and releasing them. */
export function LocksView() {
  const place = usePlace();
  const filters = useLocksViewStore();
  const { text: filter, people, update } = filters;
  const me = usePlaceUser();
  const [selection, setSelection] = useViewSelection('locks');
  const { data: locks, isPending, error, isFetching } = useLocks(readsOnlyMyLocks(people));
  const offered = usePeopleSeen('locks', locks, ownerOf);
  const lockRules = useLockRulesPage();
  useLockRulesCommand(lockRules);

  // The same rows while only the selection changes: the table sorts them again only when they change.
  const byPeople = useMemo(() => peopleRowFilter(people, me, ownerOf), [people, me]);
  const { shown: visible, shownQuery } = useListFilter(locks ?? NO_LOCKS, lockFilterTexts, filter, byPeople);
  const selected = visible.filter((lock) => selection.selected.has(lockKey(lock)));
  const releasable = selected.filter(isReleasable);
  const focused = visible.find((lock) => lockKey(lock) === selection.anchor);

  const header = (
    <ViewHeader
      title="Locks"
      detailsToggle={<DetailsToggleButton detailsKey="locks" />}
      count={locks && visible.length}
      total={locks?.length}
      actions={
        <>
          <ViewRefreshButton fetching={isFetching} />
          {lockRules && (
            <Button icon={<ExternalLink size={14} />} data-tip={lockRules.tip} onClick={() => openLockRules(lockRules)}>
              Lock rules
            </Button>
          )}
          {unlocksIn(place) && (
            <Button icon={<LockOpen size={14} />} disabled={releasable.length === 0} onClick={() => void releaseLocks(place, releasable)}>
              Release
            </Button>
          )}
        </>
      }
    >
      <FilterBar
        text={<FilterField value={filter} onChange={(text) => update({ text })} placeholder="Filter locks" />}
        people={<PeopleFilter value={people} onChange={(value) => update({ people: value })} people={offered} mineTip="Locks you hold" />}
      />
    </ViewHeader>
  );

  return (
    <>
      {header}
      <ObjectListView
        detailsKey="locks"
        loading={isPending}
        error={error}
        errorTitle="Couldn't read the locks"
        filtering={isFiltering({ ...filters, text: shownQuery })}
        noMatches={<NoMatches icon={<LockIcon size={22} />} noun="locks" hint={isOnlyMine(people) && !shownQuery.trim() ? 'You hold no locks.' : undefined} onClear={filters.clear} />}
        emptyState={<EmptyState icon={<LockIcon size={22} />} title="Nothing is locked" description={RULES} />}
        query={shownQuery}
        rows={visible}
        columns={COLUMNS}
        rowKey={lockKey}
        selection={selection}
        onSelectionChange={setSelection}
        contextMenu={(rows) => lockMenu(place, rows)}
        initialSort={{ columnId: 'date', descending: true }}
        noun="lock"
        details={focused && <LockDetails key={lockKey(focused)} place={place} lock={focused} menu={lockMenu(place, [focused])} />}
      />
    </>
  );
}
