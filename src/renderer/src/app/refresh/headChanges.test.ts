import { describe, expect, it } from 'vitest';
import type { IncomingSummary } from '@shared/domain/incoming';
import { branchHeadMovedOnServer, loadedChangesetChanged, workspaceInfoKeyMoved } from './headChanges';

const onMain = (loadedChangeset: number) => ({ selector: { kind: 'branch' as const, name: '/main' }, loadedChangeset });
const summary = (loadedChangeset: number, headChangeset: number): IncomingSummary => ({
  branch: '/main',
  loadedChangeset,
  headChangeset,
  changesetCount: headChangeset - loadedChangeset,
  countCapped: false,
  authors: [],
});

describe('workspaceInfoKeyMoved', () => {
  const onTask = { selector: { kind: 'branch' as const, name: '/main/task' }, loadedChangeset: 4 };

  it('moves selector keys on a switch only', () => {
    expect(workspaceInfoKeyMoved('selector', onMain(3), onMain(4))).toBe(false);
    expect(workspaceInfoKeyMoved('selector', onMain(4), onTask)).toBe(true);
  });

  it('moves keys of where the workspace stands on a checkin, an update or a switch', () => {
    expect(workspaceInfoKeyMoved('loadedChangeset', onMain(3), onMain(3))).toBe(false);
    expect(workspaceInfoKeyMoved('loadedChangeset', onMain(3), onMain(4))).toBe(true);
    expect(workspaceInfoKeyMoved('loadedChangeset', onMain(4), onTask)).toBe(true);
  });
});

describe('loadedChangesetChanged', () => {
  it('tells checkins, updates and switches from rewrites that load the same thing', () => {
    expect(loadedChangesetChanged(onMain(3), onMain(3))).toBe(false);
    expect(loadedChangesetChanged(onMain(3), onMain(4))).toBe(true);
    expect(loadedChangesetChanged(onMain(3), { selector: { kind: 'branch', name: '/main/task' }, loadedChangeset: 3 })).toBe(true);
  });

  it('tells a switch between shelves, which load no changeset', () => {
    const onShelve = (name: string) => ({ selector: { kind: 'shelve' as const, name }, loadedChangeset: null });
    expect(loadedChangesetChanged(onShelve('2'), onShelve('2'))).toBe(false);
    expect(loadedChangesetChanged(onShelve('2'), onShelve('3'))).toBe(true);
    expect(loadedChangesetChanged(onMain(3), onShelve('3'))).toBe(true);
  });
});

describe('branchHeadMovedOnServer', () => {
  it('spots checkins by others', () => {
    expect(branchHeadMovedOnServer(summary(3, 3), summary(3, 5))).toBe(true);
    expect(branchHeadMovedOnServer(summary(3, 5), summary(3, 5))).toBe(false);
  });

  it('leaves our own checkins and updates, which refresh everything anyway', () => {
    expect(branchHeadMovedOnServer(summary(3, 3), summary(4, 4))).toBe(false);
    expect(branchHeadMovedOnServer(summary(3, 5), summary(5, 5))).toBe(false);
  });

  it('spots checkins by others in a partial workspace, whose own checkins leave nothing to bring', () => {
    const partial = (headChangeset: number, itemCount: number): IncomingSummary => ({ branch: '/main', partial: true, headChangeset, itemCount });
    expect(branchHeadMovedOnServer(partial(3, 0), partial(5, 2))).toBe(true);
    expect(branchHeadMovedOnServer(partial(5, 2), partial(5, 2))).toBe(false);
    expect(branchHeadMovedOnServer(partial(3, 0), partial(4, 0))).toBe(false);
    expect(branchHeadMovedOnServer(partial(3, 0), summary(3, 5))).toBe(false);
    expect(branchHeadMovedOnServer(summary(3, 3), partial(5, 2))).toBe(false);
  });

  it('sees nothing move off a branch', () => {
    const nothing = { branch: null, changesetCount: 0, countCapped: false, authors: [] } as const satisfies IncomingSummary;
    expect(branchHeadMovedOnServer(nothing, summary(3, 5))).toBe(false);
    expect(branchHeadMovedOnServer(summary(3, 5), nothing)).toBe(false);
  });
});

describe('branchHeadMovedOnServer for a workspace that has downloaded nothing', () => {
  const nothingDownloaded = (headChangeset: number): IncomingSummary => ({ branch: '/main', nothingDownloaded: true, headChangeset });

  it('tells someone else checked in: the workspace still stands at changeset 0', () => {
    expect(branchHeadMovedOnServer(nothingDownloaded(40), nothingDownloaded(41))).toBe(true);
    expect(branchHeadMovedOnServer(summary(0, 0), nothingDownloaded(1))).toBe(true);
    expect(branchHeadMovedOnServer(nothingDownloaded(40), nothingDownloaded(40))).toBe(false);
  });
});
