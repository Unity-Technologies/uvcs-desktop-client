import type { RepositorySummary } from '@shared/domain/repository';
import { repositoryLabels } from '../app/home/repositoryProjects';
import { repositoryNamed } from '../app/home/workspaceNaming';
import { displayName } from '../lib/userName';
import type { PickRow, PickTrigger } from './pick/pickRow';

/** A repository to pick: one of the server's, or a new one named by the search. */
export type RepositoryChoice = { kind: 'existing'; repository: RepositorySummary } | { kind: 'new'; name: string };

interface RepositoryChoiceOptions {
  /** The search may name a repository to create: the last row offers it when no repository has that name. */
  offersNew: boolean;
  /** A repository that can't be picked, e.g. the source of a push. */
  exclude?: string;
}

/** A repository picker's choices and how it lists those its search leaves (`ChoiceField`'s `choices` and `arrange`). */
export interface RepositoryPick {
  /** The server's repositories but the deleted ones and the one excluded; none until they're read. */
  choices: readonly RepositoryChoice[];
  /**
   * The rows for the choices `search` left (`matching`, found by `repositoryChoiceTexts`): the one named exactly so
   * first, as Enter picks the first row; then, when the picker creates and no repository has the name typed, a row to
   * create it. Creating one is a row of its own the user picks, never a name left in a field, so a slip can't create a
   * repository on a shared server. No such row until the server's repositories are read: a name can't be told new
   * before then.
   */
  arrange: (matching: readonly RepositoryChoice[], search: string) => RepositoryChoice[];
}

export function repositoryPick(repositories: readonly RepositorySummary[] | undefined, { offersNew, exclude }: RepositoryChoiceOptions): RepositoryPick {
  const offered = (repositories ?? []).filter((repository) => !repository.deleted && repository.spec !== exclude);
  const choices = offered.map((repository): RepositoryChoice => ({ kind: 'existing', repository }));
  const arrange = (matching: readonly RepositoryChoice[], search: string): RepositoryChoice[] => {
    const name = search.trim();
    const named = matching.filter((choice) => choice.kind === 'existing' && isNamed(choice.repository, name));
    const existing = [...named, ...matching.filter((choice) => !named.includes(choice))];
    return repositories && offersNew && name && !repositoryNamed(name, offered) ? [...existing, { kind: 'new', name }] : existing;
  };
  return { choices, arrange };
}

/** What a repository picker's search looks through: a repository's name and project. */
export function repositoryChoiceTexts(choice: RepositoryChoice): readonly string[] {
  return choice.kind === 'existing' ? [choice.repository.name, choice.repository.project ?? ''] : [choice.name];
}

/** Whether `name` is the repository's whole name, or its own within its project, whatever the case. */
function isNamed(repository: RepositorySummary, name: string): boolean {
  const wanted = name.toLowerCase();
  return wanted !== '' && (repository.name.toLowerCase() === wanted || repositoryLabels(repository, null).name.toLowerCase() === wanted);
}

/**
 * A repository's row: its initial on its color, its own name over its project and who created it, as the home screen
 * lists it (`repositoryLabels`), so a Unity organization's long `Project/Repository` names don't cut the part that
 * tells them apart; the new one's plus over what it does.
 */
export function repositoryRow(choice: RepositoryChoice, pickedName: string): PickRow {
  if (choice.kind === 'new') {
    return { key: `new:${choice.name}`, tile: { kind: 'newRepository' }, label: choice.name, detail: 'New repository', picked: false, level: 0, heads: false };
  }
  const { repository } = choice;
  const { name, project } = repositoryLabels(repository, null);
  const details = [project && `Project ${project}`, repository.owner && `created by ${displayName(repository.owner)}`].filter(Boolean).join(' · ');
  return {
    key: repository.spec,
    tile: { kind: 'repository', spec: repository.spec, name },
    label: name,
    detail: details.charAt(0).toUpperCase() + details.slice(1),
    picked: repository.name === pickedName,
    level: 0,
    heads: false,
  };
}

/**
 * What the Repository button shows for the name picked: the server's repository of that name, or a new one to create;
 * none while nothing is named.
 */
export function repositoryTrigger(name: string, repositories: readonly Pick<RepositorySummary, 'name' | 'spec'>[] | undefined): PickTrigger | undefined {
  if (!name) return undefined;
  const repository = repositoryNamed(name, repositories ?? []);
  if (repository) return { tile: { kind: 'repository', spec: repository.spec, name: repository.name }, label: repository.name };
  return { tile: repositories ? { kind: 'newRepository' } : { kind: 'repository', spec: name, name }, label: name };
}
