import type { FileAnchor, LineRange } from '@shared/domain/reviewConversation';
import { comparePaths } from '@shared/pathOrder';
import { commentText } from '../../../lib/comments/commentText';
import { lowerCasedText } from '../../../lib/lowerCasedText';
import { queryWords } from '../../../lib/matchesAllWords';
import { pluralize } from '../../../lib/text';
import { displayName } from '../../../lib/userName';
import type { DiffLayout } from '../../diff/viewer/diffPreferencesStore';
import type { ReviewThread } from '../conversation/reviewThreads';
import { locationText } from '../conversation/threadBadges';
import { anchorPath, isFileThread, type FileThread } from './fileThreads';

/**
 * What the Comments panel lists: what's still open (change requests to apply, questions to answer), what's new to the
 * user since their last review (`newThreadIds`: settled since, or with something someone else said since), or every
 * thread.
 */
export type CommentsFilter = 'open' | 'new' | 'all';

/** The threads new to the user since their last review; none before they gave a status that closes a round. */
export type NewThreads = ReadonlySet<number> | undefined;

function isListedUnder(thread: ReviewThread, filter: CommentsFilter, newIds: NewThreads): boolean {
  switch (filter) {
    case 'open':
      return thread.state.kind === 'open';
    case 'new':
      return newIds?.has(thread.root.id) ?? false;
    case 'all':
      return true;
  }
}

/** A thread's kind, as the panel's kind chips find it. */
export type ThreadKind = 'changeRequest' | 'question' | 'comment';

/** The kind chips, in the order the panel shows them. */
export const THREAD_KINDS: readonly ThreadKind[] = ['changeRequest', 'question', 'comment'];

/** What the panel's filter row narrows the list to: words in what was said, and kinds (none chosen: every kind). */
export interface CommentsSearch {
  query: string;
  kinds: ReadonlySet<ThreadKind>;
}

export const NO_COMMENTS_SEARCH: CommentsSearch = { query: '', kinds: new Set() };

export function threadKindOf(thread: Pick<ReviewThread, 'root'>): ThreadKind {
  const { kind } = thread.root;
  return kind === 'changeRequest' || kind === 'question' ? kind : 'comment';
}

/** What the filter row's words are looked for in, what a card can show: what was said in it, replies too, who said it, and its file. */
export function commentThreadFilterTexts(thread: FileThread): string[] {
  const comments = [thread.root, ...thread.replies];
  return [...comments.flatMap((comment) => [comment.text, comment.author, displayName(comment.author)]), anchorPath(thread.root.anchor)];
}

/**
 * What the panel lists besides the words, for `useListFilter`: the threads under the filter (Open, New, All) of a kind
 * chosen, if any is. None while it lists every thread of every kind, so a blank filter keeps the very list.
 */
export function commentsListFilter(filter: CommentsFilter, kinds: ReadonlySet<ThreadKind>, newIds: NewThreads): ((thread: FileThread) => boolean) | undefined {
  if (filter === 'all' && kinds.size === 0) return undefined;
  return (thread) => isListedUnder(thread, filter, newIds) && (kinds.size === 0 || kinds.has(threadKindOf(thread)));
}

/** While searching, what a card says in place of its first words: who wrote the comment that matched, and its text from near the match. */
export interface MatchExcerpt {
  author: string;
  text: string;
}

/** How much of the text before the first match the excerpt keeps, so the match reads in its sentence. */
const EXCERPT_LEAD = 24;

/**
 * The comment of a thread the words typed were found in (the one holding most of them, the first of those), as one
 * line of its plain text starting a little before the first word found (cut at a word, "…" before it): a card shows a
 * thread's first words alone, and a match in a reply or further in would show nothing of why the card is listed. None
 * without words, or when they were found only in who said it or the file, which the card shows already.
 */
export function matchExcerpt(thread: Pick<FileThread, 'root' | 'replies'>, query: string): MatchExcerpt | null {
  const words = queryWords(query);
  if (words.length === 0) return null;
  let best: { author: string; text: string; found: number; at: number } | null = null;
  for (const comment of [thread.root, ...thread.replies]) {
    const text = commentText(comment.text).replace(/\s+/g, ' ').trim();
    const { lower, originalIndex } = lowerCasedText(text);
    const positions = words.map((word) => lower.indexOf(word)).filter((at) => at !== -1);
    if (positions.length > (best?.found ?? 0)) best = { author: comment.author, text, found: positions.length, at: originalIndex(Math.min(...positions)) };
  }
  if (!best) return null;
  return { author: best.author, text: excerptFrom(best.text, best.at) };
}

