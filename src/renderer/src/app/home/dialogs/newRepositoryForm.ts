import { nameWithProject } from '@shared/domain/organizations';
import { defaultWorkspacePath, isRepositoryNameTaken, isWorkspaceNameTaken, suggestWorkspaceName } from '../workspaceNaming';

interface NewRepositoryForm {
  /** As typed. */
  name: string;
  /** The project picked; none yet, or on a server without projects. */
  project: string | null;
  /** The server's projects: a Unity organization's, none elsewhere. */
  projects: readonly string[];
  /** The names of the server's repositories, projects included (`Racing/Game`). */
  takenNames: readonly string[];
}

/**
 * What the New repository dialog creates: in a Unity organization, the repository named after the project picked
 * (`Racing/Game`), which it can't create until one is; elsewhere, the name as typed.
 */
export function newRepositoryOf({ name, project, projects, takenNames }: NewRepositoryForm) {
  const trimmed = name.trim();
  const asksProject = projects.length > 0;
  const fullName = nameWithProject(trimmed, asksProject ? project : null);
  return {
    asksProject,
    fullName,
    needsProject: asksProject && project === null,
    nameTaken: trimmed !== '' && isRepositoryNameTaken(fullName, takenNames),
  };
}

/**
 * The project the dialog creates in: the one picked (none picked yet is `undefined`; a server changed starts over),
 * else the one the list shows when the server has it, else none, for the user to pick.
 */
export function formProject(picked: string | null | undefined, shown: string | null | undefined, projects: readonly string[]): string | null {
  if (picked !== undefined) return picked;
  return shown && projects.includes(shown) ? shown : null;
}

interface NewRepositoryWorkspaceInput {
  /** The repository's name, as typed. */
  repositoryName: string;
  /** What the user typed in the workspace name field; undefined until they type. */
  typedName: string | undefined;
  workspaceNames: readonly string[];
  /** A folder the user chose or typed for the workspace. */
  chosenPath: string | undefined;
  /** The folder new workspaces go in. */
  root: string | undefined;
}

/**
 * The workspace the New repository dialog creates with the repository: named after it (a free name, as the New
 * workspace dialog suggests one) until the user types another, in a folder of that name in the workspaces' folder
 * until they choose one.
 */
export function newRepositoryWorkspace({ repositoryName, typedName, workspaceNames, chosenPath, root }: NewRepositoryWorkspaceInput) {
  const repository = repositoryName.trim();
  const name = typedName ?? (repository ? suggestWorkspaceName(repository, workspaceNames) : '');
  const path = chosenPath ?? (name.trim() ? defaultWorkspacePath(root, name.trim()) : '');
  const nameTaken = isWorkspaceNameTaken(name, workspaceNames);
  /** It can be created: named, free, and with a folder. */
  const ready = Boolean(name.trim() && path && !nameTaken);
  return { name, nameTaken, path, ready };
}
