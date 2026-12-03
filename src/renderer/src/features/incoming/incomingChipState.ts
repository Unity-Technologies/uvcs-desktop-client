import type { Changeset } from '@shared/domain/changeset';
import type { BranchIncoming, BranchIncomingChanges, IncomingChanges, IncomingSummary, NothingDownloaded, PartialIncomingItem } from '@shared/domain/incoming';
import { describeProgressBriefly } from '../../app/operations/describeProgress';
import { ringValue } from '../../app/operations/progressBar';
import type { RunningOperation } from '../../app/operations/runningOperationsStore';
import { formatCountAtLeast, pluralize, pluralizeAtLeast } from '../../lib/text';

export type IncomingChipState =
  /** `ring`: how full the progress ring is, null to spin. */
  | { kind: 'updating'; stage: string; ring: number | null }
  /** New changesets that don't touch anything changed locally (or not known yet: `checked` is false). */
  | { kind: 'incoming'; branch: string; count: number; countCapped: boolean; checked: boolean }
  /**
   * New changesets that change files also changed locally (`mergeCount`: to merge) or delete or move them
   * (`blockedCount`: to shelve), `conflictCount` in all: never updated blindly.
   */
  | { kind: 'conflicts'; branch: string; count: number; countCapped: boolean; conflictCount: number; mergeCount: number; blockedCount: number }
  /**
   * A partial workspace: the items the branch head would change (`count`), `conflictCount` of them also changed
   * locally. It loads no one changeset, so it counts items, never changesets.
   */
  | { kind: 'items'; branch: string; count: number; conflictCount: number };

/**
 * What the incoming chip shows next to the branch: nothing when the workspace is up to date, not on a branch or has
 * downloaded nothing yet (Incoming and the status bar say so: no count of the whole history), the new changesets (and
 * whether they collide with local changes) otherwise, and the stage of a running update.
 */
export function incomingChipState(
  summary: IncomingSummary | undefined,
  changes: IncomingChanges | undefined,
  running: RunningOperation | undefined,
): IncomingChipState | null {
  if (running?.kind === 'update') return { kind: 'updating', stage: describeProgressBriefly(running.progress), ring: ringValue(running.bar) };
  if (!summary?.branch) return null;
  if ('partial' in summary) {
    if (summary.itemCount === 0) return null;
    const items = sameHeadItems(summary, changes);
    return { kind: 'items', branch: summary.branch, count: summary.itemCount, conflictCount: items?.filter((item) => item.conflict).length ?? 0 };
  }
  if ('nothingDownloaded' in summary || summary.changesetCount === 0) return null;

  const { branch, changesetCount: count, countCapped } = summary;
  const read = changesReadForCheck(summary, changes);
  if (!read) return { kind: 'incoming', branch, count, countCapped, checked: false };
  changes = read;

  const mergeCount = changes.conflicts.length;
  const blockedCount = changes.blockedPaths.length;
  const conflictCount = mergeCount + blockedCount;
  return conflictCount > 0
    ? { kind: 'conflicts', branch, count, countCapped, conflictCount, mergeCount, blockedCount }
    : { kind: 'incoming', branch, count, countCapped, checked: true };
}

type CountedChipState = Exclude<IncomingChipState, { kind: 'updating' }>;

/** How many conflicts the chip flags next to its count: none while there are none, or the check hasn't read them. */
export function chipConflictCount(state: CountedChipState): number {
  return state.kind === 'incoming' ? 0 : state.conflictCount;
}

/** The number the chip shows: changesets ("100+" once the check stopped counting), or a partial workspace's items. */
export function chipCount(state: CountedChipState): string {
  return state.kind === 'items' ? String(state.count) : formatCountAtLeast(state.count, state.countCapped);
}

/** What the chip reads as to a screen reader: what is incoming, and how many of those conflict. */
export function chipLabel(state: CountedChipState): string {
  const incoming = state.kind === 'items' ? pluralize(state.count, 'incoming item') : pluralizeAtLeast(state.count, state.countCapped, 'new changeset');
  const conflicts = chipConflictCount(state);
  return conflicts > 0 ? `${incoming}, ${pluralize(conflicts, 'conflict')}` : incoming;
}

/**
 * The check's summary of a workspace on a branch that loads one changeset; undefined for a partial one, one that has
 * downloaded nothing, or none.
 */
function branchSummary(summary: IncomingSummary | undefined): BranchIncoming | undefined {
  return summary?.branch && !('partial' in summary) && !('nothingDownloaded' in summary) ? summary : undefined;
}

/**
 * The incoming changes read for what the check last saw: the same branch, loaded changeset and head. Undefined while
 * none are, or they are for an older head, or for the changeset loaded before an update (`useIncomingChanges` keeps
 * showing that read until the next one), which still counts what the update brought.
 */
function changesReadForCheck(summary: IncomingSummary | undefined, changes: IncomingChanges | undefined): BranchIncomingChanges | undefined {
  const checked = branchSummary(summary);
  const read = changes?.branch && !('partial' in changes) && !('nothingDownloaded' in changes) ? changes : undefined;
  return checked && read && readForCheck(read, checked) ? read : undefined;
}

function readForCheck(read: BranchIncomingChanges, checked: BranchIncoming): boolean {
  return read.branch === checked.branch && read.loadedChangeset === checked.loadedChangeset && read.headChangeset === checked.headChangeset;
}

/** The items a partial workspace's comparison found for the head the check last saw; undefined while none are read. */
function sameHeadItems(summary: IncomingSummary | undefined, changes: IncomingChanges | undefined): PartialIncomingItem[] | undefined {
  if (!summary?.branch || !('partial' in summary) || !changes?.branch || !('partial' in changes)) return undefined;
  return changes.branch === summary.branch && changes.headChangeset === summary.headChangeset ? changes.items : undefined;
}

