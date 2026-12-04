import { queryOptions, useQueries, useQuery, useQueryClient, type QueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useCallback } from 'react';
import type { RepositoryListing, RepositorySummary, UnityProject } from '@shared/domain/repository';
import type { WorkspaceKind, WorkspaceSummary } from '@shared/domain/workspace';
import { api } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import { useUvcsEvent } from '../../api/useUvcsEvent';
import { PROFILES_STALE_MS } from '../account/accounts';
import { SLOW_CHANGING_QUERY } from '../queryClient';
import { useSettings } from '../settings/useSettings';

export const workspaceListQuery = queryOptions({ queryKey: queryKeys.workspaces, queryFn: () => api.workspaces.list() });

export function useWorkspaceList() {
  return useQuery(workspaceListQuery);
}

const MAX_RESOLVED_WORKSPACES = 10;

/**
 * The repository of one recently used workspace, null when `cm` can't tell. One query per workspace, kept for the
 * session: a workspace becoming recent costs one lookup, never the others' again (main runs them two at a time). The
 * lookup stops when nothing on screen needs it anymore (e.g. leaving the home screen).
 */
export function workspaceRepositoryQuery(path: string) {
  return queryOptions({
    queryKey: queryKeys.workspaceRepository(path),
    queryFn: async ({ signal }) => {
      const lookupId = crypto.randomUUID();
      signal.addEventListener('abort', () => void api.system.cancelOperation(lookupId));
      return api.workspaces.repositoryOf(path, lookupId);
    },
    staleTime: Infinity,
    // Kept off screen too: at most `MAX_RESOLVED_WORKSPACES` small answers, keyed by path.
    gcTime: Infinity,
  });
}

/**
 * Repository of the recently used workspaces. Each lookup is a `cm` call, so this is limited to the few recent ones
 * and resolved once per session (`workspaceRepositoryQuery`), never for the whole workspace list. Paths in
 * `alreadyKnown` (e.g. told by `cm wi`, `useWorkspaceHeads`) are skipped.
 */
export function useRecentWorkspaceRepositories(workspaces: WorkspaceSummary[] | undefined, alreadyKnown: Record<string, unknown> = {}) {
  const { recentWorkspacePaths } = useSettings();
  const listed = new Set((workspaces ?? []).map((workspace) => workspace.path));
  const paths = recentWorkspacePaths.filter((path) => listed.has(path) && !(path in alreadyKnown)).slice(0, MAX_RESOLVED_WORKSPACES);
  return useQueries({
    queries: paths.map(workspaceRepositoryQuery),
    combine: (results) => ({
      data: Object.fromEntries(results.flatMap((result, index) => (result.data === undefined ? [] : [[paths[index]!, result.data]]))) as Record<string, string | null>,
    }),
  });
}

/**
 * Repository and branch of every listed workspace, from a local `cm wi` of each (no server call, but one command per
 * workspace). Re-read as a list shows once five minutes old, since switching a workspace elsewhere changes its branch;
 * marked stale in this window (each window has its own query client), and so read as a list next shows here, when the
 * workspace this window shows moved to another branch, by an operation or a switch the watcher saw
 * (`markWorkspaceHeadsStaleIfMoved`); read at once on the home screen's Refresh. Other windows' lists, and a switch of
 * a workspace no window of this app shows, wait for the five minutes. Never on a window focus, which would run them
 * all again each time the user comes back.
 */
export function workspaceHeadsQuery(paths: string[]) {
  return queryOptions({
    queryKey: queryKeys.workspaceHeads(paths),
    queryFn: () => api.workspaces.heads(paths),
    enabled: paths.length > 0,
    ...WORKSPACE_HEADS_REFRESH,
  });
}

/** When the heads are read again: as a list shows once five minutes old, never on a window focus. */
export const WORKSPACE_HEADS_REFRESH = SLOW_CHANGING_QUERY;

export function useWorkspaceHeads(workspaces: WorkspaceSummary[] | undefined) {
  return useQuery(workspaceHeadsQuery((workspaces ?? []).map((workspace) => workspace.path)));
}

/**
 * How one workspace holds its files (standard, partial or dynamic), null when `cm` couldn't tell; from a local
 * `cm getworkspacefrompath`. One query per workspace, kept for the session: a kind is set when the workspace is
 * created, so a workspace listed later costs only its own read. Choosing what a standard one downloads makes it
 * partial: main says so (`workspaceKindChanged`) and `forgetWorkspaceKind` reads it again. A workspace created again
 * in the same folder has another guid, and so another key. An unknown kind is asked again the next time it shows.
 */
export function workspaceKindQuery({ path, guid }: Pick<WorkspaceSummary, 'path' | 'guid'>) {
  return queryOptions({
    queryKey: queryKeys.workspaceKind(path, guid),
    queryFn: async (): Promise<WorkspaceKind | null> => (await api.workspaces.kinds([path]))[path] ?? null,
    staleTime: (query) => (query.state.data === null ? 0 : Infinity),
    // Kept off screen too: one small answer per listed workspace.
    gcTime: Infinity,
  });
}

