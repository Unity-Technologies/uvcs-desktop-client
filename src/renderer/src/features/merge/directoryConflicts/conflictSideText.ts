import type { ConflictSide } from '@shared/domain/merge';

/**
 * What a side of a directory conflict did, as its choice says it: for an xlink, where it points it ("Points to
 * changeset 2 of shaders@local"); for any other item, `cm`'s description, which names paths (`isPath`).
 */
export function conflictSideText(side: ConflictSide): { text: string; isPath: boolean } {
  const { xlink } = side;
  if (!xlink) return { text: side.description, isPath: true };
  const changeset = xlink.changeset === undefined ? 'a changeset' : `changeset ${xlink.changeset}`;
  const folder = xlink.folder === '/' ? '' : `${xlink.folder} in `;
  return { text: `Points to ${folder}${changeset} of ${xlink.repository}`, isPath: false };
}
