import { formatLink } from '@shared/links/formatLink';
import type { RepositorySummary } from '@shared/domain/repository';
import type { WorkspaceSummary } from '@shared/domain/workspace';
import type { MenuEntry } from '../../lib/actions';
import { groupedMenu, type GroupedEntry } from '../../lib/menuGroups';
import { hotkey } from '../../lib/shortcutRegistry';
import { copySubmenu } from '../../components/copyMenu';
import { openOnDiskEntries } from '../../components/externalApps/openWithMenu';
import { menuAction } from '../../components/menuWords';
import { describeServer } from '../../lib/servers';
import { isOrganization } from './serverGroups';
import { openRepositoryPathPermissions, openRepositoryPermissions, openServerPermissions } from '../../features/permissions/openPermissions';
import { repositoryLinkTo } from '../links/linkTo';
import { forgetRecentWorkspace, setFavoriteServer } from '../settings/useSettings';
import { exploreRepository } from '../workspace/exploreRepository';
import type { OpenWorkspaceIn } from '../workspace/workspaceWindowChoice';
import { deleteRepository, removeWorkspace, renameRepository, renameWorkspace, restoreRepository } from './homeOperations';

/** A workspace's menu wherever it's listed (the home screen, the switcher, the palette); `open` opens it here or in a new window. */
export function workspaceMenu(workspace: WorkspaceSummary, open: OpenWorkspaceIn): MenuEntry[] {
  return groupedMenu([
    menuAction('openWorkspace', () => open(workspace.path, 'here')),
    menuAction('openInNewWindow', () => open(workspace.path, 'newWindow'), { shortcut: hotkey('workspaceInNewWindow') }),
    ...openOnDiskEntries({ path: workspace.path, isFolder: true, isWorkspace: true }),
    copySubmenu('Workspace', { name: workspace.name, path: workspace.path }),
    menuAction('rename', () => void renameWorkspace(workspace)),
    menuAction('remove', () => void removeWorkspace(workspace), { label: 'Remove workspace…' }),
  ]);
}

export function missingWorkspaceMenu(workspace: WorkspaceSummary, open: (path: string) => void): MenuEntry[] {
  return groupedMenu([menuAction('locate', () => open(workspace.path)), menuAction('forget', () => void forgetRecentWorkspace(workspace.path))]);
}

/**
 * A repository's menu on the home screen: exploring it without a workspace, here or in a new window (Shift on the
 * row's Explore), or making a workspace of it, then what changes the repository itself.
 */
export function repositoryMenu(repository: RepositorySummary, createWorkspace: (repository: RepositorySummary) => void): MenuEntry[] {
  return groupedMenu([
    menuAction('explore', () => exploreRepository(repository.spec, 'here')),
    menuAction('exploreInNewWindow', () => exploreRepository(repository.spec, 'newWindow')),
    menuAction('newWorkspace', () => createWorkspace(repository)),
    copySubmenu('Repository', { name: repository.name, link: repositoryLinkTo(repository.spec, {}), spec: repository.spec }),
    menuAction('rename', () => void renameRepository(repository)),
    menuAction('permissions', () => openRepositoryPermissions(repository.spec, { owner: repository.owner })),
    menuAction('pathPermissions', () => openRepositoryPathPermissions(repository.spec)),
    menuAction('serverPermissions', () => openServerPermissions(repository.server)),
    menuAction('delete', () => void deleteRepository(repository), { label: 'Delete repository…' }),
  ]);
}

/** A deleted repository's menu: restoring it is all it offers until then, besides copying the name it had. */
export function deletedRepositoryMenu(repository: RepositorySummary): MenuEntry[] {
  return groupedMenu([menuAction('restore', () => void restoreRepository(repository), { label: 'Restore' }), copySubmenu('Repository', { name: repository.name })]);
}

/**
 * A server's menu in the home sidebar: an organization's (`organizationMenu`); this computer's or a server's copies a
 * server's name and link (not this computer's, which no other computer could open), adds it to the favorites listed
 * first or takes it out, and opens who may do what on it.
 */
export function serverMenu(server: string, favorite: boolean): MenuEntry[] {
  if (isOrganization(server)) return organizationMenu(server, favorite);
  return groupedMenu([
    server !== 'local' && copySubmenu('Server', { name: describeServer(server).label, link: formatLink({ kind: 'server', server }) }),
    favoriteToggle(server, favorite),
    menuAction('serverPermissions', () => openServerPermissions(server)),
  ]);
}

/**
 * An organization's menu in the home sidebar: adding it to the favorites listed first or taking it out, copying its
 * name and link, and who may do what on it.
 */
export function organizationMenu(server: string, favorite: boolean): MenuEntry[] {
  return groupedMenu([
    copySubmenu('Organization', { name: describeServer(server).label, link: formatLink({ kind: 'server', server }) }),
    favoriteToggle(server, favorite),
    menuAction('serverPermissions', () => openServerPermissions(server)),
  ]);
}

function favoriteToggle(server: string, favorite: boolean): GroupedEntry {
  return favorite ? menuAction('unfavorite', () => void setFavoriteServer(server, false)) : menuAction('favorite', () => void setFavoriteServer(server, true));
}
