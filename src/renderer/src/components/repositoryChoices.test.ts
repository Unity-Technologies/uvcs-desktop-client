import { describe, expect, it } from 'vitest';
import type { RepositorySummary } from '@shared/domain/repository';
import { filteredNow } from '../testing/filteredNow';
import { repositoryChoiceTexts, repositoryPick, repositoryRow, repositoryTrigger, type RepositoryChoice } from './repositoryChoices';

const repository = (name: string, more: Partial<RepositorySummary> = {}): RepositorySummary => ({
  id: name,
  name,
  server: 'acme@unity',
  owner: 'ana@acme.com',
  spec: `${name}@acme@unity`,
  ...more,
});

const names = (choices: RepositoryChoice[]) => choices.map((choice) => (choice.kind === 'new' ? `+${choice.name}` : choice.repository.name));

/** The rows a repository picker lists for `search`, filtered as its `ChoiceField` filters them. */
function repositoryChoices(repositories: readonly RepositorySummary[] | undefined, search: string, options: Parameters<typeof repositoryPick>[1]): RepositoryChoice[] {
  const pick = repositoryPick(repositories, options);
  return pick.arrange(filteredNow(pick.choices, repositoryChoiceTexts, { query: search }), search);
}

describe('repositoryPick', () => {
  const repositories = [repository('Racing/Game', { project: 'Racing' }), repository('Racing/Art', { project: 'Racing' }), repository('tools'), repository('old', { deleted: true })];

  it('offers every repository but the deleted ones for an empty search, and nothing to create', () => {
    expect(names(repositoryChoices(repositories, '', { offersNew: true }))).toEqual(['Racing/Game', 'Racing/Art', 'tools']);
  });

  it('keeps the repositories whose name holds every word, in any case, then offers to create the name typed', () => {
    expect(names(repositoryChoices(repositories, 'GAME', { offersNew: true }))).toEqual(['Racing/Game', '+GAME']);
  });

  it('finds a repository by its project', () => {
    expect(names(repositoryChoices(repositories, 'racing', { offersNew: false }))).toEqual(['Racing/Game', 'Racing/Art']);
  });

  it('offers no new repository named as one the server has, which picking its row names', () => {
    expect(names(repositoryChoices(repositories, ' tools ', { offersNew: true }))).toEqual(['tools']);
  });

  it('offers a new repository named as one only but for case, since cm tells them apart', () => {
    expect(names(repositoryChoices(repositories, 'Tools', { offersNew: true }))).toEqual(['tools', '+Tools']);
  });

  it('offers the name of a deleted repository to create again', () => {
    expect(names(repositoryChoices(repositories, 'old', { offersNew: true }))).toEqual(['+old']);
  });

  it('only finds, never creates, where the picker only picks', () => {
    expect(names(repositoryChoices(repositories, 'brand-new', { offersNew: false }))).toEqual([]);
  });

  it('lists the repository named exactly first, so Enter picks it', () => {
    const listed = [repository('game-art'), repository('game'), repository('Racing/Game', { project: 'Racing' })];

    expect(names(repositoryChoices(listed, 'game', { offersNew: false }))).toEqual(['game', 'Racing/Game', 'game-art']);
  });

  it('offers nothing, not even a new repository, until the repositories are read', () => {
    expect(repositoryChoices(undefined, 'tools', { offersNew: true })).toEqual([]);
  });

  it('leaves out the repository excluded', () => {
    expect(names(repositoryChoices(repositories, 'racing', { offersNew: false, exclude: 'Racing/Game@acme@unity' }))).toEqual(['Racing/Art']);
  });
});

describe('repositoryRow', () => {
  it("shows a repository's initial tile, who created it, and checks the one picked", () => {
    const row = repositoryRow({ kind: 'existing', repository: repository('tools') }, 'tools');

    expect(row).toMatchObject({ key: 'tools@acme@unity', tile: { kind: 'repository', spec: 'tools@acme@unity', name: 'tools' }, label: 'tools', detail: 'Created by Ana', picked: true });
    expect(repositoryRow({ kind: 'existing', repository: repository('tools') }, 'Tools').picked).toBe(false);
  });

  it("names a Unity organization's repository by its own name, its project under it", () => {
    const row = repositoryRow({ kind: 'existing', repository: repository('Racing/Game', { project: 'Racing' }) }, 'Racing/Game');

    expect(row).toMatchObject({ tile: { kind: 'repository', name: 'Game' }, label: 'Game', detail: 'Project Racing · created by Ana', picked: true });
  });

  it('leaves the detail empty when the owner is unknown', () => {
    expect(repositoryRow({ kind: 'existing', repository: repository('tools', { owner: '' }) }, '').detail).toBe('');
  });

  it('names the row that creates a repository', () => {
    expect(repositoryRow({ kind: 'new', name: 'game' }, 'game')).toMatchObject({ tile: { kind: 'newRepository' }, label: 'game', detail: 'New repository', picked: false });
  });
});

describe('repositoryTrigger', () => {
  const repositories = [repository('tools')];

  it('shows nothing while no repository is named', () => {
    expect(repositoryTrigger('', repositories)).toBeUndefined();
  });

  it("shows the server's repository of the name", () => {
    expect(repositoryTrigger('tools', repositories)).toEqual({ tile: { kind: 'repository', spec: 'tools@acme@unity', name: 'tools' }, label: 'tools' });
  });

  it('shows a name the server lacks as a new repository', () => {
    expect(repositoryTrigger('game', repositories)).toEqual({ tile: { kind: 'newRepository' }, label: 'game' });
  });

  it('shows the name plainly while the repositories are still being read', () => {
    expect(repositoryTrigger('game', undefined)).toEqual({ tile: { kind: 'repository', spec: 'game', name: 'game' }, label: 'game' });
  });
});
