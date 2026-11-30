import type { HeaderlessColumn } from './column';
import { isColumnFiltered, NO_COLUMN_FILTERS, type ColumnFilters } from './columnFilters';

/**
 * The columns a table this wide shows: those hidden below a width give their room to the flexible ones. A column that
 * filters stays, so what hides rows is always in sight.
 */
export function visibleColumns<Row>(columns: HeaderlessColumn<Row>[], tableWidth: number, filters: ColumnFilters = NO_COLUMN_FILTERS): HeaderlessColumn<Row>[] {
  return columns.filter((column) => !column.hideBelow || tableWidth >= column.hideBelow || isColumnFiltered(filters, column.id));
}
