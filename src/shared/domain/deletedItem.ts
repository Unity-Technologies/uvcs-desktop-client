/**
 * A file or folder a changeset deleted (`cm find removed`). An item deleted again after it came back, or deleted on a
 * branch and then by the merge into another, is listed once per deletion.
 */
export interface DeletedItem {
  /** The deletion's own id, which no other deletion shares. */
  id: number;
  itemId: number;
  /** Where it was, relative to the repository's root with forward slashes (`src/Enemy.cs`). */
  path: string;
  /** The changeset that deleted it. */
  changesetId: number;
  branch: string;
  /** Who checked the deletion in. */
  owner: string;
  date: string;
  /** `name@server`. */
  repository: string;
}
