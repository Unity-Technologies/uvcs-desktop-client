// What a search of a diff's files reads (docs/features/find-in-files.md "What it reads"), decided before any `cm`
// command from what `cm diff` already told of each file: only text files, only the versions asked, each revision once.

import type { DiffEntry } from '@shared/domain/diff';
import type { MatchSide } from '@shared/domain/findInFiles';
import type { RevisionRef } from '@shared/domain/revision';

/** One version of a file a search reads, and where its matches are told: of a diff, or of the pending changes. */
export interface SearchedVersion {
  /** The file's path in its list, which its matches are told under. */
  path: string;
  /** The side its matches are told on: a version that is both sides (a move alone) is told as the one after. */
  side: MatchSide;
  /**
   * The file is only in this version: added (after) or deleted (before), so every line of it is, as the diff paints
   * the whole file green or red.
   */
  onlyVersion?: true;
  /** Its two sides are this one version (a move alone, a change of its permissions alone): every line is in both. */
  bothSides?: true;
  /**
   * Whether it holds text is known only once read (a workspace's file): one that turns out binary or too large to
   * diff is passed over, as the diff shows it, never counted as unread.
   */
  textUnknown?: true;
}

/** One revision of a diff's file a search reads. */
export interface SearchedRevision extends SearchedVersion {
  /**
   * Where the workspace's disk may hold this revision: the path the file had on that side (a moved file's old one
   * before).
   */
  diskPath: string;
  revision: RevisionRef;
}

/**
 * The revisions a search of `entries` reads, in the entries' order, the version before first. Only text files: `cm
 * diff` tells binaries, folders, links and xlinks apart (`DiffEntry.itemType`), which hold no lines to find. Both
 * versions, where the file has them (an added file has no version before): a line is marked removed, added or in both
 * only by comparing them, and Before and After filter the results (`linesShown`), they don't narrow the search. A
 * file whose two sides are one revision (a move alone, a change of its permissions alone) is read once, its lines in
 * both (`bothSides`).
 */
export function searchPlan(entries: readonly DiffEntry[], fileTypes: readonly string[]): SearchedRevision[] {
  return entries.filter((entry) => entry.itemType === 'file' && hasFileType(entry.path, fileTypes)).flatMap(revisionsOf);
}

function revisionsOf(entry: DiffEntry): SearchedRevision[] {
  const before = entry.status !== 'added' && entry.baseRevisionId > 0 ? entry.baseRevisionId : null;
  const after = entry.status !== 'deleted' && entry.revisionId > 0 ? entry.revisionId : null;
  const read: SearchedRevision[] = [];
  const onlyVersion = before === null || after === null ? ({ onlyVersion: true } as const) : {};
  const sameRevision = before === after ? ({ bothSides: true } as const) : {};
  if (before !== null && before !== after) {
    read.push({ path: entry.path, diskPath: entry.oldPath ?? entry.path, revision: { revisionId: before, repository: entry.repository }, side: 'before', ...onlyVersion });
  }
  if (after !== null) read.push({ path: entry.path, diskPath: entry.path, revision: { revisionId: after, repository: entry.repository }, side: 'after', ...onlyVersion, ...sameRevision });
  return read;
}

/**
 * The file types a person typed, as the endings of names: `.cs, html *.ts` is `.cs`, `.html` and `.ts`, in lower
 * case. Commas, semicolons and spaces part them; a leading `*` goes, and a missing dot is added. Empty for every file.
 */
export function fileTypesOf(typed: string): string[] {
  const types = typed
    .split(/[\s,;]+/)
    .map((type) => type.replace(/^\*/, '').toLowerCase())
    .filter((type) => type !== '' && type !== '.')
    .map((type) => (type.startsWith('.') ? type : `.${type}`));
  return [...new Set(types)];
}

/** Whether the file's name ends with one of the types, in any case; any file when there are none. */
export function hasFileType(path: string, fileTypes: readonly string[]): boolean {
  if (fileTypes.length === 0) return true;
  const name = path.toLowerCase();
  return fileTypes.some((type) => name.endsWith(type));
}
