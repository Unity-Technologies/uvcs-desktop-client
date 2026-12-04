import { CommentLine } from '../../components/comments/CommentLine';
import { Tag, TagPlus } from 'lucide-react';
import { useMemo } from 'react';
import type { Label } from '@shared/domain/label';
import { useRenameCommand } from '../../app/commands/useRenameCommand';
import { DetailsToggleButton } from '../../components/DetailsToggleButton';
import { ViewRefreshButton } from '../../components/ViewRefreshButton';
import { usePlace, useWorkspaceInfo } from '../../app/workspace/useWorkspace';
import { useViewSelection } from '../../app/navigation/viewSelectionStore';
import { ObjectListView } from '../../components/ObjectListView';
import { ObjectName } from '../../components/ObjectName';
import { PathLabel } from '../../components/PathLabel';
import { usePlaceUser } from '../../app/account/accounts';
import { PeopleFilter } from '../../components/people/PeopleFilter';
import { usePeopleSeen } from '../../components/people/usePeopleSeen';
import { DateRangePicker } from '../../components/dateRange/DateRangePicker';
import { peopleRowFilter, PICKING_PAUSE_MS } from '../../lib/peopleFilter';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { useDebouncedValue } from '../../lib/useDebouncedValue';
import { longerRangeHint } from '../../lib/longerRangeHint';
import { isFiltering } from '../../lib/viewFilters';
import { FilterBar } from '../../ui/FilterBar';
import { FilterField } from '../../ui/FilterField';
import { NoMatches } from '../../ui/NoMatches';
import type { Column } from '../../ui/table/column';
import { commentFilter, dateFilter, textFilter, userFilter } from '../../ui/table/columnFilterKinds';
import { labelFilterTexts, labelsQuery } from './labelFilters';
import { UserLabel } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { RelativeTime } from '../../ui/RelativeTime';
import { ViewHeader } from '../../ui/ViewHeader';
import { LabelDetails } from './LabelDetails';
import { labelMenu } from './labelMenu';
import { labelDiffPage, newLabel, newLabelActionLabel, renameLabel, showLabelChanges } from './labelOperations';
import { useLabelsViewStore } from './labelsViewStore';
import { useLabels } from './useLabels';
import { labelCopyTexts } from './labelMenu';
import { useCopyCommand } from '../../app/commands/useCopyCommand';
import { useShowInFollowingWindow } from '../../app/pageWindow/useShowInFollowingWindow';

const COLUMNS: Column<Label>[] = [
  {
    id: 'name',
    header: 'Name',
    grow: 2,
    sortValue: (label) => label.name,
    filter: textFilter((label) => label.name),
    render: (label) => <ObjectName icon={Tag} name={label.name} />,
  },
  {
    id: 'changeset',
    header: 'Changeset',
    width: 100,
    sortValue: (label) => label.changeset,
    filter: textFilter((label) => label.changeset),
    render: (label) => <span className="mono">{label.changeset}</span>,
  },
  {
    id: 'branch',
    header: 'Branch',
    grow: 1,
    secondary: true,
    sortValue: (label) => label.branch,
    filter: textFilter((label) => label.branch),
    render: (label) => <PathLabel path={label.branch} />,
  },
  {
    id: 'comment',
    header: 'Comment',
    grow: 2,
    secondary: true,
    hideBelow: 640,
    filter: commentFilter((label) => label.comment),
    render: (label) => <CommentLine comment={label.comment} />,
  },
  {
    id: 'owner',
    header: 'Created by',
    width: 180,
    hideBelow: 760,
    sortValue: (label) => label.owner,
    filter: userFilter((label) => label.owner),
    render: (label) => <UserLabel user={label.owner} />,
  },
  {
    id: 'date',
    header: 'Created',
    width: 130,
    secondary: true,
    sortValue: (label) => label.date,
    filter: dateFilter((label) => label.date),
    render: (label) => <RelativeTime date={label.date} />,
  },
];

export function LabelsView() {
  const place = usePlace();
  const menuPlace = { place, workspaceKind: useWorkspaceInfo().data?.kind };
  const filters = useLabelsViewStore();
  const { text: search, people, since, update } = filters;
  const me = usePlaceUser();
  const queriedPeople = useDebouncedValue(people, PICKING_PAUSE_MS);
  const { data: labels, isPending, isFetching, error } = useLabels(labelsQuery({ since, people: queriedPeople }));
  const offered = usePeopleSeen('labels', labels, ownerOf);
  const [selection, setSelection] = useViewSelection('labels');

  const byPeople = useMemo(() => peopleRowFilter(people, me, ownerOf), [people, me]);
  const { shown: visible, shownQuery } = useListFilter(labels ?? NO_LABELS, labelFilterTexts, search, byPeople);
  const selected = visible.find((label) => labelKey(label) === selection.anchor);
  useShowInFollowingWindow(selected ? labelDiffPage(selected) : null);
  useRenameCommand('Labels', 'label', selection.selected.size === 1 ? selected : undefined, (label) => void renameLabel(place, label));
  useCopyCommand('Labels', 'Label', selection.selected.size === 1 && selected ? labelCopyTexts(place, selected) : undefined);
  const filtering = isFiltering({ ...filters, text: shownQuery });

  return (
    <>
      <ViewHeader
        title="Labels"
        detailsToggle={<DetailsToggleButton detailsKey="labels" />}
        count={labels && visible.length}
        total={labels?.length}
        actions={
          <>
            <ViewRefreshButton fetching={isFetching} />
            <Button variant="primary" icon={<TagPlus size={14} />} onClick={() => void newLabel(menuPlace)}>
              New label
            </Button>
          </>
        }
      >
        <FilterBar
          text={<FilterField value={search} onChange={(text) => update({ text })} placeholder="Filter labels" />}
          people={<PeopleFilter value={people} onChange={(value) => update({ people: value })} people={offered} mineTip="Labels you created" />}
          time={<DateRangePicker value={since} onChange={(value) => update({ since: value })} />}
        />
      </ViewHeader>
      <ObjectListView
        detailsKey="labels"
        loading={isPending}
        error={error}
        errorTitle="Couldn't load labels"
        filtering={filtering}
        noMatches={<NoMatches icon={<Tag size={22} />} noun="labels" hint={longerRangeHint(since, true)} onClear={filters.clear} />}
        emptyState={
          since !== 'anyTime' ? (
            <EmptyState icon={<Tag size={22} />} title="No labels" description={longerRangeHint(since, false)} />
          ) : (
            <EmptyState
              icon={<Tag size={22} />}
              title="No labels"
              description="Labels mark important changesets, like releases."
              action={<Button onClick={() => void newLabel(menuPlace)}>{newLabelActionLabel(menuPlace)}</Button>}
            />
          )
        }
        query={shownQuery}
        rows={visible}
        columns={COLUMNS}
        rowKey={labelKey}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={(label) => showLabelChanges(label)}
        contextMenu={(selectedLabels) => labelMenu(menuPlace, selectedLabels)}
        noun="label"
        details={selected && <LabelDetails key={selected.name} place={place} label={selected} menu={labelMenu(menuPlace, [selected])} />}
      />
    </>
  );
}

const ownerOf = (label: Label): string => label.owner;

const NO_LABELS: Label[] = [];

/** By id, so a renamed label stays selected. */
function labelKey(label: Label): string {
  return String(label.id);
}
