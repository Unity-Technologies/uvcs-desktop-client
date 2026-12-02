import { ALL_PROJECTS_COLOR, type ProjectColor } from '@shared/domain/organizations';
import type { UnityProject } from '@shared/domain/repository';
import { holdsCount } from '../../lib/text';
import type { ProjectChoice } from './repositoryProjects';
import { placeKey, placeLabel, samePlace, type PlaceChoice, type WorkspacePlace } from './workspacePlaces';

/** What a picker's row, or its button, draws on its tile (`PickTileIcon`). */
export type PickTile =
  | { kind: 'everywhere' }
  | { kind: 'server'; server: string }
  | { kind: 'project'; guid: string | undefined }
  | { kind: 'projectColor'; color: ProjectColor };

/** One row of a `PickFilter`: its tile, its name over what it holds, whether it is the one picked. */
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

const workspacesIn = (count: number): string => holdsCount(count, 'workspace');
const repositoriesIn = (count: number): string => holdsCount(count, 'repository', 'repositories');

/** All workspaces' place picker's row that filters nothing: every workspace, everywhere. */
export function everywhereRow(workspaceCount: number, picked: WorkspacePlace | null): PickRow {
  return { key: '', tile: { kind: 'everywhere' }, label: 'Everywhere', detail: workspacesIn(workspaceCount), picked: picked === null, level: 0, heads: false };
}

/** A place's row: an organization or server at the edge, each of its projects one step in, under it. */
export function placeRow(choice: PlaceChoice, picked: WorkspacePlace | null): PickRow {
  const { place } = choice;
  return {
    key: placeKey(place),
    tile: place.project === undefined ? { kind: 'server', server: place.server } : { kind: 'project', guid: choice.guid },
    label: choice.label,
    detail: workspacesIn(choice.workspaceCount),
    picked: samePlace(place, picked),
    level: place.project === undefined ? 0 : 1,
    heads: (choice.projectCount ?? 0) > 0,
  };
}

/** The place picker's button: the place picked, drawn as its row draws it, its project's color once read. */
export function placeTrigger(picked: WorkspacePlace | null, choices: readonly PlaceChoice[]): PickTrigger {
  const label = placeLabel(picked);
  if (picked === null) return { tile: { kind: 'everywhere' }, label };
  if (picked.project === undefined) return { tile: { kind: 'server', server: picked.server }, label };
  return { tile: { kind: 'project', guid: choices.find((choice) => samePlace(choice.place, picked))?.guid }, label };
}

/** The project picker's row that filters nothing: every repository of the organization. */
export function allProjectsRow(repositoryCount: number, picked: UnityProject | null): PickRow {
  return {
    key: '',
    tile: { kind: 'projectColor', color: ALL_PROJECTS_COLOR },
    label: 'All projects',
    detail: repositoriesIn(repositoryCount),
    picked: picked === null,
    level: 0,
    heads: false,
  };
}

/** A project's row in an organization's project picker: its cube in its color, its repositories counted. */
export function projectRow(choice: ProjectChoice, picked: UnityProject | null): PickRow {
  return {
    key: choice.name,
    tile: { kind: 'project', guid: choice.guid },
    label: choice.name,
    detail: repositoriesIn(choice.repositoryCount),
    picked: choice.name === picked?.name,
    level: 0,
    heads: false,
  };
}

/** The project picker's button: the project picked, or All projects in indigo. */
export function projectTrigger(picked: UnityProject | null): PickTrigger {
  if (picked === null) return { tile: { kind: 'projectColor', color: ALL_PROJECTS_COLOR }, label: 'All projects' };
  return { tile: { kind: 'project', guid: picked.guid }, label: picked.name };
}
