import type { CSSProperties, ReactNode } from 'react';

/** A column of a table without column titles (`hideHeader`): what its cells show, how wide it is, and what it sorts by. */
export interface HeaderlessColumn<Row> {
  id: string;
  header: string;
  /** Fixed width in pixels; columns without one share the remaining space. */
  width?: number;
  /** Relative share of the remaining space for flexible columns (default 1). */
  grow?: number;
  align?: 'start' | 'end';
  secondary?: boolean;
  /** Hidden while the table is narrower than this, so the flexible columns (a comment, a name) keep room to be read. */
  hideBelow?: number;
  render: (row: Row) => ReactNode;
  sortValue?: (row: Row) => string | number;
  /**
   * Its cells are items (`ItemRow`), which place the selected row's "…" before their tags and status letter (`RowActionsSlot`)
   * while this column shows alone (`rowActionsPlacementOf`). Otherwise the table keeps a column for the "…" at its end.
   */
  holdsRowActions?: boolean;
}

/** A column of a table with column titles: every one can be filtered from its title (`ColumnFilter`). */
export interface Column<Row> extends HeaderlessColumn<Row> {
  filter: ColumnFilter<Row>;
}

/** A column of buttons (a row's Push and Pull): no title, and no value to filter by. */
export interface ActionsColumn<Row> extends HeaderlessColumn<Row> {
  header: '';
  actions: true;
}

/**
 * What a column's title filters its rows by, as a file manager's column does: a list of the values the rows hold, to
 * check those to show. A value may be a bucket that reads better than the exact one (Today, Large, A–H).
 */
export interface ColumnFilter<Row> {
  /**
   * The row's value as the list offers it; null (or no values) when the row has none, offered last as "None". A row
   * holding several (a review's reviewers) shows while any of them is checked. `now` is when the rows are filtered, the
   * same for every row, so dates fall in one calendar (Today, Last week).
   */
  valueOf: (row: Row, now: Date) => string | readonly string[] | null;
  /** The order buckets are offered in (Today before Yesterday); values not in it follow, by name. */
  order?: readonly string[];
  /** What the filter is called in a column without a title (an avatar's: Author). */
  name?: string;
}

/** The narrowest a flexible column gets, so its header and a few characters always show. */
const FLEXIBLE_MIN_WIDTH = 80;

/** A column's box in the header, the rows and the skeleton alike, so they line up. */
export function columnStyle<Row>(column: HeaderlessColumn<Row>): CSSProperties {
  return column.width ? { width: column.width, flex: 'none' } : { flex: column.grow ?? 1, minWidth: FLEXIBLE_MIN_WIDTH };
}
