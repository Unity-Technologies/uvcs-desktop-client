import type { ContentSource } from '@shared/domain/content';
import { workspacePathOf, type Place } from '@shared/domain/place';
import { mixesLineBreaks, shownText } from '../../../lib/lineBreaks';
import { ignoresLineEndings, type ComparisonMethod } from './comparisonMethod';
import { hasLineTooLongToEdit } from './longLines';

/**
 * A diff is typed into directly when its modified side is a workspace file shown against its own past (the loaded
 * revision, the reviewed copy, or nothing for an added file). Diffs of history, merges and conflicts show other
 * versions of the file and stay read-only, even when one side is the workspace file.
 */
export function canEditInPlace(original: ContentSource, modified: ContentSource): modified is { kind: 'workspaceFile'; path: string } {
  if (modified.kind !== 'workspaceFile') return false;
  if (original.kind === 'empty') return true;
  // A file moved on disk shows against the revision loaded at its old path (`of` names the file): its own past too.
  if (original.kind === 'workspaceBase') return (original.of ?? original.path) === modified.path;
  return original.kind === 'reviewSnapshot' && original.path === modified.path;
}

/** A file of a workspace, by its path in it. */
export interface WorkspaceFile {
  workspacePath: string;
  path: string;
}

/**
 * The workspace file a diff types into (`canEditInPlace`), or none. A place with no workspace has no file to type into:
 * every version it shows is the repository's.
 */
export function editedFileIn(place: Place, original: ContentSource, modified: ContentSource): WorkspaceFile | null {
  const workspacePath = workspacePathOf(place);
  return workspacePath !== null && canEditInPlace(original, modified) ? { workspacePath, path: modified.path } : null;
}

/** Why a diff that can be edited in place is shown read-only all the same. */
export type ReadOnlyReason = 'lineTooLong' | 'mixedLineBreaks';

/** What a diff shown read-only all the same says, above it, beside Open file. */
export const READ_ONLY_NOTES: Record<ReadOnlyReason, string> = {
  lineTooLong: 'A line of this file is too long to edit here.',
  mixedLineBreaks: 'This file mixes CRLF and LF line endings. To edit it here, choose a comparison method that ignores EOLs.',
};

interface TypedTexts {
  original: string;
  /** The modified text as read, not as typed: the editor never turns off in the middle of an edit. */
  modified: string;
}

/**
 * Why a diff that can be edited in place isn't typed into, or null when it is:
 * - a side has a line too long to type into (`hasLineTooLongToEdit`), where Pierre's editor froze the window at the
 *   first keystroke (a minified file of 2 MB);
 * - the file's lines end in different ways (CRLF and LF, as shown: `shownText`) under a method that counts line
 *   endings. Pierre's editor keeps one line break, the file's first, and its diff reads every line with it
 *   (`DiffModel.startEditSession`): every line ending with another one showed as changed, though nothing changed on
 *   disk. Comparing such a file with line endings ignored, behind the method shown, was tried and dropped: a change of
 *   line endings, what the method is there to show, went missing from the diff and its notes. With unsaved edits the
 *   file stays typed into whatever the method: the edits are never taken away.
 */
export function readOnlyReason({ original, modified }: TypedTexts, method: ComparisonMethod, unsaved: boolean): ReadOnlyReason | null {
  if (hasLineTooLongToEdit([original, modified])) return 'lineTooLong';
  if (!unsaved && !ignoresLineEndings(method) && mixesLineBreaks(shownText(modified))) return 'mixedLineBreaks';
  return null;
}
