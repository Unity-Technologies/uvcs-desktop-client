import type { ShortcutId } from '@shared/shortcuts/shortcutRegistry';

/** The rows always under the next step, each the command it runs. */
export type WorkspaceShortcutId = 'newBranch' | 'openInEditor' | 'openInFileManager';

/** One of them, as `WorkspaceShortcuts` draws it. */
export interface WorkspaceShortcutRow {
  id: WorkspaceShortcutId;
  title: string;
  /** The menu that holds the same command, for the row's second line. */
  menu: 'Branch' | 'File';
  shortcutId: ShortcutId;
  button: string;
  buttonTip: string;
}

interface WorkspaceShortcutPlace {
  /** The user's editor, when one is known. */
  editor: { name: string; opensFolders: boolean } | undefined;
  /** "Finder", "Explorer", "your file manager" (`fileManagerName`). */
  fileManager: string;
  /** "Open in Finder" (`openInFileManagerLabel`). */
  openInFileManager: string;
}

/**
 * The rows under the next step: start a new task on a branch, which Changes always offers to keep the workflow in
 * view; open the workspace in the user's editor, only one that opens folders; and in the OS's file manager.
 */
export function workspaceShortcutRowsOf({ editor, fileManager, openInFileManager }: WorkspaceShortcutPlace): WorkspaceShortcutRow[] {
  const rows: WorkspaceShortcutRow[] = [
    { id: 'newBranch', title: 'Start a new task on its own branch', menu: 'Branch', shortcutId: 'newBranch', button: 'New branch…', buttonTip: 'New branch' },
  ];
  if (editor?.opensFolders) {
    rows.push({ id: 'openInEditor', title: `Open the workspace in ${editor.name}`, menu: 'File', shortcutId: 'openInEditor', button: 'Open', buttonTip: `Open in ${editor.name}` });
  }
  rows.push({ id: 'openInFileManager', title: `See the workspace's files in ${fileManager}`, menu: 'File', shortcutId: 'openInFileManager', button: 'Open', buttonTip: openInFileManager });
  return rows;
}

/** A row's second line: where else it's done, its menu and its keys ("File menu or ⇧⌘A"), or the menu alone once its keys are taken off. */
export function howElseOf(menu: string, keys: string | undefined): { words: string; keys?: string } {
  return keys ? { words: `${menu} menu or`, keys } : { words: `Also in the ${menu} menu` };
}
