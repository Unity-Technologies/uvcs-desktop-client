import type { CodeReviewTarget } from '@shared/domain/codeReview';
import type { ContentSource } from '@shared/domain/content';
import type { DiffEntry, DiffTarget } from '@shared/domain/diff';
import type { LineRange } from '@shared/domain/reviewConversation';
import type { ReviewThread } from '../conversation/reviewThreads';
import { locationText } from '../conversation/threadBadges';
import type { StatusMark } from '../../../components/ItemStatusMark';
import { fileNameOf } from '../../../lib/text';
import { diffEntryStatus } from '../../diff/diffEntrySources';
import { entryWithPath } from '../../diff/diffEntryKey';
import { rangeWords, rangeWordsInline } from '../../../lib/rangeWords';
import { reviewDiffTarget } from '../reviewTarget';
import type { StepGroup } from '../rounds/reviewRounds';
import { anchorPath, isLineThread, writtenIn, type LineThread, type ReviewDiffView, type ThreadSide } from './fileThreads';

/**
 * The two ways "See in context" shows a thread: the diff it was written on, as its author saw it (`commented`), and
 * what was done to that version since (`since`): how the change request was applied, when it was.
 */
export type ContextView = 'commented' | 'since';

/** What a view compares, and where the thread sits in it: on lines of one side, its row under the last. */
export interface ContextComparison extends LineRange {
  original: ContentSource;
  modified: ContentSource;
  side: ThreadSide;
  /** What the code is highlighted by. */
  fileName: string;
  /**
   * The move a replaced file made, when the view shows it (`appliedComparison`): where it came from, and the header's
   * status, as a diff's moved file has it (`diffEntryStatus`: changed too when the two sides differ).
   */
  moved?: { from: string; status: StatusMark };
  /** Why both sides read the same, when the view knows: a file replaced by another with its contents. */
  identicalText?: string;
}

/** The file as a diff names it: its revisions, its path, its repository. */
export type ShownEntry = Pick<DiffEntry, 'path' | 'oldPath' | 'baseRevisionId' | 'revisionId' | 'repository' | 'replaced'> & Partial<Pick<DiffEntry, 'status'>>;

/** The file's diff the dialog was opened from, and which of the review's diffs it is; none from elsewhere (the conversation). */
export interface OnScreen {
  view: ReviewDiffView;
  entry: ShownEntry;
}

/** How a thread opens in context: on which view, and from which file's diff (none from the conversation or the panel). */
export interface ContextRequest {
  startsOn?: ContextView;
  onScreen?: OnScreen;
  /**
   * What "How it was applied" steps through, as the view it opens from shows the threads: the conversation's kept
   * layout (`useConversationLayout`). None steps through them as a fresh read places them (`stepGroupsOf`).
   */
  steps?: readonly StepGroup[];
}

/**
 * Where a view finds the file's entry it compares from: the diff on screen's, or a diff to read (the changeset the
 * thread was written in, the changeset that applied it, or the review's whole diff, a read the Changes tab shares);
 * none on a review whose target is unknown.
 */
export type ContextEntry = { kind: 'onScreen' } | { kind: 'read'; target: DiffTarget } | { kind: 'none' };

export function contextEntryOf(review: CodeReviewTarget, thread: LineThread, view: ContextView, onScreen: Pick<OnScreen, 'view'> | null): ContextEntry {
  const whole = (): ContextEntry => wholeReviewEntry(review, onScreen);
  // Applied, what the changeset that applied it did to the file; else what it became in the review's newest version:
  // the whole review's diff's, never a changeset's.
  if (view === 'since') {
    const appliedIn = settlingChangeset(thread);
    return appliedIn !== undefined ? { kind: 'read', target: { kind: 'changeset', changesetId: appliedIn } } : whole();
  }
  const written = writtenIn(review, thread);
  if (written.kind === 'whole') return whole();
  if (onScreen?.view.kind === 'changeset' && onScreen.view.changesetId === written.changesetId) return { kind: 'onScreen' };
  return { kind: 'read', target: { kind: 'changeset', changesetId: written.changesetId } };
}

/**
 * Where "How it was applied" finds what a file the applying changeset replaced (`applied`, its entry there) was before
 * the review: the review's whole diff, which names the file a move made it continue (`appliedComparison`). Read only
 * then, and the Changes tab's read, so it costs no command of its own there.
 */
export function replacedHistoryOf(review: CodeReviewTarget, thread: LineThread, view: ContextView, onScreen: Pick<OnScreen, 'view'> | null, applied: ShownEntry | null): ContextEntry {
  if (view !== 'since' || settlingChangeset(thread) === undefined || !applied?.replaced) return { kind: 'none' };
  return wholeReviewEntry(review, onScreen);
}

