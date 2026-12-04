import type { Place } from '@shared/domain/place';
import { splitRepositorySpec } from '../../../lib/servers';
import type { HomeSection } from '../homeSection';

interface ServerCues {
  /** What the window shows; none on the home screen. */
  place: Place | null;
  /** What the home screen shows. */
  homeSection: HomeSection;
  /** The server of the workspace the window shows, or left for the home screen, as the window already read it. */
  workspaceServer: string | undefined;
}

/**
 * The server the window is at, where a new workspace most likely goes (`startingServer`): the repository explored,
 * the workspace's, the organization the home screen shows, else the workspace's this window left. No command: each
 * is what the window already shows or read.
 */
export function serverAtHand({ place, homeSection, workspaceServer }: ServerCues): string | undefined {
  if (place?.kind === 'repository') return splitRepositorySpec(place.repository).server;
  if (place?.kind === 'workspace') return workspaceServer;
  return homeSection.kind === 'server' ? homeSection.server : workspaceServer;
}
