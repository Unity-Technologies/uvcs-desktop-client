import { useMemo } from 'react';
import type { WorkspaceSummary } from '@shared/domain/workspace';
import { useSettings } from '../settings/useSettings';
import { useMissingWorkspacePaths, useWorkspaceList } from '../workspace/workspaceQueries';
import { recentWorkspaceEntries, unlistedRecentPaths } from './recentWorkspaces';
import { useDescribeWorkspace } from './useDescribeWorkspace';

const NO_PATHS: string[] = [];
const NO_WORKSPACES: WorkspaceSummary[] = [];

/**
 * The home screen's workspaces, recent ones first, each with its repository and branch where cheaply known. Each list
 * stays the same while nothing in it changes, as a list filter needs (`useListFilter`, `workspaceEntryTexts`).
 */
export function useWorkspaceEntries() {
  const { recentWorkspacePaths } = useSettings();
  const { data: workspaces, isLoading, error } = useWorkspaceList();
  const described = useDescribeWorkspace(workspaces);
  const { data: missingPaths = NO_PATHS } = useMissingWorkspacePaths(workspaces ? unlistedRecentPaths(workspaces, recentWorkspacePaths) : []);
  const listed = workspaces ?? NO_WORKSPACES;
  const recent = useMemo(() => recentWorkspaceEntries(listed, recentWorkspacePaths, missingPaths).map(described), [listed, recentWorkspacePaths, missingPaths, described]);
  const all = useMemo(() => sortedByName(listed).map((workspace) => described({ workspace, missing: false })), [listed, described]);
  return { workspaces, isLoading, error, recent, all };
}

function sortedByName(workspaces: readonly WorkspaceSummary[]): WorkspaceSummary[] {
  return [...workspaces].sort((a, b) => a.name.localeCompare(b.name));
}
