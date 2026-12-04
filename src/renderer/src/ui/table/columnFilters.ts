import { naturalCompare } from '../../lib/naturalCompare';
import type { ColumnFilter, HeaderlessColumn } from './column';

/** The values checked in each filtered column's list, by column id; a column with none checked shows every row. */
export type ColumnFilters = Readonly<Record<string, readonly string[]>>;

export const NO_COLUMN_FILTERS: ColumnFilters = {};

/** How a row with no value (`valueOf` gave null) is kept in `ColumnFilters`: no value a row holds has a control character. */
export const NO_VALUE = '\u0000none';

/** What the list calls a value. */
export function columnFilterLabel(value: string): string {
  return value === NO_VALUE ? 'None' : value;
}

/** What a column's list's search looks through in a value: what the list calls it (`columnFilterLabel`). */
export function columnFilterTexts(value: string): readonly string[] {
  return [columnFilterLabel(value)];
}

/** A column's filter: a column with a title has one, a headerless or actions column none. */
export function filterOf<Row>(column: HeaderlessColumn<Row>): ColumnFilter<Row> | undefined {
  return (column as { filter?: ColumnFilter<Row> }).filter;
}

/** The filter a column's title offers and what its arrow is called (an avatar's: Author); none while the titles are hidden. */
export function headerFilterOf<Row>(column: HeaderlessColumn<Row>, titlesHidden: boolean): { filter: ColumnFilter<Row>; name: string } | null {
  const filter = filterOf(column);
  return filter && !titlesHidden ? { filter, name: filter.name ?? column.header } : null;
}

/** The row's values in a column's filter list: `NO_VALUE` alone for a row without any. */
export function columnFilterValues<Row>(filter: ColumnFilter<Row>, row: Row, now: Date): readonly string[] {
  const value = filter.valueOf(row, now);
  if (value === null || value.length === 0) return [NO_VALUE];
  return typeof value === 'string' ? [value] : value;
}

/**
 * What a column's list offers: each value the rows hold once, and those checked even when no row holds them any more,
 * so they can be unchecked. Buckets come in their `order`, then the rest by name, and "None" last.
 */
export function columnFilterOptions<Row>(rows: readonly Row[], filter: ColumnFilter<Row>, now: Date, checked: readonly string[] = []): string[] {
  const values = new Set(checked);
  for (const row of rows) for (const value of columnFilterValues(filter, row, now)) values.add(value);
  const order = filter.order ?? [];
  const rank = (value: string): number => (value === NO_VALUE ? Number.MAX_SAFE_INTEGER : order.includes(value) ? order.indexOf(value) : order.length);
  return [...values].sort((a, b) => rank(a) - rank(b) || naturalCompare(a, b));
}

/** Whether a filter is on for a column. */
export function isColumnFiltered(filters: ColumnFilters, columnId: string): boolean {
  return (filters[columnId]?.length ?? 0) > 0;
}

export function isFilteringColumns(filters: ColumnFilters): boolean {
  return Object.values(filters).some((values) => values.length > 0);
}

/** Checks or unchecks one value of a column's list. */
export function withColumnValue(filters: ColumnFilters, columnId: string, value: string, checked: boolean): ColumnFilters {
  const others = (filters[columnId] ?? []).filter((candidate) => candidate !== value);
  return withColumnValues(filters, columnId, checked ? [...others, value] : others);
}

/** Checks exactly these values of a column's list; none clears the column's filter. */
export function withColumnValues(filters: ColumnFilters, columnId: string, values: readonly string[]): ColumnFilters {
  const { [columnId]: _replaced, ...rest } = filters;
  return values.length > 0 ? { ...rest, [columnId]: values } : rest;
}

/** A row's place in a tree flattened into rows, for a filter that keeps the folders leading to what it shows. */
export interface ColumnFilterTree<Row> {
  depthOf: (row: Row) => number;
  /** A folded row holding rows not listed, which may match: it stays, so they can be unfolded and seen. */
  isFolded: (row: Row) => boolean;
}

/**
 * The rows every column filter keeps: a row holding a checked value in each filtered column (any of its values). In a tree, a row also stays
 * while it is folded or a row below it stays, so what matches can be reached.
 */
export function rowsShownByColumnFilters<Row>(
  rows: readonly Row[],
  columns: readonly HeaderlessColumn<Row>[],
  filters: ColumnFilters,
  now: Date,
  tree?: ColumnFilterTree<Row>,
): readonly Row[] {
  const active = columns.flatMap((column) => {
    const filter = filterOf(column);
    const checked = filters[column.id];
    return filter && checked?.length ? [{ filter, checked: new Set(checked) }] : [];
  });
  if (active.length === 0) return rows;
  const matches = (row: Row): boolean => active.every(({ filter, checked }) => columnFilterValues(filter, row, now).some((value) => checked.has(value)));
  return tree ? treeRowsShown(rows, matches, tree) : rows.filter(matches);
}

/** The keys of the rows a column filter hides: those of `rows` not in `shownRows`. */
export function hiddenRowKeys<Row>(rows: readonly Row[], shownRows: readonly Row[], rowKey: (row: Row) => string): Set<string> {
  const shown = new Set(shownRows);
  return new Set(rows.filter((row) => !shown.has(row)).map(rowKey));
}

/** A row stays when it matches or is folded, and so do the rows above it that lead to it. */
function treeRowsShown<Row>(rows: readonly Row[], matches: (row: Row) => boolean, tree: ColumnFilterTree<Row>): Row[] {
  const kept = rows.map(() => false);
  // The rows leading to the current one that nothing has kept yet, outermost first.
  const ancestors: number[] = [];
  rows.forEach((row, index) => {
    const depth = tree.depthOf(row);
    while (ancestors.length > 0 && tree.depthOf(rows[ancestors[ancestors.length - 1]!]!) >= depth) ancestors.pop();
    if (matches(row) || tree.isFolded(row)) {
      kept[index] = true;
      for (const ancestor of ancestors) kept[ancestor] = true;
      ancestors.length = 0;
    } else {
      ancestors.push(index);
    }
  });
  return rows.filter((_, index) => kept[index]);
}
