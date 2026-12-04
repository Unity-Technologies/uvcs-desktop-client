import type { FileNotUpdated } from '@shared/domain/filesNotUpdated';
import type { CmClient } from '../cm/CmClient';
import { CmError } from '../cm/CmError';
import { readFilesNotUpdated } from '../cm/filesNotUpdated';
import type { ProgressingCommand } from '../cm/updateArgs';
import type { OperationContext } from '../operations/OperationTracker';

/**
 * Runs a command that writes the workspace's files (an update, a switch) in it as a process, reporting its progress.
 * One that failed only to write some files moved the workspace all the same: those files come back, for the user to
 * try again, and anything else fails as usual. A command stopped by `signal` fails, whatever it printed.
 */
export async function runUpdating(
  cm: CmClient,
  workspacePath: string,
  { args, readProgress }: ProgressingCommand,
  { signal, progressOf }: Pick<OperationContext, 'progressOf'> & { signal?: AbortSignal },
): Promise<FileNotUpdated[]> {
  try {
    await cm.execute(args, { cwd: workspacePath, signal, onOutputLine: progressOf(readProgress) });
    return [];
  } catch (error) {
    const notUpdated = error instanceof CmError && !signal?.aborted ? readFilesNotUpdated(error.command.output, workspacePath) : null;
    if (!notUpdated) throw error;
    return notUpdated;
  }
}
