import { fakeApi } from '../../testing/fakeWindow';
import { describe, expect, it, vi } from 'vitest';

// The workspace menu's modules read the platform as they load.

import { repositoryPlace } from '@shared/domain/place';
import type { WorkspaceSummary } from '@shared/domain/workspace';
import { isSubmenu, type Action, type MenuEntry } from '../../lib/actions';
import { hotkey } from '../../lib/shortcutRegistry';
import { DEFAULT_SETTINGS } from '@shared/domain/settings';
import { missingWorkspaceMenu, organizationMenu, repositoryMenu, serverMenu, workspaceMenu } from './homeMenus';

const game: WorkspaceSummary = { name: 'game', path: '/wk/game', guid: 'guid-game' };

const entry = (menu: MenuEntry[], id: string): Action | undefined =>
  menu.find((item): item is Action => typeof item === 'object' && !isSubmenu(item) && item.id === id);

describe('workspaceMenu', () => {
  it('opens the workspace here, or in a new window with the keys that do it from the row', () => {
    const open = vi.fn();
    const menu = workspaceMenu(game, open);

    entry(menu, 'openWorkspace')!.run();
    entry(menu, 'openInNewWindow')!.run();

    expect(open.mock.calls).toEqual([
      ['/wk/game', 'here'],
      ['/wk/game', 'newWindow'],
    ]);
    expect(entry(menu, 'openInNewWindow')!.shortcut).toBe(hotkey('workspaceInNewWindow'));
  });

  it("offers no new window for a workspace whose folder is gone: there's nothing to work on beside another", () => {
    expect(entry(missingWorkspaceMenu(game, vi.fn()), 'openInNewWindow')).toBeUndefined();
  });
});

describe('repositoryMenu', () => {
  const repository = { id: '1', name: 'game', server: 'local', owner: 'ana', spec: 'game@local' };

  it('explores the repository first, here or in a new window, then offers a workspace of it', () => {
    const menu = repositoryMenu(repository, () => {});
    expect(menu.flatMap((item) => (typeof item === 'object' && 'id' in item ? [item.id] : [])).slice(0, 3)).toEqual(['explore', 'exploreInNewWindow', 'newWorkspace']);

    fakeApi.answer('windows.openPlace', async () => undefined);
    entry(menu, 'exploreInNewWindow')!.run();
    expect(fakeApi.calls()).toEqual([{ method: 'windows.openPlace', args: [repositoryPlace('game@local')] }]);
  });
});

describe('organizationMenu', () => {
  it('adds an organization to the favorites, or takes a favorite out', async () => {
    fakeApi.answer('settings.setFavoriteServer', async () => DEFAULT_SETTINGS);

    await entry(organizationMenu('acme@unity', false), 'favorite')!.run();
    await entry(organizationMenu('acme@unity', true), 'unfavorite')!.run();

    expect(fakeApi.calls()).toEqual([
      { method: 'settings.setFavoriteServer', args: ['acme@unity', true] },
      { method: 'settings.setFavoriteServer', args: ['acme@unity', false] },
    ]);
  });

  it('offers only the one that applies', () => {
    expect(entry(organizationMenu('acme@unity', false), 'unfavorite')).toBeUndefined();
    expect(entry(organizationMenu('acme@unity', true), 'favorite')).toBeUndefined();
  });
});

describe('serverMenu', () => {
  it('adds this computer or a server to the favorites, or takes it out', async () => {
    fakeApi.answer('settings.setFavoriteServer', async () => DEFAULT_SETTINGS);

    await entry(serverMenu('local', false), 'favorite')!.run();
    await entry(serverMenu('build:8087', true), 'unfavorite')!.run();

    expect(fakeApi.calls()).toEqual([
      { method: 'settings.setFavoriteServer', args: ['local', true] },
      { method: 'settings.setFavoriteServer', args: ['build:8087', false] },
    ]);
  });

  it("gives an organization the organization's menu", () => {
    expect(serverMenu('acme@unity', false).length).toBe(organizationMenu('acme@unity', false).length);
  });

  it("copies a server's name and link, but not this computer's, which no other computer could open", () => {
    const copyOf = (menu: MenuEntry[]) => menu.find((item) => typeof item === 'object' && isSubmenu(item));
    expect(copyOf(serverMenu('build:8087', false))).toBeDefined();
    expect(copyOf(serverMenu('local', false))).toBeUndefined();
  });

  it('opens the permissions of this computer or a server', () => {
    expect(entry(serverMenu('local', false), 'serverPermissions')).toBeDefined();
    expect(entry(serverMenu('build:8087', false), 'serverPermissions')).toBeDefined();
  });
});
