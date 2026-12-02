import { useMemo } from 'react';
import { useSettings } from '../app/settings/useSettings';
import { useServers } from '../app/workspace/workspaceQueries';
import { serverChoices, type ServerChoice } from './serverChoices';

/** The servers to pick from, in the picker's order (`serverChoices`); none until they are read. */
export function useServerChoices(): ServerChoice[] {
  const { data: servers } = useServers();
  const { favoriteOrganizations } = useSettings();
  return useMemo(() => serverChoices(servers ?? [], favoriteOrganizations), [servers, favoriteOrganizations]);
}
