import { describe, expect, it } from 'vitest';
import { xlinkConflictTargetOf } from './xlinkConflictTarget';

describe('xlinkConflictTargetOf', () => {
  it('reads the changeset and repository an xlink conflict side points to', () => {
    expect(xlinkConflictTargetOf('Changed Xlink to: xlink:Shaders:/@2@xlink-conflicts-shaders@local')).toEqual({
      repository: 'xlink-conflicts-shaders@local',
      folder: '/',
      changeset: 2,
    });
  });

  it('reads the folder of a partial xlink', () => {
    expect(xlinkConflictTargetOf('Changed Xlink to: xlink:Water:/Shaders/Water@15@shaders@local')).toEqual({ repository: 'shaders@local', folder: '/Shaders/Water', changeset: 15 });
  });

  it('reads a name with spaces and a folder with accents', () => {
    expect(xlinkConflictTargetOf('Changed Xlink to: xlink:Core Shaders:/Água/Ríos@4@shaders@local')).toEqual({ repository: 'shaders@local', folder: '/Água/Ríos', changeset: 4 });
  });

  it('keeps a server with a port, and a cloud organization', () => {
    expect(xlinkConflictTargetOf('Changed Xlink to: xlink:Lib:/@7@lib@build.acme.com:8087')?.repository).toBe('lib@build.acme.com:8087');
    expect(xlinkConflictTargetOf('Changed Xlink to: xlink:Lib:/@7@lib@acme@cloud')?.repository).toBe('lib@acme@cloud');
  });

  it('leaves the changeset out where cm names it by its GUID, once a directory decision is applied', () => {
    const stored = 'Changed Xlink to: xlink:6ceb4bb0-2ea0-4acf-a559-1466d71689a1:Shaders:/@9d5b9d0d-9315-49e9-9f2c-454b05509a0a@xlink-probe-shaders@local';
    expect(xlinkConflictTargetOf(stored)).toEqual({ repository: 'xlink-probe-shaders@local', folder: '/' });
  });

  it('reads the spec whatever language cm wrote its words in', () => {
    expect(xlinkConflictTargetOf('Xlink cambiado a: xlink:Fonts:/@3@fonts@local')).toEqual({ repository: 'fonts@local', folder: '/', changeset: 3 });
  });

  it('reads nothing from another kind of side', () => {
    expect(xlinkConflictTargetOf('Modified /Packages/Engine/Runtime/Legacy.cs')).toBeUndefined();
  });
});
