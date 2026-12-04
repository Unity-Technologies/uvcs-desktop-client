import { placeId, type Place } from '@shared/domain/place';
import type { Changeset } from '@shared/domain/changeset';
import type { QueryFilter } from '@shared/domain/query';
import { shortBranchName } from '@shared/domain/specs';
import type { Label } from '@shared/domain/label';
import { EVERYONE, isEveryone, pickedOwners, type PeoplePick } from '../../lib/peopleFilter';
import type { TextsOf } from '../../lib/listFilter/filterTexts';
import { longerRangeHint } from '../../lib/longerRangeHint';
import { typedChangesetNumber } from '../../lib/changesetNumber';
import { dateBoundsOf, isPickedDays, type DateRange } from '../../lib/dateRange';
import { firstLine, formatCount } from '../../lib/text';
import { userFilterTexts } from '../../lib/userName';
import type { ViewFilters } from '../../lib/viewFilters';

/** Keeps "Any time" and picked days, which can span years, usable on huge repositories. */
const ANY_TIME_LIMIT = 2000;

/** Whether a range reads at most `ANY_TIME_LIMIT` changesets: any time, or days picked, which no preset bounds. */
function isCapped(since: DateRange): boolean {
  return since === 'anyTime' || isPickedDays(since);
}

/**
 * A branch picked by name, with the place it was picked in (`placeId`): the store outlives the place a window shows,
 * and another place's repository may have no such branch, or another one by that name. It holds the time range and
 * people its history shows with, its own for the session, so picking a branch never changes what the view remembers.
 */
export interface PickedBranch {
  pickedIn: string;
  name: string;
  since: DateRange;
  people: PeoplePick;
}

export interface ChangesetFilters extends ViewFilters {
  since: DateRange;
  /** Only the branch the workspace is on, following it as the workspace switches ("This branch"). */
  onlyCurrentBranch: boolean;
  /** Only this branch, kept for the session (`CHANGESET_SESSION_FILTERS`); while it applies, "This branch" doesn't. */
  pickedBranch: PickedBranch | null;
}

export const DEFAULT_CHANGESET_FILTERS: ChangesetFilters = { text: '', people: EVERYONE, since: 'lastMonth', onlyCurrentBranch: false, pickedBranch: null };

/** Every branch's changesets: what "Clear filters" resets besides the text and the people. */
export const ALL_BRANCHES: Pick<ChangesetFilters, 'onlyCurrentBranch' | 'pickedBranch'> = { onlyCurrentBranch: false, pickedBranch: null };
export const CLEARED_CHANGESET_FILTERS: Partial<ChangesetFilters> = ALL_BRANCHES;

/** Only the workspace's branch, whichever it is on. */
export const CURRENT_BRANCH: Pick<ChangesetFilters, 'onlyCurrentBranch' | 'pickedBranch'> = { onlyCurrentBranch: true, pickedBranch: null };

/**
 * Only `name`'s changesets, in this workspace, from its menu ("Show changesets") or the branch chip alike: its whole
 * history (Any time, capped as always) by everyone, with no text hiding some. The time range, the people and "This
 * branch" the view remembers stay as they were, and show again once the pick is cleared.
 */
export function pickedBranchFilters(place: Place, name: string): Pick<ChangesetFilters, 'text' | 'pickedBranch'> {
  return { text: '', pickedBranch: { pickedIn: placeId(place), name, since: 'anyTime', people: EVERYONE } };
}

/** A branch picked by name is the repository's, so it is kept for the session, as the people picked by name are. */
export const CHANGESET_SESSION_FILTERS: readonly (keyof ChangesetFilters)[] = ['pickedBranch'];

/** The time range and people the view shows and reads with. */
export type ShownFilters = Pick<ChangesetFilters, 'since' | 'people'>;

/** The branch picked in `place`; one picked in another place is none here. */
function pickedIn(pickedBranch: PickedBranch | null, place: Place): PickedBranch | null {
  return pickedBranch?.pickedIn === placeId(place) ? pickedBranch : null;
}

/** The time range and people shown: the picked branch's own while one applies here, else those the view remembers. */
export function shownFilters({ since, people, pickedBranch }: Pick<ChangesetFilters, 'since' | 'people' | 'pickedBranch'>, place: Place): ShownFilters {
  const picked = pickedIn(pickedBranch, place);
  return picked ? { since: picked.since, people: picked.people } : { since, people };
}

/** A change to the time range or the people goes to the picked branch while one applies here, so the remembered ones stay. */
export function shownFiltersChange(pickedBranch: PickedBranch | null, place: Place, change: Partial<ShownFilters>): Partial<ChangesetFilters> {
  const picked = pickedIn(pickedBranch, place);
  return picked ? { pickedBranch: { ...picked, ...change } } : change;
}

/** Whose changesets the view reads: every branch's, the branch the workspace is on, or a branch picked by name. */
export type BranchScope = { kind: 'all' } | { kind: 'current'; name: string } | { kind: 'picked'; name: string };

/**
 * The branch filter as it applies in `place`: a branch picked in another place is none here, and "This branch" is
 * none while the workspace is on no branch (a label, a changeset), or the place is a repository with no workspace.
 */
export function branchScopeIn(
  { onlyCurrentBranch, pickedBranch }: Pick<ChangesetFilters, 'onlyCurrentBranch' | 'pickedBranch'>,
  place: Place,
  currentBranch: string | undefined,
): BranchScope {
  const picked = pickedIn(pickedBranch, place);
  if (picked) return { kind: 'picked', name: picked.name };
  if (onlyCurrentBranch && currentBranch) return { kind: 'current', name: currentBranch };
  return { kind: 'all' };
}

