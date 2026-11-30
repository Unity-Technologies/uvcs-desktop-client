import { ArrowDown, ArrowUp } from 'lucide-react';
import { classNames } from '../../lib/classNames';
import { columnStyle, type ColumnFilter, type HeaderlessColumn } from './column';
import { ColumnFilterButton } from './ColumnFilterButton';
import type { ColumnFilters } from './columnFilters';
import type { TableSort } from './useSortedRows';
import styles from './DataTable.module.css';

interface DataTableHeaderProps<Row> {
  columns: HeaderlessColumn<Row>[];
  sort: TableSort | undefined;
  onSort: (column: HeaderlessColumn<Row>) => void;
  filters: ColumnFilters;
  onFilterChange: (columnId: string, checked: readonly string[]) => void;
  /** The values a column's filter offers. */
  filterOptions: (columnId: string, filter: ColumnFilter<Row>) => readonly string[];
  /** Hidden from sight; screen readers still get the column titles. */
  hidden: boolean;
}

/**
 * The column titles of a `DataTable`: clicking a sortable one sorts by it, its arrow telling the order; the arrow at
 * its end filters by it (`ColumnFilterButton`).
 */
export function DataTableHeader<Row>({ columns, sort, onSort, filters, onFilterChange, filterOptions, hidden }: DataTableHeaderProps<Row>) {
  return (
    <div className={hidden ? 'visually-hidden' : styles.header} role="row" aria-rowindex={1}>
      {columns.map((column) => {
        const sorted = sort?.columnId === column.id ? sort : undefined;
        const filter = (column as { filter?: ColumnFilter<Row> }).filter;
        return (
          <div
            key={column.id}
            role="columnheader"
            aria-sort={sorted ? (sorted.descending ? 'descending' : 'ascending') : undefined}
            className={classNames(styles.headerCell, column.align === 'end' && styles.end)}
            data-untitled={!column.header || undefined}
            style={columnStyle(column)}
          >
            <button
              type="button"
              className={classNames(styles.headerTitle, column.sortValue && styles.sortable)}
              onClick={() => onSort(column)}
              // The table takes the keyboard; the header is for the pointer.
              tabIndex={-1}
            >
              <span className={styles.text}>{column.header}</span>
              {sorted && (sorted.descending ? <ArrowDown size={11} /> : <ArrowUp size={11} />)}
            </button>
            {filter && !hidden && (
              <ColumnFilterButton
                header={filter.name ?? column.header}
                options={() => filterOptions(column.id, filter)}
                checked={filters[column.id] ?? []}
                onChange={(checked) => onFilterChange(column.id, checked)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
