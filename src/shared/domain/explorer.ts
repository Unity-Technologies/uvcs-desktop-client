import type { ItemType } from './pendingChanges';
import type { RevisionRef } from './revision';

/**
 * Which tree of the repository to list: a changeset's, which never changes, or a branch's head, which moves as the
 * branch gets changesets (a partial workspace on a branch loaded no one changeset to list).
 */
export type RepositoryTreePoint = { kind: 'changeset'; changeset: number } | { kind: 'branch'; branch: string };

/** One file or directory as listed by `cm ls`, in the workspace or in a repository tree. */
export interface TreeItem {
  /** Path relative to the root, with forward slashes and no leading slash, e.g. `src/app.ts`. */
  path: string;
  name: string;
  itemType: ItemType;
  size: number;
  date: string;
  /** Private items are not under version control, so they have no revision information. */
  isPrivate: boolean;
  isCheckedOut: boolean;
  /**
   * The changeset its revision was made in; null for a revision of a shelve (`shelveId`), which a workspace on a
   * shelve lists: `cm` numbers it as changeset `-id`, on no branch.
   */
  changeset: number | null;
  /** Set for a revision of a shelve. */
  shelveId?: number;
  branch: string;
  owner: string;
  revisionId: number;
  /** The revision before `revisionId`; -1 when this is the first one. */
  parentRevisionId: number;
  /**
   * The repository its revision, changeset and branch belong to (`name@server`): the workspace's, or under an xlink
   * (and for the xlink itself) the xlinked one. Empty for a private item.
   */
  repository: string;
  itemId: number;
  /** Set for a directory that is an xlink: where it points. */
  xlink?: XlinkTarget;
  /** Set for a symbolic link in the workspace: the path it points to, as written in the link. */
  symlinkTarget?: string;
  /**
   * Set for an item moved on disk, outside the app (or inside a folder that was): the path where the workspace's tree
   * still holds it. `cm` refuses its new path until the move is recorded.
   */
  loadedPath?: string;
}

/** Where an xlinked directory points: a changeset (and path) of another repository. */
export interface XlinkTarget {
  /** Writable xlinks (`wxlink`) take changes made under them; read-only ones don't. */
  writable: boolean;
  /** The directory of the target repository it shows, e.g. `/` or `/testprograms`. */
  path: string;
  changeset: number;
  /** The target repository's name, e.g. `thirdparty`. */
  repository: string;
  server: string;
}

/** Extra information about a workspace item, from `cm fileinfo`. */
export interface ItemDetails {
  serverPath: string;
  status: string;
  loadedChangeset: number;
  owner: string;
  hash: string;
  repository: string;
  changelist: string;
  xlinkTarget: string;
  underXlinkTarget: string;
}

export type RevisionType = 'bin' | 'txt';

/** An item to move into another folder (workspace-relative paths): controlled ones with `cm move`, private ones on disk. */
export interface ItemMove {
  from: string;
  to: string;
  isPrivate: boolean;
}

/**
 * A deleted item to bring back as a pending change: its last revision, the one the deletion removed, restored at
 * `path` (workspace-relative, forward slashes), where it was or anywhere else. A folder comes back with everything it
 * held then. A diff knows that revision (its `baseRevisionId`); a deletion listed alone knows only its changeset.
 */
export interface DeletedItemRestore {
  revision: RevisionRef | ItemDeletion;
  path: string;
}

/** An item as a changeset deleted it (`DeletedItem`): its last revision is the one the changeset's parent holds. */
export interface ItemDeletion {
  itemId: number;
  /** The changeset that deleted it. */
  deletedIn: number;
  repository: string;
}

/**
 * Why an item couldn't come back: its place is taken, its folder is gone, the workspace still has it (at `loadedPath`),
 * it is or holds an xlink, or its revision is of another repository than the workspace's.
 */
export interface RestoreRefusal {
  kind: 'placeTaken' | 'folderMissing' | 'alreadyLoaded' | 'xlink' | 'otherRepository';
  /** Where it was asked to go (workspace-relative), as in the `DeletedItemRestore`. */
  path: string;
  /** Where the workspace has it (workspace-relative), for `alreadyLoaded`. */
  loadedPath?: string;
  /** The refusal in the app's words. */
  message: string;
}

/** What restoring deleted items did: how many of them came back, and what stopped the rest (a refusal, the user). */
export interface RestoreOutcome {
  restored: number;
  total: number;
  refused?: RestoreRefusal;
  stopped?: boolean;
}

/** A file or folder of a repository's tree, by its path in it (`Assets/Player.cs`), as a search by name finds it. */
export interface FoundPath {
  path: string;
  isDirectory: boolean;
  /** An xlink, which `cm` lists as a folder and walks into. */
  xlink?: true;
  /** The xlinks above it, outermost first, so a tree built from its path draws them as xlinks (`WordMatchedPaths`). */
  xlinksAbove?: string[];
}

/** The files at or below some paths of a repository's tree, how many and their bytes: what downloading them brings. */
export interface FilesSize {
  files: number;
  bytes: number;
}

/**
 * How a search of a repository's paths matches: `best`, Go to file's, ranks the paths by how well their letters match
 * and keeps the best few; `words`, a folder chooser's, keeps the paths that hold every word as list filters do
 * (`pathMatchesWords`), in the tree's order, the first `WORD_MATCHES_SHOWN` and one more to tell there are more.
 */
export type PathMatching = 'best' | 'words';

/** How many paths a search by words shows at most: what it finds is drawn as a tree, a row per match and folder above. */
export const WORD_MATCHES_SHOWN = 200;

/** Where a repository's paths a search found came from: the server, listing the tree the first time, or its file since. */
export type FoundPathsSource = 'server' | 'disk';
