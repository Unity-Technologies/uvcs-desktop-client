import { AppWindow, Command as CommandIcon, Info, Keyboard, Link, PanelLeft, Percent, RefreshCw, Settings, ZoomIn, ZoomOut } from 'lucide-react';
import { useMemo } from 'react';
import { api } from '../../api/client';
import { openAboutDialog } from '../about/AboutDialog';
import { askAndOpenLink } from '../links/askAndOpenLink';
import { openSettingsDialog } from '../settings/SettingsDialog';
import { checkForUpdates } from '../updates/updateStore';
import { toggleSidebar, useSidebarCollapsed } from '../shell/sidebarStore';
import { useCommandPalette } from './commandPaletteStore';
import { useCommands, type Command } from './commandStore';
import { fileListViewCommands } from './fileListViewCommands';
import { useFileListViewStore } from '../../components/fileListViewStore';
import { runWhileDiffExpanded } from '../../components/diffExpansionStore';
import { openShortcutsDialog } from './ShortcutsDialog';
import { hotkey, hotkeys } from '../../lib/shortcutRegistry';
import { useShortcut } from '../../lib/useShortcut';
import { useKeymap } from '../../lib/keymapStore';

/** Commands available everywhere, including the home screen. */
export function useAppCommands(): void {
  const rail = useSidebarCollapsed();
  const fileListView = useFileListViewStore();
  const keymap = useKeymap();
  const commands = useMemo<Command[]>(
    () => [
      { id: 'app.settings', group: 'App', label: 'Settings', icon: Settings, shortcut: hotkey('settings'), run: openSettingsDialog },
      {
        id: 'app.commandPalette',
        group: 'App',
        label: 'Show command palette',
        icon: CommandIcon,
        run: () => useCommandPalette.getState().setOpen(true),
      },
      {
        id: 'app.shortcuts',
        group: 'App',
        label: 'Keyboard shortcuts',
        icon: Keyboard,
        keywords: ['keys', 'hotkeys', 'help'],
        shortcut: hotkey('shortcuts'),
        run: openShortcutsDialog,
      },
      {
        id: 'app.sidebar',
        group: 'App',
        label: rail ? 'Expand sidebar' : 'Collapse sidebar',
        icon: PanelLeft,
        keywords: ['rail', 'collapse', 'expand', 'navigation'],
        shortcut: hotkey('toggleSidebar'),
        // While a diff is expanded, it only gives the window back: the sidebar the user asked for shows as it was.
        run: () => runWhileDiffExpanded('toggleSidebar', toggleSidebar),
      },
      {
        id: 'app.newWindow',
        group: 'App',
        label: 'New window',
        icon: AppWindow,
        keywords: ['window'],
        shortcut: hotkey('newWindow'),
        run: () => void api.windows.openHome(),
      },
      {
        id: 'app.openLink',
        group: 'App',
        label: 'Open link…',
        icon: Link,
        keywords: ['uvcs', 'plastic', 'url', 'paste'],
        run: () => void askAndOpenLink(),
      },
      // The page binds the zoom keys: Electron registers no menu accelerator in a window without a frame (Windows').
      { id: 'app.zoomIn', group: 'App', label: 'Zoom in', icon: ZoomIn, keywords: ['bigger', 'larger'], shortcut: hotkey('zoomIn'), run: zoomIn },
      { id: 'app.zoomOut', group: 'App', label: 'Zoom out', icon: ZoomOut, keywords: ['smaller'], shortcut: hotkey('zoomOut'), run: zoomOut },
      {
        id: 'app.actualSize',
        group: 'App',
        label: 'Zoom to 100%',
        icon: Percent,
        keywords: ['actual size', 'reset zoom'],
        shortcut: hotkey('actualSize'),
        run: zoomToActualSize,
      },
      { id: 'app.about', group: 'App', label: 'About Unity Version Control', icon: Info, keywords: ['version'], run: openAboutDialog },
      {
        id: 'app.checkForUpdates',
        group: 'App',
        label: 'Check for updates',
        icon: RefreshCw,
        keywords: ['upgrade', 'version', 'new'],
        run: () => void checkForUpdates(),
      },
      ...fileListViewCommands(fileListView, fileListView),
    ],
    [keymap, rail, fileListView],
  );
  useCommands(commands);
  // The other keys of the sheet (⌘/) and of zooming in (⌘=, no Shift): a command runs from one key.
  useShortcut(hotkeys('shortcuts')[1], openShortcutsDialog);
  useShortcut(hotkeys('zoomIn')[1], zoomIn);
}

function zoomIn(): void {
  void api.windows.zoom('in');
}

function zoomOut(): void {
  void api.windows.zoom('out');
}

function zoomToActualSize(): void {
  void api.windows.zoom('reset');
}
