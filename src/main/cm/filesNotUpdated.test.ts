import { describe, expect, it } from 'vitest';
import { readFilesNotUpdated } from './filesNotUpdated';

// Outputs captured from `cm` 11.0.16 on Windows, a file held open by another program.
const WORKSPACE = 'C:\\Users\\me\\wk';
const IN_USE = (path: string): string => `The process cannot access the file '${path}' because it is being used by another process.`;
const SHIP = 'c:\\Users\\me\\wk\\Assets\\Art\\Ship.png';

describe('readFilesNotUpdated', () => {
  it('reads the files `cm update` and `cm switch` list at the end, their path relative to the workspace', () => {
    const output = [
      '\r- Calculating    [####################] 100%  9/9 bytes - 3/3 \r',
      'Unity VCS is updating your workspace. Wait a moment, please...',
      `Error updating '${SHIP}': ${IN_USE(SHIP)}`,
      `Error updating 'c:\\Users\\me\\wk\\Docs\\README.md': Access to the path is denied.`,
    ].join('\n');

    expect(readFilesNotUpdated(output, WORKSPACE, 'win32')).toEqual([
      { path: 'Assets/Art/Ship.png', reason: 'inUse', message: 'The process cannot access the file because it is being used by another process.' },
      { path: 'Docs/README.md', reason: 'other', message: 'Access to the path is denied.' },
    ]);
  });

  it("reads `cm partial update`'s lines: the OS's message alone, and a file changed here", () => {
    const output = [
      'Unity VCS is updating your workspace. Wait a moment, please...',
      "The item won't be downloaded because it is already changed (checked-out, locally changed, deleted, moved or reverted) in the workspace: 'Assets\\Scripts\\Player.cs'. Please undo or checkin the local change and retry the operation.",
      IN_USE(SHIP),
    ].join('\n');

    expect(readFilesNotUpdated(output, WORKSPACE, 'win32')).toEqual([
      { path: 'Assets/Scripts/Player.cs', reason: 'changedHere', message: 'You changed this file here.' },
      { path: 'Assets/Art/Ship.png', reason: 'inUse', message: 'The process cannot access the file because it is being used by another process.' },
    ]);
  });

  it('names a file once when a switch prints its failure twice', () => {
    const output = [`Error updating ${SHIP}. ${IN_USE(SHIP)}`, `Error updating '${SHIP}': ${IN_USE(SHIP)}`].join('\n');

    expect(readFilesNotUpdated(output, WORKSPACE, 'win32')?.map((file) => file.path)).toEqual(['Assets/Art/Ship.png']);
  });

  it('reads paths on macOS and Linux', () => {
    const output = `Error updating '/home/me/wk/src/app.ts': Permission denied`;

    expect(readFilesNotUpdated(output, '/home/me/wk', 'linux')).toEqual([{ path: 'src/app.ts', reason: 'other', message: 'Permission denied' }]);
  });

  it('is null when the whole command was refused', () => {
    const locked = [
      'Error: The operation cannot start because some files or directories are locked by another program. Please close the program and try again.',
      'Assets\\Art\\Ship.png (used by Windows PowerShell 5.1, powershell.exe, 40140)',
    ].join('\n');
    const inTheWay = "Error: Cannot create 'c:\\Users\\me\\wk\\Assets\\Audio' because a file or directory with the same name already exists.";

    expect(readFilesNotUpdated(locked, WORKSPACE, 'win32')).toBeNull();
    expect(readFilesNotUpdated(inTheWay, WORKSPACE, 'win32')).toBeNull();
  });

  it('is null when a failure quotes a workspace path for another reason', () => {
    const merge = `The update operation detected conflicts with '${SHIP}'. The operation cannot continue since it was run with the --dontmerge option.`;
    const progress = `Processing directory operations '${SHIP}'...`;

    expect(readFilesNotUpdated(merge, WORKSPACE, 'win32')).toBeNull();
    expect(readFilesNotUpdated(progress, WORKSPACE, 'win32')).toBeNull();
  });

  it('is null when no file in the workspace is named', () => {
    expect(readFilesNotUpdated('The update operation detected conflicts.', WORKSPACE, 'win32')).toBeNull();
    expect(readFilesNotUpdated(`Error updating 'D:\\other\\a.txt': ${IN_USE('D:\\other\\a.txt')}`, WORKSPACE, 'win32')).toBeNull();
  });
});
