import type { CreatePartialWorkspaceRequest } from '@shared/api/workspaces';
import { api } from '../../../api/client';
import { queryKeys } from '../../../api/queryKeys';
import { runOperation } from '../../operations/runOperation';
import { queryClient } from '../../queryClient';

/**
 * Creates a partial workspace with the folders and files the user picked, downloading them as one operation with its
 * progress card and Cancel, then opens it. Nothing opens before: if the download fails or is stopped, main deletes the
 * workspace (`createPartial`) and the operation tells the user, so the New workspace dialog stays open to try again.
 * Nothing in a window shows the workspace yet, so the operation refreshes no view; the workspace list learns of it.
 * Resolves to whether it was created.
 */
export async function createPartialWorkspace(request: CreatePartialWorkspaceRequest, open: (workspacePath: string) => void): Promise<boolean> {
  const created = await runOperation({
    title: 'Creating workspace',
    workspacePath: request.path,
    run: (operationId) => api.workspaces.createPartial(request, operationId),
    success: () => ({ title: 'Workspace has the folders you picked' }),
    affects: () => false,
  });
  if (!created) return false;
  void queryClient.invalidateQueries({ queryKey: queryKeys.workspaces });
  open(created.path);
  return true;
}
