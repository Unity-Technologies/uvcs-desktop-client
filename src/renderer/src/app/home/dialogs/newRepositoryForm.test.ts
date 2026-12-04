import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { formProject, newRepositoryOf, newRepositoryWorkspace } from './newRepositoryForm';

const PROJECTS = ['Archived', 'Racing'];

describe('newRepositoryOf', () => {
  it("names the repository after the project picked, as cm creates it in a Unity organization", () => {
    expect(newRepositoryOf({ name: ' Game ', project: 'Racing', projects: PROJECTS, takenNames: [] })).toEqual({
      asksProject: true,
      fullName: 'Racing/Game',
      needsProject: false,
      nameTaken: false,
    });
  });

  it('needs a project picked in a Unity organization', () => {
    expect(newRepositoryOf({ name: 'Game', project: null, projects: PROJECTS, takenNames: [] })).toMatchObject({ asksProject: true, needsProject: true });
  });

  it('tells a name taken in the project picked, not one another project holds', () => {
    const takenNames = ['Racing/Game'];

    expect(newRepositoryOf({ name: 'Game', project: 'Racing', projects: PROJECTS, takenNames }).nameTaken).toBe(true);
    expect(newRepositoryOf({ name: 'Game', project: 'Archived', projects: PROJECTS, takenNames }).nameTaken).toBe(false);
  });

  it('creates the name as typed on a server without projects, whatever was picked before', () => {
    expect(newRepositoryOf({ name: 'tools', project: 'Racing', projects: [], takenNames: ['game'] })).toEqual({
      asksProject: false,
      fullName: 'tools',
      needsProject: false,
      nameTaken: false,
    });
  });
});

describe('formProject', () => {
  it('starts on the project the list shows', () => {
    expect(formProject(undefined, 'Racing', PROJECTS)).toBe('Racing');
  });

  it('starts on none for all projects, or a project the server no longer has', () => {
    expect(formProject(undefined, null, PROJECTS)).toBeNull();
    expect(formProject(undefined, 'Deleted', PROJECTS)).toBeNull();
  });

  it('takes the project picked over the one the list shows', () => {
    expect(formProject('Archived', 'Racing', PROJECTS)).toBe('Archived');
  });
});

describe('newRepositoryWorkspace', () => {
  const root = join('Users', 'me', 'wkspaces');
  const input = { repositoryName: '', typedName: undefined, workspaceNames: [], chosenPath: undefined, root };

  it('names nothing, and goes nowhere, until the repository is named', () => {
    expect(newRepositoryWorkspace(input)).toEqual({ name: '', nameTaken: false, path: '', ready: false });
  });

  it("is named after the repository, in a folder of that name", () => {
    expect(newRepositoryWorkspace({ ...input, repositoryName: ' game ' })).toEqual({ name: 'game', nameTaken: false, path: join(root, 'game'), ready: true });
  });

  it('takes a free name when a workspace already goes by the repository\'s', () => {
    const workspace = newRepositoryWorkspace({ ...input, repositoryName: 'game', workspaceNames: ['game'] });
    expect(workspace.name).not.toBe('game');
    expect(workspace.nameTaken).toBe(false);
  });

  it('takes the name typed, its folder following it, and says when another workspace has it', () => {
    expect(newRepositoryWorkspace({ ...input, repositoryName: 'game', typedName: 'game-art', workspaceNames: ['Game-Art'] })).toEqual({
      name: 'game-art',
      nameTaken: true,
      path: join(root, 'game-art'),
      ready: false,
    });
  });

  it('is not ready with a blank name typed, even with a folder chosen', () => {
    expect(newRepositoryWorkspace({ ...input, repositoryName: 'game', typedName: '  ', chosenPath: join('D:', 'work') }).ready).toBe(false);
  });

  it('is not ready without a folder', () => {
    expect(newRepositoryWorkspace({ ...input, repositoryName: 'game', chosenPath: '' }).ready).toBe(false);
  });

  it('keeps the folder chosen whatever the name', () => {
    expect(newRepositoryWorkspace({ ...input, repositoryName: 'game', typedName: 'other', chosenPath: join('D:', 'work') }).path).toBe(join('D:', 'work'));
  });
});
