import type { HeaderlessColumn } from './column';

/**
 * The column whose items place the selected row's "…" before their tags and status letter (`holdsRowActions`), while it is the
 * only column shown: a list of files (Changes' way). With other columns shown (Files with its details hidden), the
 * table reads as a table of things, and its "…" sits over the row's right end, on hover too, as in Branches.
 */
export function rowActionsColumnOf<Row>(shownColumns: readonly HeaderlessColumn<Row>[]): HeaderlessColumn<Row> | undefined {
  const [only, ...others] = shownColumns;
  return only?.holdsRowActions && others.length === 0 ? only : undefined;
}
