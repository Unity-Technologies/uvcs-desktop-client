import type { CreateWorkspaceRequest } from '@shared/api/workspaces';
import { createNewRepository, type CreationFailure } from './createNewRepository';
import { createPartialWorkspace } from './createPartialWorkspace';
import { createWorkspaceAndUpdate } from './createWorkspaceAndUpdate';
import type { WorkspaceRepository } from './newWorkspaceForm';

/** A workspace that downloads the whole branch: standard, or dynamic (`CreateWorkspaceRequest.kind`). */
interface WholeBranchWorkspace {
  name: string;
  path: string;
  repository: WorkspaceRepository;
  kind?: CreateWorkspaceRequest['kind'];
}

/** A partial workspace and what it downloads: only of an existing repository, as a new one has nothing to pick. */
interface PartialWorkspace {
  name: string;
  path: string;
  repository: Extract<WorkspaceRepository, { kind: 'existing' }>;
  kind: 'partial';
  /** The paths picked, from the root of /main: a folder with everything below it. */
  downloads: string[];
}

export type NewWorkspace = WholeBranchWorkspace | PartialWorkspace;

/** `notCreated`: nothing was created, and the operation already told the user why (it failed, or they stopped it). */
export type NewWorkspaceOutcome = { kind: 'opened' } | { kind: 'notCreated' } | CreationFailure;

/**
 * What the New workspace dialog's Create does. In an existing repository: creates the workspace, opens it and
 * downloads its files (`createWorkspaceAndUpdate`), or, for a partial one, creates it with the folders picked and
 * opens it once they're downloaded (`createPartialWorkspace`). With a new repository: creates the repository (unless an
 * earlier try did) and the workspace, and opens it without an update, since it holds nothing yet
 * (`createNewRepository`); standard or dynamic.
 */
export async function createNewWorkspace(workspace: NewWorkspace, open: (workspacePath: string) => void): Promise<NewWorkspaceOutcome> {
  const { name, path } = workspace;
  if (workspace.kind === 'partial') {
    const created = await createPartialWorkspace({ name, path, repository: workspace.repository.spec, downloads: workspace.downloads }, open);
    return created ? { kind: 'opened' } : { kind: 'notCreated' };
  }

  const { repository, kind } = workspace;
  if (repository.kind === 'existing') {
    try {
      await createWorkspaceAndUpdate({ name, path, repository: repository.spec, kind }, open);
      return { kind: 'opened' };
    } catch (error) {
      return { kind: 'failed', title: "Couldn't create the workspace", error };
    }
  }

  const outcome = await createNewRepository({ server: repository.server, name: repository.name, created: repository.created, workspace: { name, path, kind } });
  if (outcome.kind === 'failed') return outcome;
  // Always there: a workspace was asked for.
  open(outcome.workspace!.path);
  return { kind: 'opened' };
}
