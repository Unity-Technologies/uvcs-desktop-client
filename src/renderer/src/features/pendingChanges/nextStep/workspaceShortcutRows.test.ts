import { describe, expect, it } from 'vitest';
import { howElseOf, workspaceShortcutRowsOf } from './workspaceShortcutRows';

const place = { fileManager: 'Finder', openInFileManager: 'Open in Finder' };

describe('workspaceShortcutRowsOf, the rows under the next step', () => {
  it('always offers a new task first, then the editor and the file manager', () => {
    expect(workspaceShortcutRowsOf({ ...place, editor: { name: 'Visual Studio Code', opensFolders: true } })).toEqual([
      { id: 'newBranch', title: 'Start a new task on its own branch', menu: 'Branch', shortcutId: 'newBranch', button: 'New branch…', buttonTip: 'New branch' },
      { id: 'openInEditor', title: 'Open the workspace in Visual Studio Code', menu: 'File', shortcutId: 'openInEditor', button: 'Open', buttonTip: 'Open in Visual Studio Code' },
      { id: 'openInFileManager', title: "See the workspace's files in Finder", menu: 'File', shortcutId: 'openInFileManager', button: 'Open', buttonTip: 'Open in Finder' },
    ]);
  });

  it("leaves the editor out when there's none, or it opens files only", () => {
    const ids = (editor?: { name: string; opensFolders: boolean }) => workspaceShortcutRowsOf({ ...place, editor }).map(({ id }) => id);
    expect(ids()).toEqual(['newBranch', 'openInFileManager']);
    expect(ids({ name: 'Notepad', opensFolders: false })).toEqual(['newBranch', 'openInFileManager']);
  });

  it("names the OS's file manager as given", () => {
    expect(workspaceShortcutRowsOf({ editor: undefined, fileManager: 'Explorer', openInFileManager: 'Open in Explorer' }).at(-1)).toMatchObject({
      title: "See the workspace's files in Explorer",
      buttonTip: 'Open in Explorer',
    });
  });
});

describe('howElseOf', () => {
  it('names the menu and the keys, or the menu alone once the keys are taken off', () => {
    expect(howElseOf('File', 'mod+shift+a')).toEqual({ words: 'File menu or', keys: 'mod+shift+a' });
    expect(howElseOf('Branch', undefined)).toEqual({ words: 'Also in the Branch menu' });
  });
});