function wholeReviewEntry(review: CodeReviewTarget, onScreen: Pick<OnScreen, 'view'> | null): ContextEntry {
  if (onScreen?.view.kind === 'whole') return { kind: 'onScreen' };
  const target = reviewDiffTarget(review);
  return target ? { kind: 'read', target } : { kind: 'none' };
}

/** The thread's file among the entries of a diff: by its path then, or the one it moved from. */
export function entryOfThread(entries: readonly ShownEntry[], thread: LineThread): ShownEntry | undefined {
  const path = anchorPath(thread.root.anchor);
  return entryWithPath(entries, path) ?? entries.find((entry) => entry.oldPath === path);
}

/**
 * The diff a thread was written on: the older side of the diff it was written in (`written`) against the version
 * commented on, the thread under its line on the newer side; a comment on a removed line (the older side's revision)
 * stays on that side, against the diff's newer side, or nothing for a file the diff deletes.
 */
export function commentedComparison(thread: LineThread, written: ShownEntry): ContextComparison {
  const { revisionId, firstLine, lastLine } = thread.root.anchor;
  const fileName = written.path;
  if (written.baseRevisionId === revisionId) return { original: olderSideOf(written), modified: newerSideOf(written), side: 'deletions', firstLine, lastLine, fileName };
  const commented = revisionSource(revisionId, written.repository, written.path);
  return { original: olderSideOf(written), modified: commented, side: 'additions', firstLine, lastLine, fileName };
}

/**
 * What was done to the version commented on, for a thread not applied: it against the review's newest version
 * (`newest`; nothing when the review deletes the file), the thread on its line on the older side.
 */
export function sinceComparison(thread: LineThread, repository: string, newest: ShownEntry | null): ContextComparison {
  const { revisionId, firstLine, lastLine } = thread.root.anchor;
  const fileName = newest?.path ?? anchorPath(thread.root.anchor);
  const original = revisionSource(revisionId, repository, fileName);
  return { original, modified: newest ? newerSideOf(newest) : EMPTY, side: 'deletions', firstLine, lastLine, fileName };
}

/**
 * How a change request was applied, from the file's entry in the diff of the changeset that applied it (`applied`):
 * the version commented on against what that changeset left, the thread on the older side; that changeset's own diff
 * when the comment is on the version it made, the thread on the newer side. None when it didn't change the file (the
 * request marked applied by hand, `contextMissingText`).
 *
 * A file that changeset replaced (`replaced`: "make it a move of the file it replaces", so its history follows that
 * one's) usually kept its contents: compared with the version commented on, it read "No content changes". When the
 * review's whole diff (`history`, `replacedHistoryOf`) shows the file moved from another, the view shows that move:
 * the other file before the review against what the changeset left, the thread on the newer side at its line, which a
 * replacement keeps. Otherwise it compares as any other file, saying why the two may read the same.
 */
export function appliedComparison(thread: LineThread, applied: ShownEntry | null, history: ShownEntry | null = null): ContextComparison | null {
  if (!applied) return null;
  const { revisionId, firstLine, lastLine } = thread.root.anchor;
  const fileName = applied.path;
  if (applied.replaced && history?.oldPath !== undefined && history.baseRevisionId !== -1) {
    const move: DiffEntry = { status: 'moved', path: fileName, oldPath: history.oldPath, itemType: 'file', baseRevisionId: history.baseRevisionId, revisionId: applied.revisionId, repository: applied.repository };
    return { original: olderSideOf(history), modified: newerSideOf(applied), side: 'additions', firstLine, lastLine, fileName, moved: { from: history.oldPath, status: diffEntryStatus(move) } };
  }
  const identicalText = applied.replaced ? `Changeset ${settlingChangeset(thread)} replaced it with another file with the same contents` : undefined;
  const why = identicalText === undefined ? {} : { identicalText };
  if (applied.revisionId === revisionId) return { original: olderSideOf(applied), modified: newerSideOf(applied), side: 'additions', firstLine, lastLine, fileName, ...why };
  return { original: revisionSource(revisionId, applied.repository, fileName), modified: newerSideOf(applied), side: 'deletions', firstLine, lastLine, fileName, ...why };
}

/**
 * What a view compares, once its file's entry is found (`contextEntryOf`): none without the diff it needs (the file
 * isn't in it, or the review's target is unknown).
 */
export function comparisonOf(thread: LineThread, view: ContextView, repository: string, entry: ShownEntry | null, history: ShownEntry | null = null): ContextComparison | null {
  if (view === 'commented') return entry ? commentedComparison(thread, entry) : null;
  return settlingChangeset(thread) === undefined ? sinceComparison(thread, repository, entry) : appliedComparison(thread, entry, history);
}

/** What a view says when it has nothing to compare (`comparisonOf`). */
export function contextMissingText(thread: LineThread, view: ContextView): string {
  const appliedIn = settlingChangeset(thread);
  return view === 'since' && appliedIn !== undefined ? `Changeset ${appliedIn} didn't change this file` : "Couldn't find the diff it was written on";
}

