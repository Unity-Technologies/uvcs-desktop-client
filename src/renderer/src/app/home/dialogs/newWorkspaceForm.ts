import type { RepositorySummary } from '@shared/domain/repository';
import type { WorkspaceKind } from '@shared/domain/workspace';
import type { OptionCard } from '../../../ui/OptionCards';
import type { NewWorkspace } from './createNewWorkspace';

/** What the dialog reads of a repository: its name and spec (a server's listed one, or one explored without a workspace). */
export type NamedRepository = Pick<RepositorySummary, 'name' | 'spec'>;
import { lastSegment } from '../../../lib/paths';
import { splitRepositorySpec } from '../../../lib/servers';
import { defaultWorkspacePath, isWorkspaceNameTaken, repositoryNamed, repositoryNamedButForCase, suggestWorkspaceName } from '../workspaceNaming';

/** What "Learn more" next to the dynamic choice opens: Unity's page on dynamic workspaces. */
export const DYNAMIC_WORKSPACES_URL = 'https://docs.unity.com/en-us/unity-version-control/dynamic-workspaces';

/**
 * The kind after the user ticks or clears one kind's checkbox: ticking one chooses it (dynamic and partial exclude each
 * other), clearing the chosen one goes back to standard, and clearing one not chosen changes nothing.
 */
export function toggledKind(current: WorkspaceKind, kind: Exclude<WorkspaceKind, 'standard'>, checked: boolean): WorkspaceKind {
  if (checked) return kind;
  return current === kind ? 'standard' : current;
}

/** What the workspace downloads: the whole branch (a standard or dynamic workspace), or only the folders the user picks (partial). */
export type DownloadChoice = 'branch' | 'folders';

/**
 * The kind after the user chooses what to download: only some folders makes it partial; the whole branch makes a
 * partial choice standard and keeps a dynamic one, which downloads the whole branch too.
 */
export function kindForDownloads(current: WorkspaceKind, choice: DownloadChoice): WorkspaceKind {
  if (choice === 'folders') return 'partial';
  return current === 'partial' ? 'standard' : current;
}

/**
 * The "What to download" cards, saying when to choose each: they tell new users what the official client told them by
 * shipping a separate app for partial workspaces. The folders card names the kind, which the workspace's chip shows
 * later. Each line says only what `cm` holds to: a partial workspace can't merge (`cm merge` asks to convert it to
 * standard first) and doesn't switch to labels or shelves.
 */
export function downloadCards(form: Pick<NewWorkspaceForm, 'partialAllowed'>): OptionCard<DownloadChoice>[] {
  return [
    { value: 'branch', title: 'The whole branch', description: 'Every file on the branch. Switch and merge freely.' },
    {
      value: 'folders',
      title: 'Only the folders I pick',
      description: form.partialAllowed
        ? 'A partial workspace: less to download, and you can update files one at a time. It can’t merge or switch to labels and shelves. Pick the folders next.'
        : 'Not for a new repository: it has nothing to pick yet.',
      disabled: !form.partialAllowed,
    },
  ];
}

/**
 * What the folded "What to download" line says is chosen, so a folded choice still shows: most people take the whole
 * branch and never open it; the rest see their choice without opening it again.
 */
export function downloadSummary(form: Pick<NewWorkspaceForm, 'partial' | 'dynamic'>): string {
  if (form.partial) return 'only the folders I pick';
  return form.dynamic ? 'the whole branch, dynamic' : 'the whole branch';
}

/** The repository a new workspace works with, as the dialog's Repository field resolves it. */
export type WorkspaceRepository =
  | { kind: 'existing'; spec: string }
  /** `created` is the spec of the repository an earlier try made before its workspace failed: only the workspace is left. */
  | { kind: 'new'; server: string; name: string; created?: string };

/** What the New workspace dialog holds: what the user chose and typed, and what it read. */
export interface NewWorkspaceFormInput {
  server: string;
  /** The Repository field as typed or picked from its suggestions. */
  repositoryName: string;
  /** The repositories on `server`; undefined until read. */
  repositories: readonly NamedRepository[] | undefined;
  /** Reading the repositories on `server` failed. */
  repositoriesFailed: boolean;
  /** The spec of the repository an earlier try made before its workspace failed. */
  created: string | undefined;
  /** What the user typed in the workspace name field; undefined until they type. */
  typedName: string | undefined;
  /** A folder the dialog was opened with: the workspace goes there, named after it. */
  initialPath: string | undefined;
  workspaceNames: readonly string[];
  /** A folder the user chose or typed for the workspace. */
  chosenPath: string | undefined;
  /** The folder new workspaces go in. */
  root: string | undefined;
  /** This computer can create dynamic workspaces (`api.workspaces.canCreateDynamic`); false until told. */
  dynamicAvailable: boolean;
  /** The kind the user chose with the dialog's download cards and dynamic checkbox. */
  kindChosen: WorkspaceKind;
  creating: boolean;
}