/** Reads again the kind of the workspace in this folder, whatever its guid: main said it changed (`workspaceKindChanged`). */
export function forgetWorkspaceKind(client: QueryClient, workspacePath: string): Promise<void> {
  return client.invalidateQueries({ queryKey: queryKeys.workspaceKindsOf(workspacePath) });
}

/** Keeps the listed workspaces' kinds in step with main: a standard workspace that became partial. */
export function useWorkspaceKindsFromMain(): void {
  const client = useQueryClient();
  useUvcsEvent('workspaceKindChanged', ({ workspacePath }) => void forgetWorkspaceKind(client, workspacePath));
}

/** The kind of every listed workspace already known, by path (`workspaceKindQuery`); unknown ones are left out. */
export function useWorkspaceKinds(workspaces: WorkspaceSummary[] | undefined) {
  const listed = workspaces ?? [];
  return useQueries({
    queries: listed.map(workspaceKindQuery),
    combine: (results) => ({
      data: Object.fromEntries(results.flatMap((result, index) => (result.data ? [[listed[index]!.path, result.data]] : []))) as Record<string, WorkspaceKind>,
    }),
  });
}

/** Which of these recent paths (ones `cm` doesn't list) lost their folder. */
export function useMissingWorkspacePaths(paths: string[]) {
  return useQuery({
    queryKey: queryKeys.missingWorkspacePaths(paths),
    queryFn: () => api.workspaces.findMissing(paths),
    enabled: paths.length > 0,
  });
}

/**
 * Whether this computer can create dynamic workspaces: read when the New workspace dialog opens, as the tray that
 * mounts them may have started or stopped since; a local process list, so it never reaches a server. Only then:
 * not again on every focus while the dialog stays open.
 */
export function useCanCreateDynamicWorkspaces() {
  return useQuery({ queryKey: queryKeys.dynamicWorkspaces, queryFn: () => api.workspaces.canCreateDynamic(), staleTime: 0, refetchOnWindowFocus: false });
}

/**
 * The servers the profiles sign in to, as fresh as the accounts made of the same profiles (`accountsQuery`): read again
 * when the window regains focus a minute after, so an organization added with the official client shows in Home, the
 * server pickers and links alike. Both refetch on the same focus, so `ProfileList` answers them with one command.
 */
export const serversQuery = queryOptions({ queryKey: queryKeys.profiles, queryFn: () => api.repositories.servers(), staleTime: PROFILES_STALE_MS });

export function useServers() {
  return useQuery(serversQuery);
}

/** What a server holds, read once for its repositories and its projects alike (`useRepositories`, `useProjects`). */
function repositoryListingQuery(server: string | null) {
  return queryOptions({
    queryKey: queryKeys.repositories(server ?? ''),
    queryFn: () => api.repositories.list(server!),
    enabled: server !== null,
    staleTime: 60_000,
  });
}

const repositoriesOf = (listing: RepositoryListing): RepositorySummary[] => listing.repositories;
const projectsOf = (listing: RepositoryListing): UnityProject[] => listing.projects;
const deletedRepositoriesOf = (listing: RepositoryListing): RepositorySummary[] => listing.deletedRepositories;

export function useRepositories(server: string | null) {
  return useQuery({ ...repositoryListingQuery(server), select: repositoriesOf });
}

/** The deleted repositories the server still keeps, listed only to its administrators; read with its repositories. */
export function useDeletedRepositories(server: string | null) {
  return useQuery({ ...repositoryListingQuery(server), select: deletedRepositoriesOf });
}

/** A Unity organization's projects by name, empty ones too; none elsewhere. Read with its repositories. */
export function useProjects(server: string | null) {
  return useQuery({ ...repositoryListingQuery(server), select: projectsOf });
}

/**
 * The projects of the organizations already read, by server: for where projects show with no reason to list an
 * organization (All workspaces' places). Nothing is asked of a server for them.
 */
export function useReadProjects(servers: readonly string[]): ReadonlyMap<string, UnityProject[]> {
  // Kept while `servers` stays: a new `combine` builds a new map on every render, and the place picker's choices with it.
  const combine = useCallback(
    (results: UseQueryResult<UnityProject[]>[]) => new Map(results.flatMap((result, index) => (result.data ? [[servers[index]!, result.data] as const] : []))),
    [servers],
  );
  return useQueries({
    queries: servers.map((server) => ({ ...repositoryListingQuery(server), enabled: false, select: projectsOf })),
    combine,
  });
}

/** The repositories of `server` already read, for a check that reads nothing (a name taken). */
export function listedRepositories(queryClient: QueryClient, server: string): RepositorySummary[] {
  return queryClient.getQueryData<RepositoryListing>(queryKeys.repositories(server))?.repositories ?? [];
}