function excerptFrom(text: string, at: number): string {
  if (at <= EXCERPT_LEAD) return text;
  const space = text.indexOf(' ', at - EXCERPT_LEAD);
  const start = space === -1 || space >= at ? at : space + 1;
  return `…${text.slice(start)}`;
}

/** Whether the filter row narrows anything. */
export function isSearching({ query, kinds }: CommentsSearch): boolean {
  return query.trim() !== '' || kinds.size > 0;
}

/**
 * How the panel orders comments: as the code reads (by file, in the order the diff lists files, each file's by line),
 * grouped under their files; or by the latest comment or reply in each thread, newest or oldest first, one list.
 */
export type CommentsOrder = 'code' | 'newest' | 'oldest';

/** The orders, as the sort menu offers them. */
export const COMMENTS_ORDERS: readonly { value: CommentsOrder; label: string }[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'code', label: 'Code order' },
];

/** An order as saved, if this version knows it; else the code's order. */
export function knownCommentsOrder(saved: unknown): CommentsOrder {
  return COMMENTS_ORDERS.find((option) => option.value === saved)?.value ?? 'code';
}

/** The sort button's tooltip: what it does, then the order chosen. */
export function commentsOrderTip(order: CommentsOrder): { tip: string; sub: string } {
  const sub = order === 'code' ? 'By file, then line' : 'By the latest comment or reply';
  return { tip: `Sort: ${COMMENTS_ORDERS.find((option) => option.value === order)!.label}`, sub };
}

/**
 * The threads on lines of code, in the order the panel lists them (`CommentsOrder`); in the same place or at the same
 * moment, as they were started. Its filters keep some (`commentsListFilter`, `commentThreadFilterTexts`).
 */
export function commentsPanelThreads(threads: readonly ReviewThread[], order: CommentsOrder = 'code'): FileThread[] {
  const listed = threads.filter(isFileThread);
  if (order === 'code') return listed.sort((a, b) => comparePaths(pathOf(a), pathOf(b)) || compareAnchors(a.root.anchor, b.root.anchor) || a.root.id - b.root.id);
  const latest = new Map(listed.map((thread) => [thread.root.id, latestActivity(thread)]));
  const direction = order === 'newest' ? -1 : 1;
  return listed.sort((a, b) => direction * (latest.get(a.root.id)! - latest.get(b.root.id)!) || a.root.id - b.root.id);
}

/** When a thread last moved: its latest comment or reply, as a time to compare. */
function latestActivity(thread: FileThread): number {
  return Math.max(...[thread.root, ...thread.replies].map((comment) => Date.parse(comment.date)));
}

function pathOf(thread: FileThread): string {
  return anchorPath(thread.root.anchor);
}

/** A file's comments in the code order, under its name and folder. */
export interface CommentsFileGroup {
  path: string;
  file: string;
  /** Where the file is, without the slashes around it: "src/client"; empty at the root. */
  folder: string;
  threads: FileThread[];
}

/**
 * The comments listed, under their files, in the code order: each file named once, not on every comment. None in a
 * time order, where comments of one file are apart.
 */
export function commentsByFile(listed: readonly FileThread[], order: CommentsOrder): CommentsFileGroup[] | null {
  if (order !== 'code') return null;
  const groups: CommentsFileGroup[] = [];
  for (const thread of listed) {
    const path = pathOf(thread);
    const last = groups.at(-1);
    if (last?.path === path) {
      last.threads.push(thread);
      continue;
    }
    const { folder, file } = locationText(thread.root.anchor);
    groups.push({ path, file, folder: folder.replace(/^\/+|\/+$/g, ''), threads: [thread] });
  }
  return groups;
}

/** How many threads on files (their lines, their images) each filter lists. */
export function commentsPanelCounts(threads: readonly ReviewThread[], newIds: NewThreads = undefined): Record<CommentsFilter, number> {
  const onFiles = threads.filter(isFileThread);
  return {
    open: onFiles.filter((thread) => thread.state.kind === 'open').length,
    new: onFiles.filter((thread) => isListedUnder(thread, 'new', newIds)).length,
    all: onFiles.length,
  };
}

