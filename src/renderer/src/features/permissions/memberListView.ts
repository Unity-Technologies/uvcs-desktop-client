import { navigationTarget } from '../../lib/listNavigation';
import type { MemberRow } from './members';

/** Past this many entries the list gets a filter. */
const FILTER_FROM = 8;

/** Whether the list of users and groups shows its filter field, and the filter that applies. */
export interface MemberListFilter {
  /** The list is long enough to show its filter field. */
  filters: boolean;
  /**
   * The filter that applies: none once the list is too short to show its field (removing a member can make it so),
   * which would otherwise hide rows with no field left to clear it.
   */
  query: string;
}

export function memberListFilter(rows: readonly MemberRow[], filter: string): MemberListFilter {
  const filters = rows.length > FILTER_FROM;
  return { filters, query: filters ? filter : '' };
}

/** What the list's filter looks through in a row: the name shown. */
export function memberRowTexts(row: MemberRow): readonly string[] {
  return [row.label];
}

/** What the permissions dialog's list of users and groups shows for its rows and selection. */
export interface MemberListView {
  /** The rows the filter keeps, in the rows' order. */
  shown: readonly MemberRow[];
  /** The selected row, which the remove button and shortcut act on; none while the filter hides it. */
  selectedRow: MemberRow | undefined;
  /** Where the selected row is among `shown`; -1 when it isn't there. */
  selectedIndex: number;
}

/** The list for the rows the filter keeps (`shown`, found by `memberRowTexts`) and the member selected. */
export function memberListView(shown: readonly MemberRow[], selected: string | undefined): MemberListView {
  const selectedIndex = shown.findIndex((row) => row.member.name === selected);
  return { shown, selectedRow: shown[selectedIndex], selectedIndex };
}

/**
 * The member a navigation key selects next, by name; undefined when the key doesn't navigate the list. With no row
 * selected among those shown, ↓ and ↑ land on the first.
 */
export function memberAfterKey(view: MemberListView, key: string): string | undefined {
  const next = navigationTarget(key, view.selectedIndex, view.shown.length);
  return next === null ? undefined : view.shown[next]!.member.name;
}
