/**
 * What a view listing objects shows under its header, which keeps one layout from the first frame on (`ObjectListView`):
 * `loading`, a skeleton of it; `nothing`, the view's first-use state under the column titles beside a blank details
 * pane; `noMatches`, the filters' notice there instead; `listed`, the rows beside the focused one's details.
 */
export type ObjectListState = 'loading' | 'nothing' | 'noMatches' | 'listed';

interface ObjectListRead {
  /** No rows have been read yet. */
  loading: boolean;
  rowCount: number;
  /** Filters are on: no rows means they hide every row read, not that there is none. */
  filtering: boolean;
}

export function objectListState({ loading, rowCount, filtering }: ObjectListRead): ObjectListState {
  if (loading) return 'loading';
  if (rowCount > 0) return 'listed';
  return filtering ? 'noMatches' : 'nothing';
}

/** Where each part of a listed view goes (`ObjectListView`): what the list says under its column titles, and the details. */
export interface ObjectListLayout {
  /** Under the column titles while there is no row: the filters' notice, the view's first-use state, or nothing. */
  inList: 'noMatches' | 'emptyState' | null;
  /** In the details pane: nothing, or the focused row's details. */
  inDetails: 'blank' | 'selected';
}

/**
 * Where a listed view's states show. An empty view says so in the list, where the eye goes, and leaves the details
 * blank: they describe a row, and there is none. With rows, the details show the focused one.
 */
export function objectListLayout(state: Exclude<ObjectListState, 'loading'>): ObjectListLayout {
  if (state === 'listed') return { inList: null, inDetails: 'selected' };
  return { inList: state === 'noMatches' ? 'noMatches' : 'emptyState', inDetails: 'blank' };
}
