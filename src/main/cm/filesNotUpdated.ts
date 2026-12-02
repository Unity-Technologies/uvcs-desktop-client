import type { FileNotUpdated, NotUpdatedReason } from '@shared/domain/filesNotUpdated';
import { isSameOrInside } from '../files/pathContainment';
import { withForwardSlashes } from '../files/workspacePaths';
import { PrintedWorkspacePaths } from './printedWorkspacePaths';

/** `cm update` and `cm switch` list each file they couldn't write at the end, on stderr. */
const UPDATE_ERROR = /^Error updating '(.+?)': (.*)$/;
/** `cm partial update` skips a file changed locally, named relative to the workspace. */
const CHANGED_HERE = /^The item won't be downloaded because it is already changed .*?: '(.+?)'\./;
/**
 * `cm partial update` prints the OS's message alone, the file's absolute path quoted inside it. Only the messages of a
 * file that couldn't be written: any other line quoting a path (a conflict, a progress line) isn't one.
 */
const OS_WRITE_ERROR = /^(?:The process cannot access the file|Access to the path) '([^']+)'/;
/** A refusal of the whole command (a file locked before it starts, a private file in a folder's way). */
const WHOLE_COMMAND_ERROR = /^Error:/;
const IN_USE = /being used by another process/i;

/**
 * The files a failed `cm update`, `cm switch` or `cm partial update` left as they were, read from its `output`. The
 * workspace still moved: `cm` updates the rest and fails only at the end, so a plain update later brings them. Null
 * when anything else failed, or no file is named. The words are `cm`'s English ones: in another language the failure
 * shows as it always did.
 */
export function readFilesNotUpdated(output: string, workspacePath: string, platform: NodeJS.Platform = process.platform): FileNotUpdated[] | null {
  const printed = new PrintedWorkspacePaths(workspacePath, platform);
  const files: FileNotUpdated[] = [];
  for (const line of output.split(/\r\n|\r|\n/).map((text) => text.trim())) {
    if (WHOLE_COMMAND_ERROR.test(line)) return null;
    const file = fileNamedBy(line, workspacePath, printed, platform);
    if (file) files.push(file);
  }
  return files.length > 0 ? uniqueByPath(files) : null;
}

function fileNamedBy(line: string, workspacePath: string, printed: PrintedWorkspacePaths, platform: NodeJS.Platform): FileNotUpdated | undefined {
  const updateError = UPDATE_ERROR.exec(line);
  if (updateError && isSameOrInside(workspacePath, updateError[1], platform)) return notUpdated(printed.relative(updateError[1]), updateError[2], updateError[1]);

  const changedHere = CHANGED_HERE.exec(line);
  if (changedHere) return { path: withForwardSlashes(changedHere[1], platform), reason: 'changedHere', message: 'You changed this file here.' };

  const absolutePath = OS_WRITE_ERROR.exec(line)?.[1];
  if (absolutePath === undefined || !isSameOrInside(workspacePath, absolutePath, platform)) return undefined;
  return notUpdated(printed.relative(absolutePath), line, absolutePath);
}

function notUpdated(path: string, message: string, printedPath: string): FileNotUpdated {
  const reason: NotUpdatedReason = IN_USE.test(message) ? 'inUse' : 'other';
  return { path, reason, message: message.replaceAll(` '${printedPath}'`, '').trim() };
}

/** A switch that prints as it goes names a file twice: once as it fails, once in its summary. */
function uniqueByPath(files: FileNotUpdated[]): FileNotUpdated[] {
  return [...new Map(files.map((file) => [file.path, file])).values()];
}
