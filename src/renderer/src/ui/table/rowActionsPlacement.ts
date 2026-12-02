import type { HeaderlessColumn } from './column';

/**
 * Where a table row's "…" goes: before the tags and status letter of the items in a cell (`beforeMarks`, that column's
 * cell holding them), or in a column of its own at the rows' end, kept on every row (`ownColumn`).
 */
export type RowActionsPlacement = { place: 'beforeMarks'; columnId: string } | { place: 'ownColumn' };

/**
 * Where a table row's "…" goes, from the columns shown:
 * - **A list of files**, its items' column shown alone (`holdsRowActions`): before their tags and status letter (Changes'
 *   way). Such lists are often narrow, beside a diff, and their names need every pixel.
 * - **Any other table** (Branches, Changesets, Sync, Files with its columns): a column of its own at the rows' end, its
 *   room kept on every row, so the "…" covers nothing (a date, a size, Sync's Pull) and nothing moves.
 * None for a table without columns.
 */
export function rowActionsPlacementOf<Row>(shownColumns: readonly HeaderlessColumn<Row>[]): RowActionsPlacement | undefined {
  const [only, ...others] = shownColumns;
  if (!only) return undefined;
  return only.holdsRowActions && others.length === 0 ? { place: 'beforeMarks', columnId: only.id } : { place: 'ownColumn' };
}
