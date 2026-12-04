import { GitCommitVertical } from 'lucide-react';
import { useMemo } from 'react';
import type { Changeset } from '@shared/domain/changeset';
import { useCommands, type Command } from '../../app/commands/commandStore';
import { usePlace, useWorkspaceInfo } from '../../app/workspace/useWorkspace';
import { useViewSelection } from '../../app/navigation/viewSelectionStore';
import { DetailsToggleButton } from '../../components/DetailsToggleButton';
import { ObjectListView } from '../../components/ObjectListView';
import { ViewRefreshButton } from '../../components/ViewRefreshButton';
import { branchWorkedOn } from '../../components/workingObject';
import { EmptyState } from '../../ui/EmptyState';
import { ViewHeader } from '../../ui/ViewHeader';
import { useLabelsByChangeset } from '../labels/useLabelsByChangeset';
import { changesetColumns } from './changesetColumns';
import { ChangesetDetails } from './ChangesetDetails';
import { usePlaceUser } from '../../app/account/accounts';
import { PeopleFilter } from '../../components/people/PeopleFilter';
import { usePeopleSeen } from '../../components/people/usePeopleSeen';
import { DateRangePicker } from '../../components/dateRange/DateRangePicker';
import { peopleRowFilter, PICKING_PAUSE_MS } from '../../lib/peopleFilter';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { FilterBar } from '../../ui/FilterBar';
import { FilterField } from '../../ui/FilterField';
import { NoMatches } from '../../ui/NoMatches';
import { BranchScopeFilter } from './BranchScopeFilter';
import {
  ALL_BRANCHES,
  branchOf,
  branchScopeIn,
  changesetsCap,
  CURRENT_BRANCH,
  isFilteringChangesets,
  changesetsTextsOf,
  noChangesetsHint,
  pickedBranchFilters,
  shownFilters,
  shownFiltersChange,
  toQueryFilter,
  type ShownFilters,
} from './changesetFilters';
import { useChangesetFilters } from './changesetsViewStore';
import { changesetMenu } from './changesetMenu';
import { changesetDiffPage, openChangesetDiff, openRangeDiff } from './changesetOperations';
import { useChangesets } from './useChangesets';
import { hotkey } from '../../lib/shortcutRegistry';
import { changesetCopyTexts } from './changesetMenu';
import { useCopyCommand } from '../../app/commands/useCopyCommand';
import { useShowInFollowingWindow } from '../../app/pageWindow/useShowInFollowingWindow';
import { useKeymap } from '../../lib/keymapStore';

const changesetKey = (changeset: Changeset): string => String(changeset.id);
const ownerOf = (changeset: Changeset): string => changeset.owner;
const NO_CHANGESETS: Changeset[] = [];

