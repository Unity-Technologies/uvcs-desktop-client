import { describe, expect, it } from 'vitest';
import { deletingChangesetsOf, undeleteArgs } from './undeleteArgs';

const revision = { revisionId: 18, repository: 'game@local' };

describe('undeleteArgs', () => {
  it('restores the revision the deletion removed at its absolute path in the workspace', () => {
    expect(undeleteArgs('/ws', { revision, path: 'src/Enemy.cs' }, undefined, 'darwin')).toEqual(['undelete', 'revid:18', '/ws/src/Enemy.cs']);
  });

  it('names the revision by its bare id: cm undelete refuses any spec that names a repository', () => {
    const [, spec] = undeleteArgs('/ws', { revision: { revisionId: 24, repository: 'AcmeStudio@unity' }, path: 'docs' }, undefined, 'linux');
    expect(spec).toBe('revid:24');
  });

  it('writes Windows paths on Windows', () => {
    expect(undeleteArgs('C:\\wkspaces\\game', { revision, path: 'src/Enemy.cs' }, undefined, 'win32')).toEqual(['undelete', 'revid:18', 'C:\\wkspaces\\game\\src\\Enemy.cs']);
  });

  it('keeps spaces and accents as they are: one argument, whatever the name', () => {
    expect(undeleteArgs('/ws', { revision, path: 'notes/Café menú.txt' }, undefined, 'linux')).toEqual(['undelete', 'revid:18', '/ws/notes/Café menú.txt']);
  });

  it('refuses a path that leads out of the workspace, as the renderer is not trusted', () => {
    expect(() => undeleteArgs('/ws', { revision, path: '../elsewhere/a.cs' }, undefined, 'linux')).toThrow('outside the workspace');
    expect(() => undeleteArgs('/ws', { revision, path: '/etc/passwd' }, undefined, 'linux')).toThrow('outside the workspace');
    expect(() => undeleteArgs('C:\\ws', { revision, path: 'D:\\a.cs' }, undefined, 'win32')).toThrow('outside the workspace');
  });

  it('restores a deletion listed alone as its item in the parent of the changeset that deleted it', () => {
    const deletion = { itemId: 87, deletedIn: 12, repository: 'game@local' };

    expect(undeleteArgs('/ws', { revision: deletion, path: 'src/Enemy.cs' }, new Map([[12, 9]]), 'linux')).toEqual(['undelete', 'itemid:87#cs:9', '/ws/src/Enemy.cs']);
    expect(() => undeleteArgs('/ws', { revision: deletion, path: 'src/Enemy.cs' }, new Map(), 'linux')).toThrow("The changeset before cs:12 wasn't read.");
  });
});

describe('deletingChangesetsOf', () => {
  it('names each deleting changeset once, and none for a revision known by its id', () => {
    const restores = [
      { revision: { itemId: 87, deletedIn: 12, repository: 'game@local' }, path: 'a' },
      { revision: { itemId: 88, deletedIn: 12, repository: 'game@local' }, path: 'b' },
      { revision: { itemId: 89, deletedIn: 30, repository: 'game@local' }, path: 'c' },
      { revision, path: 'd' },
    ];

    expect(deletingChangesetsOf(restores)).toEqual([12, 30]);
  });
});
