/** What stands for a table's rows while none show: the view's own notice, the column filters' "No matching …", or none. */
export type TableNotice = 'empty' | 'noMatches' | null;

/**
 * `empty` when the view gave no rows (its own filters left none), `noMatches` when the column filters hid every row it
 * gave; none while a row shows.
 */
export function tableNoticeOf({ rowCount, shownCount, filteringColumns }: { rowCount: number; shownCount: number; filteringColumns: boolean }): TableNotice {
  if (shownCount > 0) return null;
  if (rowCount === 0) return 'empty';
  return filteringColumns ? 'noMatches' : null;
}

/** What "No matching …" calls the rows: the table's label (Files), else rows. */
export function noMatchesNoun(label: string | undefined): string {
  return (label ?? 'rows').toLowerCase();
}
