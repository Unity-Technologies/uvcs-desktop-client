import { isFavoriteOrganization } from '@shared/domain/favoriteOrganizations';
import { serverKind } from '@shared/domain/organizations';
import type { ServerProfile } from '@shared/domain/repository';
import { serverGroups } from '../app/home/serverGroups';
import { matchesWordFilter } from '../lib/matchesAllWords';
import { describeServer } from '../lib/servers';
import type { PickRow, PickTrigger } from './pick/pickRow';

/** A server to pick, as its row reads. */
export interface ServerChoice {
  server: string;
  label: string;
  /** What kind of server it is ("Unity organization"), after "Favorite" for one the user marked. */
  detail: string;
  /** An organization the user marked as a favorite (`AppSettings.favoriteOrganizations`). */
  favorite: boolean;
}

/** What a row says a server is: an organization's kind as `describeServer` names it, else a local server or a server. */
function kindOf(server: string): string {
  return describeServer(server).detail ?? (serverKind(server) === 'local' ? 'Local server' : 'Server');
}

/**
 * The servers a picker offers, as the home sidebar orders them (`serverGroups`): the favorite organizations, the Unity
 * organizations, the cloud organizations, then this computer and the servers. Each row names its kind under its name,
 * since the groups' headings don't show in one list.
 */
export function serverChoices(servers: readonly ServerProfile[], favorites: readonly string[]): ServerChoice[] {
  return serverGroups(servers, { favorites })
    .flatMap((group) => group.servers)
    .map(({ server }) => {
      const kind = kindOf(server);
      const favorite = isFavoriteOrganization(favorites, server);
      return { server, label: describeServer(server).label, detail: favorite ? `Favorite · ${kind}` : kind, favorite };
    });
}

/** The servers whose name or kind holds every word of `search` (docs/architecture/lists.md "Filters"). */
export function matchingServers(choices: readonly ServerChoice[], search: string): ServerChoice[] {
  return choices.filter((choice) => matchesWordFilter([choice.label, choice.detail], search));
}

export function serverRow(choice: ServerChoice, picked: string): PickRow {
  return { key: choice.server, tile: { kind: 'server', server: choice.server }, label: choice.label, detail: choice.detail, picked: choice.server === picked, level: 0, heads: false };
}

export function serverTrigger(server: string): PickTrigger {
  return { tile: { kind: 'server', server }, label: describeServer(server).label };
}

/**
 * The server a new workspace or repository starts on: the one the window is at (the workspace it shows or left, the
 * repository explored, the organization the home screen shows) when the user is signed in to it, else their first
 * favorite organization, else their only organization or server, else this computer, else the first listed. A
 * developer's first workspace is on their organization, so this computer comes late. None until the servers are read:
 * listing a guess's repositories would be a command thrown away a moment later.
 */
export function startingServer(choices: readonly ServerChoice[], atHand: string | undefined): string | undefined {
  const atHandOffered = atHand === undefined ? undefined : choices.find((choice) => sameServer(choice.server, atHand));
  const remote = choices.filter((choice) => choice.server !== 'local');
  const onlyRemote = remote.length === 1 ? remote[0] : undefined;
  const local = choices.find((choice) => choice.server === 'local');
  return (atHandOffered ?? choices.find((choice) => choice.favorite) ?? onlyRemote ?? local ?? choices[0])?.server;
}

/** `cm` and links may write `Acme@unity` or `acme@unity`: the same organization. */
function sameServer(a: string, b: string): boolean {
  return a.localeCompare(b, undefined, { sensitivity: 'accent' }) === 0;
}
