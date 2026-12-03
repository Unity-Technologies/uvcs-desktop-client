import type { XlinkConflictTarget } from '@shared/domain/merge';

const GUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * A side of an xlink conflict names where it points the xlink as `xlink:<name>:<folder>@<changeset>@<repository>`
 * (`Changed Xlink to: xlink:Shaders:/@2@shaders@local`). Once a directory decision is applied, `cm` prints the
 * remaining ones as it stores them: the xlink's GUID first, and the changeset's GUID for its number
 * (`xlink:6ceb…:Shaders:/@9d5b…@shaders@local`). The words before `xlink:` are `cm`'s own, in its language.
 */
const XLINK_SPEC = new RegExp(`xlink:(?:${GUID}:)?[^:]*:(/.*?)@(\\d+|${GUID})@(.+)$`, 'i');

/** Where a side of an xlink conflict points the xlink, from what `cm` printed it did; undefined for anything else. */
export function xlinkConflictTargetOf(description: string): XlinkConflictTarget | undefined {
  const match = XLINK_SPEC.exec(description.trim());
  if (!match) return undefined;
  const [, folder, changeset, repository] = match;
  return { repository: repository!, folder: folder!, ...(/^\d+$/.test(changeset!) && { changeset: Number(changeset) }) };
}