/** The branch whose changesets the scope reads; undefined for every branch. */
export function branchOf(scope: BranchScope): string | undefined {
  return scope.kind === 'all' ? undefined : scope.name;
}

/** Whether "Clear filters" would show more: text, the people shown, or a branch that applies here. */
export function isFilteringChangesets(text: string, shown: ShownFilters, scope: BranchScope): boolean {
  return text.trim() !== '' || !isEveryone(shown.people) || scope.kind !== 'all';
}

/**
 * What to ask `cm find` for: the time range, the people and the branch, so "Any time" (capped) finds the people's
 * newest ones and not those among everyone's newest. The text is matched locally, so typing stays instant. "This
 * branch" and the same branch picked by name ask the same query (`branchOf`).
 */
export function toQueryFilter({ since, people }: Pick<ChangesetFilters, 'since' | 'people'>, branch: string | undefined, today: Date): QueryFilter {
  return {
    ...dateBoundsOf(since, today),
    owners: pickedOwners(people),
    branch,
    limit: isCapped(since) ? ANY_TIME_LIMIT : undefined,
  };
}

/** What the Changesets view's filter looks through: a changeset's number, comment, labels, branch and author (as shown or as stored). */
export function changesetsTextsOf(labelsByChangeset: ReadonlyMap<number, readonly Label[]>): TextsOf<Changeset> {
  return (changeset) => changesetFilterTexts(changeset, labelsByChangeset.get(changeset.id));
}

/**
 * What a changeset's row shows, which the Changesets view's filter looks through, and the `cs:` suggestions too (with
 * no labels: they're the list's, read apart).
 */
export function changesetFilterTexts(changeset: Pick<Changeset, 'id' | 'comment' | 'branch' | 'owner'>, labels: readonly Pick<Label, 'name'>[] = []): string[] {
  return [String(changeset.id), changeset.comment, ...labels.map((label) => label.name), changeset.branch, ...userFilterTexts(changeset.owner)];
}

/**
 * A changeset a picker offers: one of those read, with its row; one typed by number that the read can't rule out
 * (older than those read); or, `missing`, a number typed that names no changeset, offered but not picked.
 */
export interface ChangesetChoice {
  id: number;
  changeset?: Changeset;
  missing?: true;
}

/**
 * The changesets a changeset picker offers for `search`, leaving out `exclude` (the one being compared): those of the
 * newest read (`recent`, at most `readLimit` of them; undefined while unread or when the read failed) whose row the
 * search left (`matching`, found by `changesetRowTexts`), and first the one whose number was typed (`1234`,
 * `cs:1234`), so any changeset is reachable without listing them all. `readLimit` undefined: those read are some of
 * the repository's, not its newest (a branch's), and rule out no number.
 */
export function changesetChoices(
  matching: readonly Changeset[],
  recent: readonly Changeset[] | undefined,
  readLimit: number | undefined,
  exclude: number | undefined,
  search: string,
): ChangesetChoice[] {
  const typed = typedChangesetNumber(search);
  const others = matching.filter((changeset) => changeset.id !== exclude && changeset.id !== typed).map((changeset) => ({ id: changeset.id, changeset }));
  if (typed === undefined || typed === exclude) return others;
  return [typedChoice(typed, recent, readLimit), ...others];
}

/**
 * What a changeset picker says when it offers nothing: why the read failed, or, as nothing matched, that a number typed
 * picks one anyway. `listed`: the repository's `newest` (what's missing is older), or `some` of them (a branch's,
 * which may have none checked in).
 */
export function changesetChoicesEmptyText(error: Error | null, listed: 'newest' | 'some'): string {
  if (error) return `Couldn't read the changesets: ${error.message}. Type a number to pick one.`;
  return listed === 'newest' ? 'No changesets found. Type a number to pick an older one.' : 'No changesets found. Type a number to pick any other.';
}

/** What a changeset picker's row shows, which its search looks through: the number, the comment's first line, the branch's own name. */
export function changesetRowTexts(changeset: Changeset): readonly string[] {
  return [String(changeset.id), firstLine(changeset.comment), shortBranchName(changeset.branch)];
}

/** A number typed: its row when read; else whether a changeset can have it, from what the read covered. */
function typedChoice(id: number, recent: readonly Changeset[] | undefined, readLimit: number | undefined): ChangesetChoice {
  const read = recent?.find((changeset) => changeset.id === id);
  if (read) return { id, changeset: read };
  if (!recent || recent.length === 0 || readLimit === undefined) return { id };
  // Older than a read that stopped at its limit. A newer one would be checked in since the read, which is read again
  // as new changesets come (`refreshScopes`: the changeset lists refresh on check-ins, the user's and others').
  const olderThanRead = recent.length >= readLimit && id < Math.min(...recent.map((changeset) => changeset.id));
  return olderThanRead ? { id } : { id, missing: true };
}

/** What to try when nothing shows: the filters only look through what the time range read. */
export function noChangesetsHint(since: DateRange, filtering: boolean): string {
  const longerRange = longerRangeHint(since, filtering);
  if (longerRange) return longerRange;
  return filtering ? `Any time reads the newest ${formatCount(ANY_TIME_LIMIT)} changesets.` : 'Nothing was checked in yet.';
}

/** What the header says instead of a bare count once Any time or picked days stopped at the cap; undefined while the count tells it all. */
export function changesetsCap(shown: number, read: number, since: DateRange): string | undefined {
  if (!isCapped(since) || read < ANY_TIME_LIMIT) return undefined;
  const newest = `newest ${formatCount(ANY_TIME_LIMIT)}`;
  return shown === read ? `The ${newest}` : `${formatCount(shown)} shown of the ${newest}`;
}