/** How many threads of each kind the filter lists, for the kind chips. */
export function threadKindCounts(threads: readonly ReviewThread[], filter: CommentsFilter, newIds: NewThreads = undefined): Record<ThreadKind, number> {
  const counts: Record<ThreadKind, number> = { changeRequest: 0, question: 0, comment: 0 };
  for (const thread of threads) if (isFileThread(thread) && isListedUnder(thread, filter, newIds)) counts[threadKindOf(thread)] += 1;
  return counts;
}

/** A choice of the panel's filter: its label with how many it lists, and what it lists in its tooltip. */
export interface CommentsFilterChoice {
  value: CommentsFilter;
  label: string;
  title: string;
}

/** Open, New and All; New only for a user back after a review of theirs, the only one it means something to. */
export function commentsFilterChoices(counts: Record<CommentsFilter, number>, newIds: NewThreads): CommentsFilterChoice[] {
  return [
    { value: 'open', label: `Open ${counts.open}`, title: 'Change requests to apply or discard, and questions to answer' },
    ...(newIds ? [{ value: 'new' as const, label: `New ${counts.new}`, title: 'Applied, answered, discarded or said by others since your last review' }] : []),
    { value: 'all', label: `All ${counts.all}`, title: 'Every comment on the changes' },
  ];
}

/** What a kind chip is called, how many it finds in its tooltip. */
export function threadKindChipLabel(kind: ThreadKind, count: number): string {
  const names: Record<ThreadKind, string> = { changeRequest: 'Change requests', question: 'Questions', comment: 'Comments' };
  return `${names[kind]} (${count})`;
}

/**
 * The panel opens on what's new to a reviewer back for another round, when anything is; else on what's still open,
 * when anything is; else on everything said.
 */
export function initialCommentsFilter(threads: readonly ReviewThread[], newIds: NewThreads = undefined): CommentsFilter {
  const counts = commentsPanelCounts(threads, newIds);
  if (counts.new > 0) return 'new';
  return counts.open > 0 ? 'open' : 'all';
}

/** What the panel says when its filter lists nothing. */
export function emptyCommentsText(filter: CommentsFilter, counts: Record<CommentsFilter, number>): { title: string; description?: string } {
  if (counts.all === 0) return NO_COMMENTS_YET;
  if (filter === 'new') return { title: 'Nothing new since your last review' };
  return filter === 'open' ? { title: 'Nothing left to answer', description: 'Every change request is applied or discarded, and every question answered.' } : NO_COMMENTS_YET;
}

/**
 * The comment after or before the one gone to (`direction` 1 or -1), in the order the panel lists them (`listed`,
 * across files); none past either end. One that left the list (settled while Open lists) goes on from where it sat in
 * every comment's order (`all`); from none, the first or the last.
 */
export function steppedThread(listed: readonly FileThread[], all: readonly FileThread[], currentId: number | undefined, direction: 1 | -1): FileThread | null {
  const index = listed.findIndex((thread) => thread.root.id === currentId);
  if (index !== -1) return listed[index + direction] ?? null;
  const at = all.findIndex((thread) => thread.root.id === currentId);
  if (at === -1) return (direction === 1 ? listed[0] : listed.at(-1)) ?? null;
  const shown = new Set(listed.map((thread) => thread.root.id));
  const onward = direction === 1 ? all.slice(at + 1) : all.slice(0, at).reverse();
  return onward.find((thread) => shown.has(thread.root.id)) ?? null;
}

/**
 * The filter the panel shows: the one picked, else the one it opened on (`initialCommentsFilter`, at the first read),
 * kept as threads settle: Open stays Open, "Nothing left to answer", once the last is answered.
 */
export function shownCommentsFilter(picked: CommentsFilter | null, openedOn: CommentsFilter | null): CommentsFilter {
  return picked ?? openedOn ?? 'all';
}

/** The files whose comments are folded under their names, by path; every file starts unfolded. */
export type FoldedFiles = ReadonlySet<string>;

export const NO_FOLDED_FILES: FoldedFiles = new Set();

/** A file's name clicked: its comments folded, or unfolded again. */
export function toggledFold(folded: FoldedFiles, path: string): FoldedFiles {
  const next = new Set(folded);
  if (!next.delete(path)) next.add(path);
  return next;
}

