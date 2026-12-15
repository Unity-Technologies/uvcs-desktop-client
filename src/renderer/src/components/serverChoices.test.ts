import { describe, expect, it } from 'vitest';
import type { ServerProfile } from '@shared/domain/repository';
import { filteredNow } from '../testing/filteredNow';
import { serverChoices, serverChoiceTexts, serverRow, serverTrigger, startingServer, type ServerChoice } from './serverChoices';

const profiles = (...servers: string[]): ServerProfile[] => servers.map((server) => ({ server, user: 'dev', workingMode: 'SSOWorkingMode' }));

describe('serverChoices', () => {
  it('orders the servers as the home sidebar does, each naming its kind', () => {
    const choices = serverChoices(profiles('build.acme.com:8087', 'zeta@cloud', 'local', 'beta@unity', 'alpha@unity'), []);

    expect(choices.map(({ label, detail }) => [label, detail])).toEqual([
      ['alpha', 'Unity organization'],
      ['beta', 'Unity organization'],
      ['zeta', 'Cloud organization'],
      ['This computer', 'Local server'],
      ['build.acme.com:8087', 'Server'],
    ]);
  });

  it('puts the favorite organizations first, marked as favorites', () => {
    const choices = serverChoices(profiles('alpha@unity', 'zeta@cloud', 'local'), ['zeta@cloud']);

    expect(choices.map(({ server, detail, favorite }) => [server, detail, favorite])).toEqual([
      ['zeta@cloud', 'Favorite · Cloud organization', true],
      ['alpha@unity', 'Unity organization', false],
      ['local', 'Local server', false],
    ]);
  });

  it('puts a favorite this computer or server first too, this computer first', () => {
    const choices = serverChoices(profiles('alpha@unity', 'local', 'build:8087'), ['build:8087', 'local']);

    expect(choices.map(({ server, detail, favorite }) => [server, detail, favorite])).toEqual([
      ['local', 'Favorite · Local server', true],
      ['build:8087', 'Favorite · Server', true],
      ['alpha@unity', 'Unity organization', false],
    ]);
  });
});

describe("a server picker's search", () => {
  const choices = serverChoices(profiles('plastictechnologies@unity', 'codice@cloud', 'codice_admin@cloud', 'local'), []);
  const matchingServers = (shown: readonly ServerChoice[], query: string) => filteredNow(shown, serverChoiceTexts, { query });

  it('keeps every server for an empty search', () => {
    expect(matchingServers(choices, '  ')).toHaveLength(4);
  });

  it('keeps the servers whose name holds every word, in any case', () => {
    expect(matchingServers(choices, 'CODICE').map((choice) => choice.server)).toEqual(['codice@cloud', 'codice_admin@cloud']);
  });

  it('finds a server by its kind too', () => {
    expect(matchingServers(choices, 'unity').map((choice) => choice.server)).toEqual(['plastictechnologies@unity']);
    expect(matchingServers(choices, 'this computer').map((choice) => choice.server)).toEqual(['local']);
    expect(matchingServers(choices, 'local').map((choice) => choice.server)).toEqual(['local']);
  });
});

describe('serverRow and serverTrigger', () => {
  const [choice] = serverChoices(profiles('acme@unity'), []);

  it('checks the row of the server picked', () => {
    expect(serverRow(choice!, 'acme@unity')).toMatchObject({ key: 'acme@unity', label: 'acme', detail: 'Unity organization', picked: true });
    expect(serverRow(choice!, 'local').picked).toBe(false);
  });

  it('names the server on the button as its row does', () => {
    expect(serverTrigger('acme@unity')).toEqual({ tile: { kind: 'server', server: 'acme@unity' }, label: 'acme' });
    expect(serverTrigger('local').label).toBe('This computer');
  });
});

describe('startingServer', () => {
  it('starts on the server at hand when the user is signed in to it, whatever its case', () => {
    const choices = serverChoices(profiles('local', 'acme@unity', 'beta@unity'), []);

    expect(startingServer(choices, 'Beta@unity')).toBe('beta@unity');
  });

  it('starts on the first favorite when the server at hand is unknown or not signed in to', () => {
    const choices = serverChoices(profiles('local', 'acme@unity', 'beta@unity'), ['beta@unity']);

    expect(startingServer(choices, undefined)).toBe('beta@unity');
    expect(startingServer(choices, 'gone@unity')).toBe('beta@unity');
  });

  it('starts on a favorite this computer, which the user chose to keep at hand', () => {
    expect(startingServer(serverChoices(profiles('local', 'acme@unity', 'beta@unity'), ['acme@unity', 'local']), undefined)).toBe('local');
  });

  it("starts on the user's only organization rather than this computer", () => {
    expect(startingServer(serverChoices(profiles('local', 'acme@unity'), []), undefined)).toBe('acme@unity');
  });

  it('starts on this computer when several organizations leave no clue', () => {
    expect(startingServer(serverChoices(profiles('local', 'acme@unity', 'beta@cloud'), []), undefined)).toBe('local');
  });

  it('starts on the first server listed when there is no server on this computer', () => {
    expect(startingServer(serverChoices(profiles('acme@unity', 'beta@cloud'), []), undefined)).toBe('acme@unity');
  });

  it('starts nowhere while the servers are still being read, so no repositories are listed for a guess', () => {
    expect(startingServer([], 'acme@unity')).toBeUndefined();
  });
});