/** What the New workspace dialog shows and allows. */
export interface NewWorkspaceForm {
  /** Undefined until the Repository field names one that can be used. */
  repository: WorkspaceRepository | undefined;
  /** Whether the server's repositories, which the Repository field suggests, are being read, couldn't be, or are. */
  repositoryList: 'loading' | 'failed' | 'ready';
  /** The name typed is none of the server's repositories: one is created with the workspace. */
  createsRepository: boolean;
  /** What the Repository field notes under it: a repository will be created, or one is named like it but for case. */
  repositoryNote: { kind: 'creates' } | { kind: 'differsByCase'; existingName: string } | undefined;
  /** An earlier try made the repository: the server and repository can no longer change. */
  repositoryLocked: boolean;
  workspaceName: string;
  workspaceNameTaken: boolean;
  path: string;
  /** Whether the dialog offers to make the workspace dynamic: only where this computer can mount one. */
  offersDynamic: boolean;
  /** The workspace is created dynamic: chosen, and offered. */
  dynamic: boolean;
  /** The dynamic checkbox can't be ticked: only the folders picked are downloaded, and a dynamic workspace has the whole branch. */
  dynamicDisabled: boolean;
  /**
   * Whether "Only the folders I pick" can be chosen: not for a repository the dialog creates, which has nothing to pick
   * from. It can be while no repository is named yet, so the choice reads the same from the start.
   */
  partialAllowed: boolean;
  /** The workspace is created partial, with only the folders the user picks downloaded: chosen, and allowed. */
  partial: boolean;
  /**
   * The primary button goes on to the page where the user picks the folders (`firstPageButton`): a partial workspace
   * of an existing repository. Nothing is created until that page's Create workspace.
   */
  picksFolders: boolean;
  /** The repository whose folders the folder page lists: the existing one named, none for a new one or none yet. */
  folderRepository: string | undefined;
  /** The download card selected. */
  downloads: DownloadChoice;
  /** The kind the workspace is created as: the one chosen if offered, else standard. */
  kind: WorkspaceKind;
  /** The primary button can be clicked: to create the workspace, or to go on and pick its folders. */
  canCreate: boolean;
  /**
   * Cancel and Esc close the dialog: not while it creates, as closing wouldn't stop what's being created and the
   * workspace would open anyway. A partial workspace's download is stopped with its progress card's Cancel instead.
   */
  canClose: boolean;
}

export function newWorkspaceFormOf(input: NewWorkspaceFormInput): NewWorkspaceForm {
  const repository = repositoryOf(input);
  const workspaceName = workspaceNameShown(input);
  const workspaceNameTaken = isWorkspaceNameTaken(workspaceName, input.workspaceNames);
  const path = input.chosenPath ?? defaultWorkspacePath(input.root, workspaceName);
  const createsRepository = repository?.kind === 'new' && !repository.created;
  const partialAllowed = repository?.kind !== 'new';
  const partial = partialAllowed && input.kindChosen === 'partial';
  const dynamic = input.dynamicAvailable && input.kindChosen === 'dynamic';
  return {
    repository,
    repositoryList: input.repositoriesFailed ? 'failed' : input.repositories ? 'ready' : 'loading',
    createsRepository,
    repositoryNote: createsRepository ? noteOnCreating(input) : undefined,
    repositoryLocked: input.created !== undefined,
    workspaceName,
    workspaceNameTaken,
    path,
    offersDynamic: input.dynamicAvailable,
    dynamic,
    dynamicDisabled: partial,
    partialAllowed,
    partial,
    picksFolders: partial && repository?.kind === 'existing',
    folderRepository: repository?.kind === 'existing' ? repository.spec : undefined,
    downloads: partial ? 'folders' : 'branch',
    kind: dynamic ? 'dynamic' : partial ? 'partial' : 'standard',
    canCreate: Boolean(repository && workspaceName.trim() && path && !workspaceNameTaken && !input.creating),
    canClose: !input.creating,
  };
}