/**
 * A comment gone to (a click, the arrows, N) is never hidden: the file it's grouped under (`commentsByFile`) unfolds.
 * The same set when it was open.
 */
export function unfoldedFor(folded: FoldedFiles, thread: FileThread): FoldedFiles {
  const path = pathOf(thread);
  if (!folded.has(path)) return folded;
  const next = new Set(folded);
  next.delete(path);
  return next;
}

/**
 * The files shown folded: none while searching, so a match in a folded file shows its row and why it's listed; the
 * folds come back as the search is cleared.
 */
export function shownFolds(folded: FoldedFiles, search: CommentsSearch): FoldedFiles {
  return isSearching(search) ? NO_FOLDED_FILES : folded;
}

/** The sort menu's entry folding or unfolding every file at once, and what it leaves folded. */
export interface FoldAllEntry {
  label: 'Collapse all' | 'Expand all';
  collapses: boolean;
  folded: FoldedFiles;
}

/**
 * "Collapse all" while any file listed is open (keeping the folds of files the filter hides now), else "Expand all".
 * None in a time order, which has no files to fold.
 */
export function foldAllEntry(groups: readonly CommentsFileGroup[] | null, folded: FoldedFiles): FoldAllEntry | null {
  if (!groups || groups.length === 0) return null;
  const anyOpen = groups.some((group) => !folded.has(group.path));
  return anyOpen ? { label: 'Collapse all', collapses: true, folded: new Set([...folded, ...groups.map((group) => group.path)]) } : { label: 'Expand all', collapses: false, folded: NO_FOLDED_FILES };
}

/**
 * Where the comment gone to is among those listed ("2 of 9"), or how many there are while none is; grouped by file,
 * in how many files too ("2 of 9 · 3 files").
 */
export function commentPosition(listed: readonly FileThread[], currentId: number | undefined, groups: readonly CommentsFileGroup[] | null = null): string {
  const index = listed.findIndex((thread) => thread.root.id === currentId);
  const position = index === -1 ? pluralize(listed.length, 'comment') : `${index + 1} of ${listed.length}`;
  return groups ? `${position} · ${pluralize(groups.length, 'file')}` : position;
}

/** Narrower than this, a diff's lines read as a strip of code: the Comments panel gives the room back. */
export const MIN_READABLE_DIFF_WIDTH = 480;

/**
 * Whether a review's Comments panel starts hidden as its changes first show: with no comments on its code it would
 * only say so, beside a diff it narrows; and where the code beside it would be narrower than `MIN_READABLE_DIFF_WIDTH`
 * (unified, a window of about 1000 px; side by side, each side, a window of about 1850 px), the markers on lines still
 * saying where comments are. Decided once, as the changes first show: a first comment, a window widened or the
 * layout switched doesn't open it. The user's own choice (`DetailsToggleButton`) is kept for the next review.
 */
export function commentsPanelStartsHidden({ codeThreads, diffWidth, layout }: { codeThreads: number; diffWidth: number; layout: DiffLayout }): boolean {
  const codeWidth = layout === 'split' ? diffWidth / 2 : diffWidth;
  return codeThreads === 0 || codeWidth < MIN_READABLE_DIFF_WIDTH;
}

/** The width a review's diff has beside its list of files and the Comments panel. */
export function diffWidthBesidePanel({ tabWidth, filesWidth, panelWidth }: { tabWidth: number; filesWidth: number; panelWidth: number }): number {
  return tabWidth - filesWidth - panelWidth;
}

/**
 * Threads in the order the code shows them: by the line their card is under (a range's last), then the longer range
 * first, as its outline starts above. An image's are in the order they were written: the caller's last tie-break, by
 * id.
 */
function compareAnchors(a: FileAnchor, b: FileAnchor): number {
  return a.kind === 'line' && b.kind === 'line' ? compareLines(a, b) : 0;
}

function compareLines(a: LineRange, b: LineRange): number {
  return a.lastLine - b.lastLine || a.firstLine - b.firstLine;
}

/** A review whose files nobody commented on: what to comment on, as text files and images both take comments. */
const NO_COMMENTS_YET = { title: 'No comments on the changes yet', description: 'Comment on lines of a file, a point or an area of an image, or a point or a part of a 3D model.' };
