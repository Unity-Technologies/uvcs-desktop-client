import { AUTOMATIC_SHELVE_COMMENT } from '@shared/domain/shelve';

/*
 * Shelves created while switching with pending changes use the official client's comment, so the official
 * Desktop and `cm` recognize them too: `Automatic shelve created during switch operation (from br:<branch id>)`,
 * `(from cs:<changeset number>)` or `(from lb:<label id>)`.
 */

/** `objectRef` is where the changes were made: `br:<branch id>`, `cs:<changeset number>` or `lb:<label id>`. */
export function automaticShelveComment(objectRef: string): string {
  return `${AUTOMATIC_SHELVE_COMMENT} (from ${objectRef})`;
}

/** The `cm find shelve` condition matching every automatic shelve. */
export const AUTOMATIC_SHELVE_CONDITION = `comment like '${AUTOMATIC_SHELVE_COMMENT}%'`;

export interface CreatedShelve {
  id: number;
  /** `name@server`. */
  repository: string;
}

/**
 * Parses the "Created shelve sh:12@repo@server (mount:'/')" lines of `cm shelveset create`, or the one line
 * `cm partial shelveset create --machinereadable` prints: "SHELVE sh:12@repo@server (mount:'/'),sh:13@…,". Changes
 * inside writable Xlinks are shelved in their own repository, one shelve each.
 */
export function parseCreatedShelves(output: string): CreatedShelve[] {
  const created = [...output.matchAll(/^(?:Created shelve |SHELVE )(.*)$/gm)].map((line) => line[1]!);
  return created.flatMap((shelves) => [...shelves.matchAll(/(?:^|,)sh:(\d+)@(\S+)/g)]).map((match) => ({ id: Number(match[1]), repository: match[2]! }));
}
