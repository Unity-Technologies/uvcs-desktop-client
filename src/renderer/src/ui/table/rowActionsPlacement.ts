import type { RowActionsPlace } from '../menu/RowActionsButton';
import type { HeaderlessColumn } from './column';

/** Where a table row's "…" goes: how it sits (`RowActionsPlace`) and in which column's cell. */
export interface RowActionsPlacement {
  place: RowActionsPlace;
  /**
   * `beforeMarks`: the cell whose items place it (`RowActionsSlot`); `inline`: the cell it ends; `overContent`: the
   * cell that fades under it, the last one, as it sits over the row's end.
   */
  columnId: string;
}

/**
 * Where a table row's "…" goes, from the columns shown:
 * - **A list of files**, its items' column shown alone (`holdsRowActions`): before their tags and status letter, which
 *   stay readable (Changes' way).
 * - **A last column of buttons** (`ActionsColumn`: Sync's Push and Pull) or **one aligned to its end** (Files' Size): at
 *   that cell's end, its content giving way, never over what it holds.
 * - **Any other table** (Branches, Changesets…): over the row's right end, the last cell fading under it; that cell (a
 *   date, an owner) starts at its left and has room on its right.
 * None for a table without columns.
 */
export function rowActionsPlacementOf<Row>(shownColumns: readonly HeaderlessColumn<Row>[]): RowActionsPlacement | undefined {
  const [only, ...others] = shownColumns;
  if (only?.holdsRowActions && others.length === 0) return { place: 'beforeMarks', columnId: only.id };
  const last = shownColumns.at(-1);
  if (!last) return undefined;
  const endsAtItsEnd = ('actions' in last && last.actions === true) || last.align === 'end';
  return { place: endsAtItsEnd ? 'inline' : 'overContent', columnId: last.id };
}
