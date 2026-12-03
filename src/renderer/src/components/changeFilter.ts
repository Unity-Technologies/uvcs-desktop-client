import type { TextsOf } from '../lib/listFilter/filterTexts';
import { pluralize } from '../lib/text';
import type { StatusTone } from './StatusBadge';

/** The chips a list of changes is filtered by, beside its words. */
export interface ChangeChips {
  /** Empty means every status. */
  tones: ReadonlySet<StatusTone>;
  /** Only the items the list's flag marks (`ListFlag`: a review's files with comments). */
  onlyFlagged?: boolean;
}

// The order of the status chips, and of the groups and the sort by status: the one the Plastic desktop GUI lists
// change categories in, but for the files whose permissions alone changed, which come after the ones added: a reviewer
// rarely looks at them.
const TONE_ORDER: StatusTone[] = ['changed', 'moved', 'deleted', 'added', 'permissions', 'private', 'conflict', 'muted'];

/** What each status chip, and each group of files by status, is called. */
export const TONE_LABELS: Record<StatusTone, string> = {
  added: 'Added',
  changed: 'Changed',
  deleted: 'Deleted',
  moved: 'Moved',
  permissions: 'Only filesystem permissions',
  private: 'Private',
  conflict: 'Conflicts',
  muted: 'Ignored, cloaked and hidden',
};

const TONE_RANKS = new Map(TONE_ORDER.map((tone, rank) => [tone, rank]));

/** Where a status comes among the others: the chips', the status groups' and the sort by status's order. */
export function toneRank(tone: StatusTone): number {
  return TONE_RANKS.get(tone)!;
}

/**
 * A file's own status, the one its row shows, from the statuses the chips find it by (`statusTones`): a moved file
 * that changed is found by C and M, and is a moved one.
 */
export function ownTone(tones: readonly StatusTone[]): StatusTone {
  return tones[tones.length - 1]!;
}

const ALWAYS_OFFERED: ReadonlySet<StatusTone> = new Set(['added', 'changed', 'deleted', 'moved']);

/** The status chips to offer: the common ones always, the rest only while some change has them. */
export function offeredTones(present: ReadonlySet<StatusTone>): StatusTone[] {
  return TONE_ORDER.filter((tone) => ALWAYS_OFFERED.has(tone) || present.has(tone));
}

const ALONE = new Map<StatusTone, readonly StatusTone[]>(TONE_ORDER.map((tone) => [tone, [tone]]));
const CHANGED_TOO = new Map<StatusTone, readonly StatusTone[]>(TONE_ORDER.map((tone) => [tone, tone === 'changed' ? ['changed'] : ['changed', tone]]));

/**
 * The statuses a change is found by, its chips: its own, and C too for a moved file that changed, as its row shows
 * both letters (`ItemStatusMark`). The same arrays every time: a list of 100,000 changes asks for each at every filter.
 */
export function statusTones(tone: StatusTone, changedToo: boolean): readonly StatusTone[] {
  return (changedToo ? CHANGED_TOO : ALONE).get(tone)!;
}

/** How many changes have each status, for the chips' tooltips and to dim the empty ones: a change of two counts in both. */
export function countTones(tonesOfEach: readonly (readonly StatusTone[])[]): Map<StatusTone, number> {
  const counts = new Map<StatusTone, number>();
  for (const tones of tonesOfEach) for (const tone of tones) counts.set(tone, (counts.get(tone) ?? 0) + 1);
  return counts;
}

/** The filter field's placeholder: "Filter 1 file", "Filter 1,204 files"; "Filter files" while they are read (undefined). */
export function changeFilterPlaceholder(count: number | undefined): string {
  return count === undefined ? 'Filter files' : `Filter ${pluralize(count, 'file')}`;
}

/** What the filter's words are looked for in a change: its path. */
export function changeTextsOf<T>(pathOf: (item: T) => string): TextsOf<T> {
  return (item) => [pathOf(item)];
}

/**
 * The chips' filter, for `useListFilter`'s `alsoMatches`: a change shows when one of its statuses (`tonesOf`) is
 * chosen, if any is, and when it's flagged (`isFlagged`), while only the flagged ones show. None while no chip is on,
 * so the words alone filter, and nothing to filter by keeps the very list.
 */
export function changeChipsFilter<T>(
  { tones, onlyFlagged = false }: ChangeChips,
  tonesOf: (item: T) => readonly StatusTone[],
  isFlagged: ((item: T) => boolean) | undefined,
): ((item: T) => boolean) | undefined {
  if (tones.size === 0 && !onlyFlagged) return undefined;
  return (item) => (!onlyFlagged || (isFlagged?.(item) ?? false)) && (tones.size === 0 || tonesOf(item).some((tone) => tones.has(tone)));
}
