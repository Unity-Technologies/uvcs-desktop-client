import { ChevronDown, ListFilter } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useListFilter } from '../../lib/listFilter/useListFilter';
import { pluralize } from '../../lib/text';
import { FilterChecklist } from '../FilterChecklist';
import { FilterPopover } from '../FilterPopover';
import { Highlight } from '../Highlight';
import { columnFilterLabel, columnFilterTexts } from './columnFilters';
import styles from './DataTable.module.css';

interface ColumnFilterButtonProps {
  /** The column's title. */
  header: string;
  /** The values offered, worked out only while the list is open. */
  options: () => readonly string[];
  checked: readonly string[];
  onChange: (checked: readonly string[]) => void;
}

/**
 * The arrow at the end of a column's title that filters the rows by the column, as a file manager's does: a list of
 * the values the rows hold, to check those to show. It shows on hover, and stays, as a funnel, while it filters.
 */
export function ColumnFilterButton({ header, options, checked, onChange }: ColumnFilterButtonProps) {
  const filtering = checked.length > 0;
  return (
    <FilterPopover
      width={260}
      trigger={
        <button
          type="button"
          className={styles.filterButton}
          data-filtering={filtering || undefined}
          aria-label={`Filter by ${header}`}
          data-tip={filtering ? `Filtered by ${header}` : `Filter by ${header}`}
          // The table takes the keyboard; the header is for the pointer.
          tabIndex={-1}
        >
          {filtering ? <ListFilter size={12} /> : <ChevronDown size={12} />}
        </button>
      }
    >
      <ColumnFilterList header={header} options={options} checked={checked} onChange={onChange} />
    </FilterPopover>
  );
}

function ColumnFilterList({ header, options, checked, onChange }: ColumnFilterButtonProps) {
  const [search, setSearch] = useState('');
  // As the list opened: checking a value doesn't move the others.
  const offered = useMemo(options, []);
  const { shown: rows, shownQuery } = useListFilter(offered, columnFilterTexts, search);
  const toggle = (value: string): void => onChange(checked.includes(value) ? checked.filter((other) => other !== value) : [...checked, value]);

  return (
    <FilterChecklist
      rows={rows}
      search={search}
      shownQuery={shownQuery}
      onSearchChange={setSearch}
      placeholder="Find"
      label={header}
      isChecked={(value) => checked.includes(value)}
      onToggle={toggle}
      onOnly={(value) => onChange([value])}
      renderRow={(value) => <Highlight text={columnFilterLabel(value)} />}
      labelOf={columnFilterLabel}
      summary={
        checked.length > 0 ? (
          <>
            <span>{pluralize(checked.length, 'value')} checked</span>
            <button type="button" className={styles.clearFilter} onClick={() => onChange([])}>
              Clear
            </button>
          </>
        ) : undefined
      }
      empty={<>Nothing matches “{shownQuery.trim()}”</>}
    />
  );
}