/**
 * Whether the chip reads what the update collides with (`useIncomingChanges`: the update's diff and the local changes)
 * to warn about conflicts before anyone hovers, as the native client does. Once per head while the check counted every
 * changeset; once it stopped counting ("100+"), that diff is a heavy read, so a hover never starts it: only pinning the
 * card does (and Incoming, and Update, which reads it again right before updating: never blindly).
 */
export function chipReadsIncomingChanges(summary: IncomingSummary | undefined, cardPinned: boolean): boolean {
  const checked = branchSummary(summary);
  // A partial workspace's check already compared its items with the head: there is nothing more to read.
  if (!checked || checked.changesetCount === 0) return false;
  return !checked.countCapped || cardPinned;
}

/**
 * What the card's Update does with the incoming changes read again right before it: keeps them (`read`), then updates
 * when nothing collides, or leads to Incoming to decide what does. Off a branch or in a partial workspace, it only
 * keeps them (the card updates a partial one from its own items). A workspace that has downloaded nothing shows no
 * chip, so nothing is kept or updated: Incoming offers its first update.
 */
export type ChipUpdateStep =
  | { kind: 'nothing' }
  | { kind: 'keep'; read: Exclude<IncomingChanges, NothingDownloaded> }
  | { kind: 'review' | 'update'; read: BranchIncomingChanges };

export function chipUpdateStep(fresh: IncomingChanges): ChipUpdateStep {
  if ('nothingDownloaded' in fresh) return { kind: 'nothing' };
  if (!fresh.branch || 'partial' in fresh) return { kind: 'keep', read: fresh };
  return { kind: fresh.conflicts.length + fresh.blockedPaths.length > 0 ? 'review' : 'update', read: fresh };
}

/** How many changesets, or items in a partial workspace, the incoming card lists before "and N more". */
export const NEWEST_IN_CARD = 5;

/** What the incoming card lists in a partial workspace: the first items the check's comparison found for this head. */
export function cardItems(summary: IncomingSummary | undefined, changes: IncomingChanges | undefined): PartialIncomingItem[] | undefined {
  return sameHeadItems(summary, changes)?.slice(0, NEWEST_IN_CARD);
}

/**
 * What the incoming card lists: the newest of the incoming changes already read for this head, or else those it read
 * itself (`cardReadsNewest`); undefined while neither is in.
 */
export function cardChangesets(summary: IncomingSummary | undefined, changes: IncomingChanges | undefined, newest: Changeset[] | undefined): Changeset[] | undefined {
  return (changesReadForCheck(summary, changes)?.changesets ?? newest)?.slice(0, NEWEST_IN_CARD);
}

/**
 * Whether the open card reads its newest changesets itself (one `cm find … limit`): only past the check's count, where
 * the chip reads nothing up front, and only while nothing was read for this head. Below it, the chip's read lists them.
 */
export function cardReadsNewest(summary: IncomingSummary | undefined, changes: IncomingChanges | undefined, open: boolean): boolean {
  return open && Boolean(branchSummary(summary)?.countCapped) && !changesReadForCheck(summary, changes);
}

/**
 * Whether the card says its changesets couldn't be read: it has none to list, and every read it waits on failed (the
 * incoming changes the chip reads, `chipReadsIncomingChanges`, and its own read of the newest, `cardReadsNewest`).
 */
export function cardFailed(
  summary: IncomingSummary | undefined,
  changes: IncomingChanges | undefined,
  card: { open: boolean; pinned: boolean },
  failed: { changes: boolean; newest: boolean },
): boolean {
  if (cardChangesets(summary, changes, undefined) || cardItems(summary, changes)) return false;
  const waited = [
    ...(chipReadsIncomingChanges(summary, card.open && card.pinned) ? [failed.changes] : []),
    ...(cardReadsNewest(summary, changes, card.open) ? [failed.newest] : []),
  ];
  return waited.length > 0 && waited.every(Boolean);
}

/**
 * What the card says, past the check's count, about checking the incoming changes against the local ones: that a click
 * checks them (pinning reads them, `chipReadsIncomingChanges`), that it is checking, or that the check failed. Nothing
 * below the count, where the chip checked up front, nor once this head was checked (the conflicts show, or none).
 */
export type CardCheck = 'unchecked' | 'checking' | 'failed' | null;

export function cardCheck(summary: IncomingSummary | undefined, changes: IncomingChanges | undefined, card: { pinned: boolean }, checkFailed: boolean): CardCheck {
  if (!branchSummary(summary)?.countCapped || changesReadForCheck(summary, changes)) return null;
  if (!card.pinned) return 'unchecked';
  return checkFailed ? 'failed' : 'checking';
}

/**
 * One count on every screen: the check's, until the incoming changes are read for what it saw, which count further
 * (up to a page instead of the check's 100) and name more authors; exact once Incoming read every older page for that
 * head (`listed` with no more). It never goes down. The chip, the sidebar and the status bar show this.
 */
export function knownIncomingSummary(
  summary: IncomingSummary | undefined,
  changes: IncomingChanges | undefined,
  listed?: { changesets: readonly unknown[]; more: boolean },
): IncomingSummary | undefined {
  const checked = branchSummary(summary);
  const read = changesReadForCheck(summary, changes);
  // A partial workspace's check counts the items its comparison found: nothing counts further.
  if (!checked || !read) return summary;
  const known = listed && !listed.more ? { changesetCount: listed.changesets.length, countCapped: false } : read;
  const best = known.changesetCount >= read.changesetCount ? known : read;
  if (best.changesetCount <= checked.changesetCount) return summary;
  return { ...checked, changesetCount: best.changesetCount, countCapped: best.countCapped, authors: read.authors };
}
