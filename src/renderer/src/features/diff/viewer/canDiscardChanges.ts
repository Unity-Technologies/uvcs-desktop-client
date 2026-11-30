import type { ContentSource, FileContent } from '@shared/domain/content';
import { workspacePathOf, type Place } from '@shared/domain/place';
import type { WorkspaceFile } from './canEditInPlace';

/**
 * Changes can be discarded only from a workspace file compared with its own past: the loaded revision or the copy
 * taken when it was reviewed. Diffs of history, merges and conflicts compare other versions and stay read-only; an
 * added file has nothing to go back to (undo or delete it instead), nor has one whose loaded revision was purged
 * (`read`: its content as read): going back to its text, which isn't there, would empty the file.
 */
export function canDiscardChanges(original: ContentSource, modified: ContentSource, read: Pick<FileContent, 'purged'>): modified is { kind: 'workspaceFile'; path: string } {
  if (modified.kind !== 'workspaceFile' || read.purged) return false;
  // A file moved on disk shows against the revision loaded at its old path (`of` names the file): its own past too.
  if (original.kind === 'workspaceBase') return (original.of ?? original.path) === modified.path;
  return original.kind === 'reviewSnapshot' && original.path === modified.path;
}

/** The workspace file a diff discards changes from (`canDiscardChanges`), or none; none in a place with no workspace. */
export function discardedFileIn(place: Place, original: ContentSource, modified: ContentSource, read: Pick<FileContent, 'purged'>): WorkspaceFile | null {
  const workspacePath = workspacePathOf(place);
  return workspacePath !== null && canDiscardChanges(original, modified, read) ? { workspacePath, path: modified.path } : null;
}
