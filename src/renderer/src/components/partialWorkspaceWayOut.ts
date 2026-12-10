import { wholeBranchWayOut } from '@shared/domain/wholeBranchWayOut';
import { queryClient } from '../app/queryClient';
import { workspaceInfoQuery } from '../app/workspace/useWorkspace';

/**
 * How the partial workspace at `workspacePath` can do what it refused (`wholeBranchWayOut`), by its selector as last
 * read. A partial workspace is on a branch or a changeset; one not read yet is taken to be on a branch.
 */
export function partialWorkspaceWayOut(workspacePath: string, goal: string): string {
  const selector = queryClient.getQueryData(workspaceInfoQuery(workspacePath).queryKey)?.selector;
  return wholeBranchWayOut(goal, selector?.kind !== 'changeset');
}
