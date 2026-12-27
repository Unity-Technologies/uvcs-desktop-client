import type { PartialRule, WorkspaceKind } from '@shared/domain/workspace';
import { api } from '../../api/client';
import { refuseWhileBusy, runOperation } from '../../app/operations/runOperation';
import { isAffectedByCheckinOrUpdate } from '../../app/refresh/refreshScopes';

/**
 * Starts making a workspace download and remove what the user chose, with one `cm partial configure`; a standard
 * workspace becomes partial with it, and its toast says so. It counts as an update: it changes the files on disk, so it
 * blocks other updates and switches of the workspace while it runs, and refreshes what one refreshes. Returns null,
 * having told the user, when another operation already blocks the workspace, so the dialog keeps the user's picks;
 * otherwise the operation, which shows its progress, outcome and errors itself.
 */
export function applyDownloads(workspacePath: string, rules: PartialRule[], kind: WorkspaceKind | undefined): Promise<unknown> | null {
  if (refuseWhileBusy(workspacePath)) return null;
  return runOperation({
    title: 'Changing what is downloaded',
    workspacePath,
    kind: 'update',
    affects: isAffectedByCheckinOrUpdate,
    run: (operationId) => api.workspaces.configurePartial(workspacePath, rules, operationId),
    success: () => ({ title: kind === 'standard' ? 'This is now a partial workspace' : 'Downloads updated' }),
  });
}
