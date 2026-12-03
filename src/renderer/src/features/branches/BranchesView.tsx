import { EyeOff, GitBranch, GitBranchPlus, List, ListTree } from 'lucide-react';
import { useIssueReferences } from '../../components/issues/useIssueTrackers';
import { useMemo } from 'react';
import type { Branch } from '@shared/domain/branch';
import { useRenameCommand } from '../../app/commands/useRenameCommand';
import { DetailsToggleButton } from '../../components/DetailsToggleButton';
import { ViewRefreshButton } from '../../components/ViewRefreshButton';
import { usePlace, useWorkspaceInfo } from '../../app/workspace/useWorkspace';
import { useViewSelection } from '../../app/navigation/viewSelectionStore';
import { ObjectListView } from '../../components/ObjectListView';
import { usePlaceUser } from '../../app/account/accounts';
import { PeopleFilter } from '../../components/people/PeopleFilter';
import { usePeopleSeen } from '../../components/people/usePeopleSeen';
import { DateRangePicker } from '../../components/dateRange/DateRangePicker';
import { branchWorkedOn } from '../../components/workingObject';
import { peopleRowFilter, PICKING_PAUSE_MS } from '../../lib/peopleFilter';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { longerRangeHint } from '../../lib/longerRangeHint';
import { isFiltering } from '../../lib/viewFilters';
import { FilterBar } from '../../ui/FilterBar';
import { FilterField } from '../../ui/FilterField';
import { NoMatches } from '../../ui/NoMatches';
import { branchesQuery, branchFilterTexts } from './branchFilters';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { SegmentedControl } from '../../ui/SegmentedControl';
import { ToggleChip } from '../../ui/ToggleChip';
import { ViewHeader } from '../../ui/ViewHeader';
import { BranchDetails } from './BranchDetails';
import { branchHeadOrigin } from './branchHeadOrigin';
import { branchColumns } from './branchColumns';
import { branchMenu } from './branchMenu';
import { branchDiffPage, diffBranch, renameBranch } from './branchOperations';
import { useBranchesViewStore, type BranchesLayout } from './branchesViewStore';
import { BRANCH_FILTER_TREE, buildBranchTree, sortBranchesByName, type BranchTreeRow } from './branchTree';
import { useCollapsedBranches } from './useCollapsedBranches';
import { openCreateBranchDialog } from './CreateBranchDialog';
import { newBranchFromWorkspace } from './newBranchFromWorkspace';
import { newBranchButton } from './newBranchOrigins';
import { useBranches } from './useBranches';
import { branchCopyTexts } from './branchMenu';
import { useCopyCommand } from '../../app/commands/useCopyCommand';
import { useShowInFollowingWindow } from '../../app/pageWindow/useShowInFollowingWindow';

