import { CommentLine } from '../../components/comments/CommentLine';
import { Tags } from 'lucide-react';
import { TagsPlus } from './TagsPlus';
import { useMemo } from 'react';
import type { AttributeType } from '@shared/domain/attribute';
import { useRenameCommand } from '../../app/commands/useRenameCommand';
import { DetailsToggleButton } from '../../components/DetailsToggleButton';
import { ViewRefreshButton } from '../../components/ViewRefreshButton';
import { usePlace } from '../../app/workspace/useWorkspace';
import { useViewSelection } from '../../app/navigation/viewSelectionStore';
import { ObjectListView } from '../../components/ObjectListView';
import { ObjectName } from '../../components/ObjectName';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { UserLabel } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { RelativeTime } from '../../ui/RelativeTime';
import { usePlaceUser } from '../../app/account/accounts';
import { PeopleFilter } from '../../components/people/PeopleFilter';
import { peopleRowFilter } from '../../lib/peopleFilter';
import { isFiltering } from '../../lib/viewFilters';
import { FilterBar } from '../../ui/FilterBar';
import { FilterField } from '../../ui/FilterField';
import { NoMatches } from '../../ui/NoMatches';
import type { Column } from '../../ui/table/column';
import { commentFilter, dateFilter, textFilter, userFilter } from '../../ui/table/columnFilterKinds';
import { useAttributesViewStore } from './attributesViewStore';
import { ViewHeader } from '../../ui/ViewHeader';
import { editAttributeComment, renameAttributeType } from './attributeOperations';
import { AttributeTypeDetails } from './AttributeTypeDetails';
import { attributeTypeMenu } from './attributeTypeMenu';
import { openCreateAttributeDialog } from './CreateAttributeDialog';
import { useAttributeTypes } from './useAttributes';
import { attributeTypeFilterTexts } from './attributeTypeFilterTexts';

const COLUMNS: Column<AttributeType>[] = [
  {
    id: 'name',
    header: 'Name',
    grow: 2,
    sortValue: (type) => type.name,
    filter: textFilter((type) => type.name),
    render: (type) => <ObjectName icon={Tags} name={type.name} />,
  },
  { id: 'comment', header: 'Comment', grow: 3, secondary: true, filter: commentFilter((type) => type.comment), render: (type) => <CommentLine comment={type.comment} /> },
  {
    id: 'owner',
    header: 'Created by',
    width: 180,
    hideBelow: 700,
    sortValue: (type) => type.owner,
    filter: userFilter((type) => type.owner),
    render: (type) => <UserLabel user={type.owner} />,
  },
  {
    id: 'date',
    header: 'Created',
    width: 130,
    secondary: true,
    sortValue: (type) => type.date,
    filter: dateFilter((type) => type.date),
    render: (type) => <RelativeTime date={type.date} />,
  },
];

export function AttributesView() {
  const place = usePlace();
  const { data: types, isPending, isFetching, error } = useAttributeTypes();
  const filters = useAttributesViewStore();
  const { text: search, people, update } = filters;
  const me = usePlaceUser();
  const [selection, setSelection] = useViewSelection('attributes');

  // Every attribute type is read: people are matched among them.
  const authors = useMemo(() => (types ?? []).map((type) => type.owner), [types]);
  const byPeople = useMemo(() => peopleRowFilter(people, me, ownerOf), [people, me]);
  const { shown: visible, shownQuery } = useListFilter(types ?? NO_TYPES, attributeTypeFilterTexts, search, byPeople);
  const selected = visible.find((type) => typeKey(type) === selection.anchor);
  useRenameCommand('Attributes', 'attribute', selection.selected.size === 1 ? selected : undefined, (type) => void renameAttributeType(place, type));

  return (
    <>
      <ViewHeader
        title="Attributes"
        detailsToggle={<DetailsToggleButton detailsKey="attributes" />}
        count={types && visible.length}
        total={types?.length}
        actions={
          <>
            <ViewRefreshButton fetching={isFetching} />
            <Button variant="primary" icon={<TagsPlus size={14} />} onClick={() => openCreateAttributeDialog(place)}>
              New attribute
            </Button>
          </>
        }
      >
        <FilterBar
          text={<FilterField value={search} onChange={(text) => update({ text })} placeholder="Filter attributes" />}
          people={<PeopleFilter value={people} onChange={(value) => update({ people: value })} people={authors} mineTip="Attributes you created" />}
        />
      </ViewHeader>
      <ObjectListView
        detailsKey="attributes"
        loading={isPending}
        error={error}
        errorTitle="Couldn't load attributes"
        filtering={isFiltering({ ...filters, text: shownQuery })}
        noMatches={<NoMatches icon={<Tags size={22} />} noun="attributes" onClear={filters.clear} />}
        emptyState={
          <EmptyState
            icon={<Tags size={22} />}
            title="No attributes"
            description="Create an attribute, then set its value from the details of any branch, changeset or label."
            action={
              <Button icon={<TagsPlus size={14} />} onClick={() => openCreateAttributeDialog(place)}>
                New attribute
              </Button>
            }
          />
        }
        query={shownQuery}
        rows={visible}
        columns={COLUMNS}
        rowKey={typeKey}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={(type) => void editAttributeComment(place, type)}
        contextMenu={(selectedTypes) => attributeTypeMenu(place, selectedTypes)}
        noun="attribute"
        details={selected && <AttributeTypeDetails key={selected.name} place={place} type={selected} menu={attributeTypeMenu(place, [selected])} />}
      />
    </>
  );
}

const ownerOf = (type: AttributeType): string => type.owner;

const NO_TYPES: AttributeType[] = [];

/** By id, so a renamed attribute stays selected. */
function typeKey(type: AttributeType): string {
  return String(type.id);
}
