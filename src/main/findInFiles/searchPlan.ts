// What a search of a diff's files reads (docs/features/find-in-files.md "What it reads"), decided before any `cm`
// command from what `cm diff` already told of each file: only text files, only the versions asked, each revision once.

import type { DiffEntry } from '@shared/domain/diff';
import type { MatchSide, SearchedSides } from '@shared/domain/findInFiles';
import type { RevisionRef } from '@shared/domain/revision';

/** One revision a search reads, and where its matches are told. */
export interface SearchedRevision {
  /** The file's path in the diff, which its matches are told under. */
  path: string;
  /** Where the workspace's disk may hold this revision: the path the file had on that side (a moved file's old one before). */
  diskPath: string;
  revision: RevisionRef;
  /** The side its matches are told on: a revision on both sides (a move alone) is told as the one after. */
  side: MatchSide;
  /**
   * The file is only in this version: added (after) or deleted (before), so every line of it is, as the diff paints
   * the whole file green or red.
   */
  onlyVersion?: true;
}

/**
 * The revisions a search of `entries` reads, in the entries' order, the version before first. Only text files: `cm
 * diff` tells binaries, folders, links and xlinks apart (`DiffEntry.itemType`), which hold no lines to find. Only the
 * sides asked, where the file is (an added file has no version before). A file whose two sides are one revision (a
 * move alone, a change of its permissions alone) is read once, and its matches told on the side after: the text is
 * the same, so telling both would list each line twice.
 */
export function searchPlan(entries: readonly DiffEntry[], sides: SearchedSides, fileTypes: readonly string[]): SearchedRevision[] {
  return entries.filter((entry) => entry.itemType === 'file' && hasFileType(entry.path, fileTypes)).flatMap((entry) => revisionsOf(entry, sides));
}

function revisionsOf(entry: DiffEntry, sides: SearchedSides): SearchedRevision[] {
  const before = entry.status !== 'added' && entry.baseRevisionId > 0 ? entry.baseRevisionId : null;
  const after = entry.status !== 'deleted' && entry.revisionId > 0 ? entry.revisionId : null;
  const read: SearchedRevision[] = [];
  const onlyVersion = before === null || after === null ? ({ onlyVersion: true } as const) : {};
  if (before !== null && sides !== 'after' && !(before === after && sides === 'both')) {
    read.push({ path: entry.path, diskPath: entry.oldPath ?? entry.path, revision: { revisionId: before, repository: entry.repository }, side: 'before', ...onlyVersion });
  }
  if (after !== null && sides !== 'before') read.push({ path: entry.path, diskPath: entry.path, revision: { revisionId: after, repository: entry.repository }, side: 'after', ...onlyVersion });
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
function hasFileType(path: string, fileTypes: readonly string[]): boolean {
  if (fileTypes.length === 0) return true;
  const name = path.toLowerCase();
  return fileTypes.some((type) => name.endsWith(type));
}
