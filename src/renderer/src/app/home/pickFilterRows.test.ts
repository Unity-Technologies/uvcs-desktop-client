import { describe, expect, it } from 'vitest';
import { projectGuidFor } from '@shared/testing/stableIdsFor';
import { allProjectsRow, everywhereRow, placeRow, placeTrigger, projectRow, projectTrigger } from './pickFilterRows';
import { placeChoices } from './workspacePlaces';

const GAME = { repository: 'Racing/Game@studio@unity' };
const ART = { repository: 'Racing/Art@studio@unity' };
const PINBALL = { repository: 'Pinball/Game@arcade@unity' };
const LEGACY = { repository: 'codice@codice@cloud' };
const LOCAL = { repository: 'demo@local' };
const RACING_GUID = projectGuidFor(1);

describe('the place picker', () => {
  const choices = placeChoices([GAME, ART, PINBALL, LEGACY, LOCAL], new Map([['studio@unity', [{ name: 'Racing', guid: RACING_GUID }]]]));

  it('sets each organization and server at the edge, each project one step in, under its organization', () => {
    expect(choices.map((choice) => placeRow(choice, null)).map(({ label, level }) => [label, level])).toEqual([
      ['arcade', 0],
      ['Pinball', 1],
      ['studio', 0],
      ['Racing', 1],
      ['codice', 0],
      ['This computer', 0],
    ]);
  });

  it('sets each organization over its projects as their group, and a server with none as a place of its own', () => {
    expect(choices.filter((choice) => placeRow(choice, null).heads).map((choice) => choice.label)).toEqual(['arcade', 'studio']);
  });

  it('heads nothing for a Unity organization whose workspaces are in none of its projects', () => {
    const [legacy] = placeChoices([{ repository: 'legacy@studio@unity' }]);

    expect(placeRow(legacy!, null).heads).toBe(false);
  });

  it("draws a project's cube, in its color once read, and a server's own icon", () => {
    expect(choices.map((choice) => placeRow(choice, null).tile)).toEqual([
      { kind: 'server', server: 'arcade@unity' },
      { kind: 'project', guid: undefined },
      { kind: 'server', server: 'studio@unity' },
      { kind: 'project', guid: RACING_GUID },
      { kind: 'server', server: 'codice@cloud' },
      { kind: 'server', server: 'local' },
    ]);
  });

  it('counts the workspaces each place holds, and keys a project apart from one of the same name elsewhere', () => {
    const racing = placeRow(choices[3]!, null);

    expect(racing.detail).toBe('2 workspaces');
    expect(placeRow(choices[1]!, null).detail).toBe('1 workspace');
    expect(racing.key).toBe('studio@unity/Racing');
  });

  it('checks only the place picked, and Everywhere when none is', () => {
    const picked = { server: 'studio@unity', project: 'Racing' };

    expect(choices.filter((choice) => placeRow(choice, picked).picked).map((choice) => choice.label)).toEqual(['Racing']);
    expect(everywhereRow(5, picked).picked).toBe(false);
    expect(everywhereRow(5, null)).toEqual({ key: '', tile: { kind: 'everywhere' }, label: 'Everywhere', detail: '5 workspaces', picked: true, level: 0, heads: false });
  });

  it('shows the place picked on its button as its row draws it', () => {
    expect(placeTrigger(null, choices)).toEqual({ tile: { kind: 'everywhere' }, label: 'Everywhere' });
    expect(placeTrigger({ server: 'arcade@unity' }, choices)).toEqual({ tile: { kind: 'server', server: 'arcade@unity' }, label: 'arcade' });
    expect(placeTrigger({ server: 'studio@unity', project: 'Racing' }, choices)).toEqual({
      tile: { kind: 'project', guid: RACING_GUID },
      label: 'Racing · studio',
    });
  });

  it('draws a picked project no workspace is in anymore neutral', () => {
    expect(placeTrigger({ server: 'studio@unity', project: 'Gone' }, choices).tile).toEqual({ kind: 'project', guid: undefined });
  });
});

describe('the project picker', () => {
  const racing = { name: 'Racing', guid: RACING_GUID, repositoryCount: 3 };
  const empty = { name: 'Puzzle', guid: projectGuidFor(2), repositoryCount: 0 };

  it('draws every project at the edge, in its color, with its repositories counted', () => {
    expect(projectRow(racing, null)).toEqual({
      key: 'Racing',
      tile: { kind: 'project', guid: RACING_GUID },
      label: 'Racing',
      detail: '3 repositories',
      picked: false,
      level: 0,
      heads: false,
    });
    expect(projectRow(empty, null).detail).toBe('No repositories');
  });

  it('checks only the project picked, and All projects, in indigo, when none is', () => {
    expect(projectRow(racing, racing).picked).toBe(true);
    expect(projectRow(empty, racing).picked).toBe(false);
    expect(allProjectsRow(1, null)).toEqual({
      key: '',
      tile: { kind: 'projectColor', color: 'indigo' },
      label: 'All projects',
      detail: '1 repository',
      picked: true,
      level: 0,
      heads: false,
    });
    expect(allProjectsRow(1, racing).picked).toBe(false);
  });

  it('shows the project picked on its button, or All projects', () => {
    expect(projectTrigger(racing)).toEqual({ tile: { kind: 'project', guid: RACING_GUID }, label: 'Racing' });
    expect(projectTrigger(null)).toEqual({ tile: { kind: 'projectColor', color: 'indigo' }, label: 'All projects' });
  });
});
