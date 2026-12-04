import { directoryConflictIdentity } from '@shared/domain/directoryConflictIdentity';
import type { ConflictSide, DirectoryConflict } from '@shared/domain/merge';

/**
 * The directory conflicts with the changesets each xlink conflict pointed to before any directory decision (`known`,
 * by `directoryConflictIdentity`): once a decision is applied, `cm` names them by their GUIDs alone
 * (`XlinkConflictTarget`).
 */
export function withKnownXlinkChangesets(conflicts: readonly DirectoryConflict[], known: readonly DirectoryConflict[]): DirectoryConflict[] {
  const knownByIdentity = new Map(known.map((conflict) => [directoryConflictIdentity(conflict), conflict]));
  return conflicts.map((conflict) => {
    const before = knownByIdentity.get(directoryConflictIdentity(conflict));
    if (!before) return conflict;
    return { ...conflict, source: withKnownChangeset(conflict.source, before.source), destination: withKnownChangeset(conflict.destination, before.destination) };
  });
}

function withKnownChangeset(side: ConflictSide, before: ConflictSide): ConflictSide {
  if (!side.xlink || side.xlink.changeset !== undefined || before.xlink?.changeset === undefined) return side;
  return { ...side, xlink: { ...side.xlink, changeset: before.xlink.changeset } };
}
