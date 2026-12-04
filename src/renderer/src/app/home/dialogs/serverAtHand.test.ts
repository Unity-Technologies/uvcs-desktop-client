import { describe, expect, it } from 'vitest';
import { repositoryPlace, workspacePlace } from '@shared/domain/place';
import { WELCOME } from '../homeSection';
import { serverAtHand } from './serverAtHand';

describe('serverAtHand', () => {
  it("is the explored repository's server", () => {
    expect(serverAtHand({ place: repositoryPlace('Racing/Game@acme@unity'), homeSection: WELCOME, workspaceServer: undefined })).toBe('acme@unity');
  });

  it("is the shown workspace's server, once read", () => {
    expect(serverAtHand({ place: workspacePlace('/work/game'), homeSection: { kind: 'server', server: 'other@cloud' }, workspaceServer: 'acme@cloud' })).toBe('acme@cloud');
    expect(serverAtHand({ place: workspacePlace('/work/game'), homeSection: WELCOME, workspaceServer: undefined })).toBeUndefined();
  });

  it('is the organization the home screen shows, before the workspace the window left', () => {
    expect(serverAtHand({ place: null, homeSection: { kind: 'server', server: 'acme@unity' }, workspaceServer: 'local' })).toBe('acme@unity');
  });

  it("is the left workspace's server on the home screen's welcome or All workspaces", () => {
    expect(serverAtHand({ place: null, homeSection: WELCOME, workspaceServer: 'acme@unity' })).toBe('acme@unity');
    expect(serverAtHand({ place: null, homeSection: { kind: 'all' }, workspaceServer: undefined })).toBeUndefined();
  });
});