/** What "Since then" says above the thread when the file hasn't changed since (`unchangedSince`). */
export const UNCHANGED_SINCE_TEXT = "This file hasn't changed since then";

/** The dialog's title: the file's name and the lines the thread is on. */
export function contextTitle(thread: LineThread): string {
  return `${locationText(thread.root.anchor).file}, ${rangeWordsInline(thread.root.anchor)}`;
}

/** What each view is called: the second says how a change request was applied, or a question answered, when it was. */
export function contextViewLabels(thread: LineThread): Record<ContextView, string> {
  if (settlingChangeset(thread) === undefined) return { commented: 'When commented', since: 'Since then' };
  return { commented: 'When commented', since: thread.state.kind === 'answered' ? 'How it was answered' : 'How it was applied' };
}

/**
 * What a view shows, under the dialog's title: the lines and what they're compared with. A request marked applied in a
 * changeset that didn't change its file (`fileInChangeset` false) is said to be marked so: nothing there applied it.
 * One that changeset applied by making the file a move of another (`movedFrom`) says so.
 */
export function contextDescription(thread: LineThread, view: ContextView, { fileInChangeset = true, movedFrom }: { fileInChangeset?: boolean; movedFrom?: string } = {}): string {
  const lines = rangeWords(thread.root.anchor);
  const asItWas = thread.root.anchor.lastLine > thread.root.anchor.firstLine ? 'as they were' : 'as it was';
  if (view === 'commented') return `${lines} in the diff it was written on`;
  const appliedIn = settlingChangeset(thread);
  if (appliedIn === undefined) return `${lines} ${asItWas}, against the newest version`;
  if (movedFrom !== undefined) return `${lines}, after changeset ${appliedIn} made it a move of ${fileNameOf(movedFrom)}`;
  if (thread.state.kind === 'answered') return `${lines} ${asItWas}, against changeset ${appliedIn}, which answered it`;
  return fileInChangeset ? `${lines} ${asItWas}, against changeset ${appliedIn}, which applied it` : `${lines}, marked applied in changeset ${appliedIn}`;
}

/**
 * Which view a settled thread's pill opens the dialog on: how a changeset settled it, when one did (How it was applied,
 * How it was answered); the code a question asked about, as it was, beside its answer, when it was answered in words:
 * the answer is about that code, not what became of it; what was done since for anything else (a discarded change
 * request, beside the reply that discarded it).
 */
export function pillContextView(thread: Pick<ReviewThread, 'state'>): ContextView {
  if (settlingChangeset(thread) !== undefined) return 'since';
  return thread.state.kind === 'answered' ? 'commented' : 'since';
}

/**
 * Which view a step through the settled threads opens a thread on (`threadId`): the one its own pill opens
 * (`pillContextView`); what was done since while the threads are still being read.
 */
export function stepContextView(threads: readonly ReviewThread[] | undefined, threadId: number): ContextView {
  const thread = threads?.find((candidate) => candidate.root.id === threadId);
  return thread ? pillContextView(thread) : 'since';
}

/**
 * The changeset that settled a thread, which "How it was applied" compares the commented version with: the one that
 * applied a change request, or the one an answer names ("Fixed in cs:281301"); none for any other thread.
 */
export function settlingChangeset(thread: Pick<ReviewThread, 'state'>): number | undefined {
  return thread.state.kind === 'applied' || thread.state.kind === 'answered' ? thread.state.changesetId : undefined;
}

/**
 * The thread the dialog shows, as the conversation has it now: replies, edits and a discard made in the dialog show in
 * it; one deleted is gone.
 */
export type LiveThread = { kind: 'reading' } | { kind: 'thread'; thread: LineThread } | { kind: 'gone' };

export function liveThreadOf(threads: readonly ReviewThread[] | undefined, threadId: number): LiveThread {
  if (!threads) return { kind: 'reading' };
  const thread = threads.find((candidate) => candidate.root.id === threadId);
  return thread && isLineThread(thread) ? { kind: 'thread', thread } : { kind: 'gone' };
}

const EMPTY: ContentSource = { kind: 'empty' };

// Named as the diff names its sides (`diffEntrySources`), so a version it already read is read once.
function olderSideOf(entry: ShownEntry): ContentSource {
  return entry.baseRevisionId === -1 ? EMPTY : revisionSource(entry.baseRevisionId, entry.repository, entry.oldPath ?? entry.path);
}

function newerSideOf(entry: ShownEntry): ContentSource {
  return entry.revisionId === -1 ? EMPTY : revisionSource(entry.revisionId, entry.repository, entry.path);
}

function revisionSource(revisionId: number, repository: string, fileName: string): ContentSource {
  return { kind: 'revision', revision: { revisionId, repository }, fileName };
}