export function ChangesetsView() {
  const place = usePlace();
  const { data: workspace } = useWorkspaceInfo();
  const filters = useChangesetFilters();
  const { text, update } = filters;
  const me = usePlaceUser();
  const [selection, setSelection] = useViewSelection('changesets');

  const currentBranch = branchWorkedOn(workspace?.selector);
  const branchScope = branchScopeIn(filters, place, currentBranch);
  const branch = branchOf(branchScope);
  // A picked branch shows with its own time range and people; the remembered ones stay for when the pick is cleared.
  const { since, people } = shownFilters(filters, place);
  const updateShown = (change: Partial<ShownFilters>) => update(shownFiltersChange(filters.pickedBranch, place, change));
  // The text is matched locally; only the other filters trigger a new `cm find`.
  const queriedPeople = useDebouncedValue(people, PICKING_PAUSE_MS);
  const queryFilter = useMemo(() => toQueryFilter({ since, people: queriedPeople }, branch, new Date()), [since, queriedPeople, branch]);
  const { data: changesets, isPending, isFetching, error } = useChangesets(queryFilter);

  const labelsByChangeset = useLabelsByChangeset();
  const offered = usePeopleSeen('changesets', changesets, ownerOf);
  // The people too, so a new pick narrows the rows shown at once, while their own are read.
  const textsOf = useMemo(() => changesetsTextsOf(labelsByChangeset), [labelsByChangeset]);
  const byPeople = useMemo(() => peopleRowFilter(people, me, ownerOf), [people, me]);
  const { shown: visible, shownQuery } = useListFilter(changesets ?? NO_CHANGESETS, textsOf, text, byPeople);
  const selected = visible.filter((changeset) => selection.selected.has(changesetKey(changeset)));
  const focused = visible.find((changeset) => changesetKey(changeset) === selection.anchor);
  useShowInFollowingWindow(focused ? changesetDiffPage(focused) : null);
  useCopyCommand('Changesets', 'Changeset', selected.length === 1 ? changesetCopyTexts(place, selected[0]!) : undefined);
  const columns = useMemo(() => changesetColumns(workspace?.loadedChangeset, labelsByChangeset), [workspace?.loadedChangeset, labelsByChangeset]);
  const menuContext = { place, workspaceKind: workspace?.kind, loadedChangeset: workspace?.loadedChangeset, loadedBranch: currentBranch };

  const keymap = useKeymap();
  useCommands(
    useMemo<Command[]>(
      () => [
        {
          id: 'changesets.diff',
          group: 'Changesets',
          label: selected.length === 2 ? 'Diff selected changesets' : 'Diff selected changeset',
          shortcut: hotkey('listDiff'),
          disabled: selected.length === 0 || selected.length > 2,
          run: () => (selected.length === 2 ? openRangeDiff(...sortedPair(selected)) : openChangesetDiff(selected[0]!)),
        },
      ],
      [keymap, selected],
    ),
  );

  const cap = changesets && changesetsCap(visible.length, changesets.length, since);
  const filtering = isFilteringChangesets(shownQuery, { since, people }, branchScope);
  const header = (
    <ViewHeader
      title="Changesets"
      count={cap ? undefined : changesets && visible.length}
      total={changesets?.length}
      subtitle={cap}
      detailsToggle={<DetailsToggleButton detailsKey="changesets" />}
      actions={<ViewRefreshButton fetching={isFetching} />}
    >
      <FilterBar
        text={<FilterField value={text} onChange={(value) => update({ text: value })} placeholder="Filter changesets" />}
        people={<PeopleFilter value={people} onChange={(value) => updateShown({ people: value })} people={offered} mineTip="Changesets you checked in" />}
        time={<DateRangePicker value={since} onChange={(value) => updateShown({ since: value })} />}
        kinds={
          <BranchScopeFilter
            place={place}
            scope={branchScope}
            currentBranch={currentBranch}
            onShowAll={() => update(ALL_BRANCHES)}
            onShowCurrent={() => update(CURRENT_BRANCH)}
            onPick={(name) => update(pickedBranchFilters(place, name))}
          />
        }
      />
    </ViewHeader>
  );

  return (
    <>
      {header}
      <ObjectListView
        detailsKey="changesets"
        loading={isPending}
        error={error}
        errorTitle="Couldn't load changesets"
        filtering={filtering}
        noMatches={<NoMatches icon={<GitCommitVertical size={22} />} noun="changesets" hint={noChangesetsHint(since, true)} onClear={filters.clear} />}
        emptyState={<EmptyState icon={<GitCommitVertical size={22} />} title="No changesets" description={noChangesetsHint(since, false)} />}
        query={shownQuery}
        rows={visible}
        columns={columns}
        rowKey={changesetKey}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={openChangesetDiff}
        contextMenu={(rows) => changesetMenu(menuContext, rows)}
        noun="changeset"
        details={focused && <ChangesetDetails key={focused.id} changeset={focused} menu={changesetMenu(menuContext, [focused])} />}
      />
    </>
  );
}

function sortedPair(changesets: Changeset[]): [Changeset, Changeset] {
  return [...changesets].sort((a, b) => a.id - b.id) as [Changeset, Changeset];
}
