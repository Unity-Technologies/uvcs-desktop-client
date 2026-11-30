import type { FileNotUpdated } from '@shared/domain/filesNotUpdated';
import type { WorkspaceKind } from '@shared/domain/workspace';
import type { CmClient } from '../cm/CmClient';
import { switchCommand } from '../cm/updateArgs';
import type { OperationContext } from '../operations/OperationTracker';
import { runUpdating } from './runUpdating';

/**
 * `cm switch` (`cm partial switch` in a partial workspace) as a process that reports its progress. `context.signal`
 * stops it: a flow passes a signal that never aborts once stopping would leave its changes halfway. Resolves to the
 * files it couldn't write: it switched all the same.
 */
export function runSwitch(cm: CmClient, workspacePath: string, targetSpec: string, kind: WorkspaceKind, context: OperationContext): Promise<FileNotUpdated[]> {
  return runUpdating(cm, workspacePath, switchCommand(targetSpec, kind), context);
}
