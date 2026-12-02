import type { ProjectColor } from '@shared/domain/organizations';

/** What a picker's row, or its button, draws on its tile (`PickTileIcon`). */
export type PickTile =
  | { kind: 'everywhere' }
  | { kind: 'server'; server: string }
  | { kind: 'project'; guid: string | undefined }
  | { kind: 'projectColor'; color: ProjectColor }
  /** A repository: its initial on the color the home screen gives it (`avatarColor`). */
  | { kind: 'repository'; spec: string; name: string }
  /** A repository about to be created: a plus, as the buttons that create something show. */
  | { kind: 'newRepository' };

/** One row of a picker: its tile, its name over what it holds, whether it is the one picked. */
export interface PickRow {
  key: string;
  tile: PickTile;
  label: string;
  /** The quiet line under the label: what it holds ("4 repositories"). */
  detail: string;
  picked: boolean;
  /** 0 for a place of its own, 1 for one inside the row above it: a project under its organization. */
  level: 0 | 1;
  /** Heads the rows one level in under it, its name set a little heavier: an organization with its projects. */
  heads: boolean;
}

/** What a picker's button shows: the choice picked, or the one that filters nothing. */
export interface PickTrigger {
  tile: PickTile;
  label: string;
}
