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
 * The shelves `cm shelveset create` or `cm partial shelveset create --machinereadable` made, each named
 * `sh:12@repo@server (mount:'/')`: a shelve a line in a sentence of `cm`'s language ("Created shelve sh:12@…"), or
 * all on one line apart by commas ("SHELVE sh:12@…,sh:13@…,"). Each is found by the `(mount:'…')` after it, which
 * no item line has, whatever the words around it. Changes inside writable Xlinks get a shelve of their own.
 */
export function parseCreatedShelves(output: string): CreatedShelve[] {
  return [...output.matchAll(/(?:^|[\s,])sh:(\d+)@(.+?) \(mount:'/gm)].map((match) => ({ id: Number(match[1]), repository: match[2]! }));
}