/** What a primary button does: go on to the folders to pick, or create this workspace. */
export type NewWorkspaceStep = { kind: 'pickFolders' } | { kind: 'create'; workspace: NewWorkspace };

/**
 * What the primary button does, on the first page (`picked` undefined) or on the folder page with the paths picked
 * there (`picked`, from `pickedPaths`). On the first page, a partial workspace goes on to its folders, which only an
 * existing repository has (`partialAllowed`); any other is created as it is. On the folder page, the partial workspace
 * is created with what was picked. Null when the button can't run: the form isn't ready, or nothing is picked.
 */
export function newWorkspaceStep(form: NewWorkspaceForm, picked?: readonly string[]): NewWorkspaceStep | null {
  const { repository } = form;
  if (!form.canCreate || !repository) return null;
  const name = form.workspaceName.trim();
  // `picksFolders` holds only for an existing repository; checking its kind again narrows its type.
  if (form.picksFolders && repository.kind === 'existing') {
    if (!picked) return { kind: 'pickFolders' };
    if (picked.length === 0) return null;
    return { kind: 'create', workspace: { name, path: form.path, repository, kind: 'partial', downloads: [...picked] } };
  }
  // A partial kind always picks its folders; ruling it out narrows the kind to the whole branch's.
  if (picked || form.kind === 'partial') return null;
  return { kind: 'create', workspace: { name, path: form.path, repository, kind: form.kind } };
}

/** The first page's primary button: on to the folders to pick, or create what the dialog names. */
export function firstPageButton(form: Pick<NewWorkspaceForm, 'picksFolders' | 'createsRepository'>): string {
  if (form.picksFolders) return 'Next: pick folders';
  return form.createsRepository ? 'Create repository and workspace' : 'Create workspace';
}

/**
 * What the Repository field starts with: the repository the caller fixed, else the name of the folder the dialog opened
 * with (a dropped folder), as the workspace is named after it too; that names the server's repository of that name, or
 * proposes one to create, as the official client does.
 */
export function initialRepositoryName(fixed: NamedRepository | undefined, initialPath: string | undefined): string {
  return fixed?.name ?? (initialPath ? lastSegment(initialPath) : '');
}

/**
 * The server whose repositories the dialog reads (to list them, and to tell a new name); none when the caller fixed
 * the repository, or while the dialog doesn't know its server yet.
 */
export function serverToList(server: string | undefined, fixed: NamedRepository | undefined): string | null {
  return fixed || server === undefined ? null : server;
}

/**
 * The server the dialog shows: the fixed repository's, else the one the user picked, else the one it starts on
 * (`startingServer`); none until the servers are read.
 */
export function dialogServer(fixed: NamedRepository | undefined, picked: string | undefined, starting: string | undefined): string | undefined {
  return fixed ? splitRepositorySpec(fixed.spec).server : (picked ?? starting);
}

/** The repositories the Repository field can name: the one the caller fixed, else the server's as read. */
export function repositoriesToName(fixed: NamedRepository | undefined, listed: readonly NamedRepository[] | undefined): readonly NamedRepository[] | undefined {
  return fixed ? [fixed] : listed;
}

/**
 * A name the server has is that repository; any other is one to create. `cm` tells repository names apart by case, so
 * only the exact name matches. Until the list is read nothing can be told, so nothing is named.
 */
function repositoryOf({ server, repositoryName, repositories, created }: NewWorkspaceFormInput): WorkspaceRepository | undefined {
  const name = repositoryName.trim();
  if (created) return { kind: 'new', server, name, created };
  if (!name || !repositories) return undefined;
  const existing = repositoryNamed(name, repositories);
  return existing ? { kind: 'existing', spec: existing.spec } : { kind: 'new', server, name };
}

/** A name that differs only by case from a repository's is likely a slip: it is told apart from a plainly new name. */
function noteOnCreating({ repositoryName, repositories }: NewWorkspaceFormInput): NewWorkspaceForm['repositoryNote'] {
  const lookalike = repositoryNamedButForCase(repositoryName, repositories ?? []);
  return lookalike ? { kind: 'differsByCase', existingName: lookalike.name } : { kind: 'creates' };
}

/** What the user typed, else the folder's name, else a name after the repository. */
function workspaceNameShown({ typedName, initialPath, repositoryName, workspaceNames }: NewWorkspaceFormInput): string {
  if (typedName !== undefined) return typedName;
  if (initialPath) return lastSegment(initialPath);
  const name = repositoryName.trim();
  return name ? suggestWorkspaceName(name, workspaceNames) : '';
}