export function BranchesView() {
  const place = usePlace();
  const { data: workspace } = useWorkspaceInfo();
  const filters = useBranchesViewStore();
  const { text: search, people, layout, since, showHidden, update } = filters;
  const me = usePlaceUser();
  const queriedPeople = useDebouncedValue(people, PICKING_PAUSE_MS);
  const { data: branches, isPending, isFetching, error } = useBranches(branchesQuery({ since, people: queriedPeople, showHidden }));
  const offered = usePeopleSeen('branches', branches, ownerOf);

  const [selection, setSelection] = useViewSelection('branches');

  const currentBranch = branchWorkedOn(workspace?.selector);
  const issues = useIssueReferences();
  const menuPlace = { place, workspaceKind: workspace?.kind, currentBranch, issues };
  // The tree lists siblings by name: sorted once per read, so typing a filter only filters.
  const listed = useMemo(() => (layout === 'tree' ? sortBranchesByName(branches ?? NO_BRANCHES) : (branches ?? NO_BRANCHES)), [layout, branches]);
  // The people too, so a new pick narrows the rows shown at once, while their own are read.
  const byPeople = useMemo(() => peopleRowFilter(people, me, ownerOf), [people, me]);
  const { shown: matching, shownQuery } = useListFilter(listed, branchFilterTexts, search, byPeople);
  const selected = matching.find((branch) => branchKey(branch) === selection.anchor);
  useShowInFollowingWindow(selected ? branchDiffPage(selected) : null);
  const { collapsed, toggle: toggleCollapsed } = useCollapsedBranches(matching, selected, setSelection, branchKey);
  const rows = useMemo(
    () => (layout === 'tree' ? buildBranchTree(matching, collapsed) : matching.map((branch) => ({ branch, depth: 0, hasChildren: false, collapsed: false }))),
    [layout, matching, collapsed],
  );
  useRenameCommand('Branches', 'branch', selection.selected.size === 1 ? selected : undefined, (branch) => void renameBranch(place, branch));
  useCopyCommand('Branches', 'Branch', selection.selected.size === 1 && selected ? branchCopyTexts(place, selected) : undefined);

  // From the selected branch's head, or else from what the workspace has loaded (nothing listed, a label loaded).
  const button = newBranchButton(selected !== undefined, place.kind === 'workspace' ? { read: workspace !== undefined } : null);
  const newBranch = (): void => {
    if (selected) void openCreateBranchDialog(place, branchHeadOrigin(selected));
    else if (workspace) void newBranchFromWorkspace(workspace);
  };

  const columns = useMemo(() => branchColumns(layout, currentBranch, toggleCollapsed), [layout, currentBranch, toggleCollapsed]);

  return (
    <>
      <ViewHeader
        title="Branches"
        detailsToggle={<DetailsToggleButton detailsKey="branches" />}
        count={branches && matching.length}
        total={branches?.length}
        actions={
          <>
            <ViewRefreshButton fetching={isFetching} />
            <Button
              variant="primary"
              icon={<GitBranchPlus size={14} />}
              onClick={newBranch}
              disabled={!button.enabled}
              data-tip={button.tip}
            >
              New branch
            </Button>
          </>
        }
      >
        <FilterBar
          text={<FilterField value={search} onChange={(text) => update({ text })} placeholder="Filter branches" />}
          people={<PeopleFilter value={people} onChange={(value) => update({ people: value })} people={offered} mineTip="Branches you created" />}
          time={<DateRangePicker value={since} onChange={(value) => update({ since: value })} />}
          kinds={
            <ToggleChip pressed={showHidden} onChange={(value) => update({ showHidden: value })} icon={<EyeOff size={13} />}>
              Hidden
            </ToggleChip>
          }
          view={
            <SegmentedControl<BranchesLayout>
              value={layout}
              onChange={(value) => update({ layout: value })}
              segments={[
                { value: 'list', label: <List size={13} />, title: 'List' },
                { value: 'tree', label: <ListTree size={13} />, title: 'Tree' },
              ]}
            />
          }
        />
      </ViewHeader>
      <ObjectListView
        detailsKey="branches"
        loading={isPending}
        error={error}
        errorTitle="Couldn't load branches"
        filtering={isFiltering({ ...filters, text: shownQuery })}
        noMatches={<NoMatches icon={<GitBranch size={22} />} noun="branches" hint={longerRangeHint(since, true)} onClear={filters.clear} />}
        emptyState={<EmptyState icon={<GitBranch size={22} />} title="No branches" description={longerRangeHint(since, false)} />}
        query={shownQuery}
        rows={rows}
        columns={columns}
        filterTree={layout === 'tree' ? BRANCH_FILTER_TREE : undefined}
        rowKey={rowKey}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={(row) => diffBranch(row.branch)}
        contextMenu={(selectedRows) => branchMenu(menuPlace, selectedRows.map((row) => row.branch))}
        noun="branch"
        details={selected && <BranchDetails key={selected.name} branch={selected} menu={branchMenu(menuPlace, [selected])} />}
      />
    </>
  );
}

/** By id, so a renamed branch stays selected. */
function branchKey(branch: Branch): string {
  return String(branch.id);
}

const rowKey = (row: BranchTreeRow): string => branchKey(row.branch);

const ownerOf = (branch: Branch): string => branch.owner;

const NO_BRANCHES: Branch[] = [];

