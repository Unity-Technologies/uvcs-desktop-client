import type { DeletedItem } from '@shared/domain/deletedItem';
import type { QueryFilter } from '@shared/domain/query';
import { dateBoundsOf, type DateRange } from '../../lib/dateRange';
import { formatCount } from '../../lib/text';
import { matchesWordFilter } from '../../lib/matchesAllWords';
import { matchesPeople, pickedOwners, type PeoplePick } from '../../lib/peopleFilter';
import { userFilterTexts } from '../../lib/userName';

/**
 * The most deletions the view reads. `cm` sorts no deletion, so past it the view can't tell which are the newest: it
 * shows what it read and asks for a shorter time range.
 */
export const DELETED_ITEMS_LIMIT = 5000;

/**
 * What Deleted items asks `cm find removed` for: the time range and the people picked (once picking paused), one
 * deletion past `DELETED_ITEMS_LIMIT` to tell there are more. The text is matched locally.
 */
export function deletedItemsQuery({ since, people }: { since: DateRange; people: PeoplePick }, today = new Date()): QueryFilter {
  return { ...dateBoundsOf(since, today), owners: pickedOwners(people), limit: DELETED_ITEMS_LIMIT + 1 };
}

/** The deletions read, at most `DELETED_ITEMS_LIMIT`, and whether there were more. */
export function deletionsShown(read: readonly DeletedItem[]): { deletions: readonly DeletedItem[]; more: boolean } {
  const more = read.length > DELETED_ITEMS_LIMIT;
  return { deletions: more ? read.slice(0, DELETED_ITEMS_LIMIT) : read, more };
}

/** What the header says when the time range holds more deletions than the view reads. */
export function moreDeletionsNote(): string {
  return `More than ${formatCount(DELETED_ITEMS_LIMIT)}: pick a shorter time range`;
}

/** What a deletion's row shows, which its filter looks through: the path, the branch, the changeset and who deleted it. */
export function deletedItemFilterTexts(item: DeletedItem): string[] {
  return [item.path, item.branch, String(item.changesetId), ...userFilterTexts(item.owner)];
}

/** The rows the people picked and the text keep, in their order. */
export function visibleDeletions(rows: readonly DeletedItem[], { people, me, text }: { people: PeoplePick; me: string | undefined; text: string }): DeletedItem[] {
  return rows.filter((item) => matchesPeople(people, me, item.owner) && matchesWordFilter(deletedItemFilterTexts(item), text));
}

/** Where a deletion was, as its details show it: its name, its folder and its path in the repository, from the root. */
export function deletedItemPlace(path: string): { name: string; folder: string; serverPath: string } {
  const nameStart = path.lastIndexOf('/') + 1;
  return { name: path.slice(nameStart), folder: `/${path.slice(0, nameStart)}`, serverPath: `/${path}` };
}
