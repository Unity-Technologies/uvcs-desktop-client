import { describe, expect, it } from 'vitest';
import { treeChangeOf } from './treeChangeOf';

const windowsRoot = 'C:\\Work\\game';
const macRoot = '/Users/me/game';

describe('treeChangeOf', () => {
  it('reports an item by its `/`-separated workspace path: edited, or added, deleted or moved', () => {
    expect(treeChangeOf({ type: 'update', path: 'C:\\Work\\game\\src\\a.cs' }, windowsRoot, 'win32')).toEqual({ kind: 'item', path: 'src/a.cs', listingChanged: false });
    expect(treeChangeOf({ type: 'create', path: '/Users/me/game/src/new.cs' }, macRoot, 'darwin')).toEqual({ kind: 'item', path: 'src/new.cs', listingChanged: true });
    expect(treeChangeOf({ type: 'delete', path: '/Users/me/game/README.md' }, macRoot, 'darwin')).toEqual({ kind: 'item', path: 'README.md', listingChanged: true });
  });

  it('keeps a backslash in a macOS name, where it is an ordinary character', () => {
    expect(treeChangeOf({ type: 'update', path: '/Users/me/game/a\\b.txt' }, macRoot, 'darwin')).toEqual({ kind: 'item', path: 'a\\b.txt', listingChanged: false });
  });

  it('works for a workspace at the root of a drive, where the native watch doubles the separator', () => {
    expect(treeChangeOf({ type: 'update', path: 'D:\\\\src\\a.cs' }, 'D:\\', 'win32')).toEqual({ kind: 'item', path: 'src/a.cs', listingChanged: false });
    expect(treeChangeOf({ type: 'update', path: 'D:\\src\\a.cs' }, 'D:\\', 'win32')).toEqual({ kind: 'item', path: 'src/a.cs', listingChanged: false });
  });

  it('tells when the workspace folder itself went away', () => {
    expect(treeChangeOf({ type: 'delete', path: windowsRoot }, windowsRoot, 'win32')).toBe('rootGone');
    expect(treeChangeOf({ type: 'update', path: windowsRoot }, windowsRoot, 'win32')).toBeNull();
  });

  it('drops what is outside the workspace, a sibling with a longer name included', () => {
    expect(treeChangeOf({ type: 'update', path: 'C:\\Work\\game2\\a.cs' }, windowsRoot, 'win32')).toBeNull();
  });

  it('on Windows, refreshes everything for a name that may be an 8.3 short name, rather than open the disk to resolve it', () => {
    expect(treeChangeOf({ type: 'create', path: 'C:\\Work\\game\\PROGRA~1\\a.cs' }, windowsRoot, 'win32')).toEqual({ kind: 'lost' });
    expect(treeChangeOf({ type: 'update', path: 'C:\\Work\\game\\MYDOCU~2.TXT' }, windowsRoot, 'win32')).toEqual({ kind: 'lost' });
    expect(treeChangeOf({ type: 'update', path: 'C:\\Work\\game\\notes~draft.txt' }, windowsRoot, 'win32')).toEqual({ kind: 'item', path: 'notes~draft.txt', listingChanged: false });
    expect(treeChangeOf({ type: 'update', path: '/Users/me/game/backup~1' }, macRoot, 'darwin')).toEqual({ kind: 'item', path: 'backup~1', listingChanged: false });
  });
});
