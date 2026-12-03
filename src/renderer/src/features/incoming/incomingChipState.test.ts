import { describe, expect, it } from 'vitest';
import type { BranchIncoming, BranchIncomingChanges, IncomingChanges, PartialIncoming, PartialIncomingChanges, PartialIncomingItem } from '@shared/domain/incoming';
import { nextProgressBar, SWEEP } from '../../app/operations/progressBar';
import type { Changeset } from '@shared/domain/changeset';
import { cardChangesets, cardCheck, cardItems, cardFailed, cardReadsNewest, chipCount, chipLabel, chipReadsIncomingChanges, chipUpdateStep, incomingChipState, knownIncomingSummary } from './incomingChipState';

const summary = (changesetCount: number, countCapped = false): BranchIncoming => ({
  branch: '/main',
  loadedChangeset: 10,
  headChangeset: 10 + changesetCount,
  changesetCount,
  countCapped,
  authors: [],
});
const changes = (conflicts: number, blocked = 0, headChangeset = 13): BranchIncomingChanges => ({
  ...summary(3),
  moreChangesets: false,
  headChangeset,
  changesets: [],
  files: [],
  conflicts: Array.from({ length: conflicts }, (_, index) => ({ path: `f${index}`, isBinary: false, baseRevisionId: 1, incomingRevisionId: 2, repository: 'game@local' })),
  blockedPaths: Array.from({ length: blocked }, (_, index) => `b${index}`),
});

describe('incomingChipState', () => {
  it('shows nothing when up to date or not on a branch', () => {
    expect(incomingChipState(summary(0), undefined, undefined)).toBeNull();
    expect(incomingChipState({ branch: null, changesetCount: 0, countCapped: false, authors: [] }, undefined, undefined)).toBeNull();
    expect(incomingChipState(undefined, undefined, undefined)).toBeNull();
  });

  it('offers the new changesets once they are known not to collide with local changes', () => {
    expect(incomingChipState(summary(3), undefined, undefined)).toEqual({ kind: 'incoming', branch: '/main', count: 3, countCapped: false, checked: false });
    expect(incomingChipState(summary(3), changes(0), undefined)).toEqual({ kind: 'incoming', branch: '/main', count: 3, countCapped: false, checked: true });
  });

  it('counts files changed on both sides, and local changes the branch deleted or moved, as conflicts', () => {
    expect(incomingChipState(summary(3), changes(2, 1), undefined)).toEqual({
      kind: 'conflicts',
      branch: '/main',
      count: 3,
      countCapped: false,
      conflictCount: 3,
      mergeCount: 2,
      blockedCount: 1,
    });
  });

  it('ignores changes read for an older head', () => {
    expect(incomingChipState(summary(3), changes(2, 0, 12), undefined)).toEqual({ kind: 'incoming', branch: '/main', count: 3, countCapped: false, checked: false });
  });

  it('carries a count the check stopped at', () => {
    expect(incomingChipState(summary(100, true), undefined, undefined)).toEqual({ kind: 'incoming', branch: '/main', count: 100, countCapped: true, checked: false });
  });

  it('shows the stage of a running update, even when nothing was incoming', () => {
    const progress = { stage: 'downloading' as const, stageLabel: 'Downloading', current: 1, total: 4, bytesDone: 1024, bytesTotal: 4096, fraction: 0.25 };
    const running = { id: '1', workspacePath: '/w', kind: 'update' as const, title: 'Updating workspace', progress, bar: nextProgressBar(SWEEP, progress, 0) };
    expect(incomingChipState(summary(0), undefined, running)).toEqual({ kind: 'updating', stage: '25% · 1 of 4 files', ring: 0.25 });
    expect(incomingChipState(summary(3), undefined, { ...running, progress: null, bar: SWEEP })).toEqual({ kind: 'updating', stage: 'Starting', ring: null });
  });

  it('ignores other operations', () => {
    const running = { id: '1', workspacePath: '/w', kind: 'switch' as const, title: 'Switching to /main/task', progress: null, bar: SWEEP };
    expect(incomingChipState(summary(0), undefined, running)).toBeNull();
  });
});

describe('chipReadsIncomingChanges', () => {
  it('reads what collides up front while the check counted every changeset, to warn about conflicts without a hover', () => {
    expect(chipReadsIncomingChanges(summary(3), false)).toBe(true);
    expect(chipReadsIncomingChanges(summary(99), false)).toBe(true);
  });

  it('waits for the card to be pinned once the check stopped counting: a hover never starts the diff of that many changesets', () => {
    expect(chipReadsIncomingChanges(summary(100, true), false)).toBe(false);
    expect(chipReadsIncomingChanges(summary(100, true), true)).toBe(true);
  });

  it('reads nothing when nothing came in', () => {
    expect(chipReadsIncomingChanges(summary(0), true)).toBe(false);
    expect(chipReadsIncomingChanges(undefined, true)).toBe(false);
  });
});

const listed = (count: number, head = 13): Changeset[] => Array.from({ length: count }, (_, index) => ({ id: head - index }) as Changeset);

describe('the incoming card', () => {
  it('lists the newest of the incoming changes already read for the same head, without a read of its own', () => {
    const read = { ...changes(0), changesets: listed(7) };
    expect(cardChangesets(summary(3), read, undefined)?.map((one) => one.id)).toEqual([13, 12, 11, 10, 9]);
    expect(cardReadsNewest(summary(3), read, true)).toBe(false);
  });

  it('reads its newest only past the count, while open, when nothing was read for that head', () => {
    expect(cardReadsNewest(summary(100, true), undefined, true)).toBe(true);
    expect(cardReadsNewest(summary(100, true), undefined, false)).toBe(false);
    expect(cardReadsNewest(summary(3), undefined, true)).toBe(false);
    expect(cardChangesets(summary(100, true), undefined, listed(5, 110))?.map((one) => one.id)).toEqual([110, 109, 108, 107, 106]);
  });

  it('waits while neither is in', () => {
    expect(cardChangesets(summary(3), undefined, undefined)).toBeUndefined();
    expect(cardChangesets(summary(3), changes(0, 0, 12), undefined)).toBeUndefined();
  });
});

describe('knownIncomingSummary', () => {
  const capped = summary(100, true);
  const read = (changesetCount: number, countCapped: boolean, headChangeset = capped.headChangeset): BranchIncomingChanges => ({
    ...changes(0, 0, headChangeset),
    changesetCount,
    countCapped,
    authors: ['ana', 'bob'],
  });

  it('counts with the incoming changes once they are in for the same head, which count further than the check', () => {
    expect(knownIncomingSummary(capped, read(150, false))).toMatchObject({ changesetCount: 150, countCapped: false, authors: ['ana', 'bob'] });
    expect(knownIncomingSummary(capped, read(200, true))).toMatchObject({ changesetCount: 200, countCapped: true });
  });

  it('keeps the check for another head, or while nothing else is in', () => {
    expect(knownIncomingSummary(capped, read(150, false, 90))).toBe(capped);
    expect(knownIncomingSummary(capped, undefined)).toBe(capped);
    expect(knownIncomingSummary(undefined, read(150, false))).toBeUndefined();
  });

  it('keeps the check when it knows as much', () => {
    expect(knownIncomingSummary(summary(3), { ...changes(0), changesetCount: 3 })).toMatchObject({ changesetCount: 3, countCapped: false });
  });

  it('says nothing is incoming once an update loaded the head the incoming changes were read for', () => {
    const beforeUpdate = changes(0);
    const afterUpdate: BranchIncoming = { ...summary(0), loadedChangeset: beforeUpdate.headChangeset, headChangeset: beforeUpdate.headChangeset };
    expect(knownIncomingSummary(afterUpdate, beforeUpdate)).toBe(afterUpdate);
    expect(incomingChipState(knownIncomingSummary(afterUpdate, beforeUpdate), beforeUpdate, undefined)).toBeNull();
  });

  it('counts with the check once the workspace loaded a changeset short of the head the incoming changes were read for', () => {
    const partway: BranchIncoming = { ...summary(1), loadedChangeset: 12, headChangeset: 13 };
    expect(knownIncomingSummary(partway, changes(0))).toBe(partway);
  });

  it('counts with the check when the incoming changes were read for another branch', () => {
    expect(knownIncomingSummary(summary(3), { ...changes(0), branch: '/main/task', changesetCount: 5 })).toEqual(summary(3));
  });
});

describe('cardFailed', () => {
  const none = { changes: false, newest: false };

  it('says so when the incoming changes it lists failed, below the count or pinned past it', () => {
    expect(cardFailed(summary(3), undefined, { open: true, pinned: false }, { ...none, changes: true })).toBe(true);
    expect(cardFailed(summary(100, true), undefined, { open: true, pinned: true }, { changes: true, newest: true })).toBe(true);
  });

  it('says so when its own read of the newest failed past the count', () => {
    expect(cardFailed(summary(100, true), undefined, { open: true, pinned: false }, { ...none, newest: true })).toBe(true);
  });

  it('keeps waiting while a read it waits on may still answer', () => {
    expect(cardFailed(summary(3), undefined, { open: true, pinned: false }, none)).toBe(false);
    expect(cardFailed(summary(100, true), undefined, { open: true, pinned: true }, { ...none, changes: true })).toBe(false);
    expect(cardFailed(summary(100, true), undefined, { open: true, pinned: false }, { ...none, changes: true })).toBe(false);
  });

  it('never fails once it has changesets to list', () => {
    const read = { ...changes(0), changesets: listed(3) };
    expect(cardFailed(summary(3), read, { open: true, pinned: false }, { changes: true, newest: true })).toBe(false);
  });
});

describe('knownIncomingSummary once Incoming read every page', () => {
  const capped = summary(100, true);
  const read = { ...changes(0, 0, capped.headChangeset), changesetCount: 200, countCapped: true, authors: ['ana'] };
  const pages = (count: number, more: boolean) => ({ changesets: listed(count), more });

  it('counts exactly what Incoming listed once no older page remains', () => {
    expect(knownIncomingSummary(capped, read, pages(462, false))).toMatchObject({ changesetCount: 462, countCapped: false });
  });

  it('keeps the count of the incoming changes while older pages remain', () => {
    expect(knownIncomingSummary(capped, read, pages(400, true))).toMatchObject({ changesetCount: 200, countCapped: true });
  });

  it('never lowers the count, and takes no pages read for another head', () => {
    expect(knownIncomingSummary(capped, read, pages(150, false))).toMatchObject({ changesetCount: 200, countCapped: true });
    expect(knownIncomingSummary(capped, { ...read, headChangeset: 90 }, pages(462, false))).toBe(capped);
  });
});

describe('cardCheck', () => {
  const hovered = { open: true, pinned: false };
  const pinned = { open: true, pinned: true };

  it('says past the count that a click checks the changes, while nothing checked them', () => {
    expect(cardCheck(summary(100, true), undefined, hovered, false)).toBe('unchecked');
  });

  it('says it is checking once pinned, and when the check failed', () => {
    expect(cardCheck(summary(100, true), undefined, pinned, false)).toBe('checking');
    expect(cardCheck(summary(100, true), undefined, pinned, true)).toBe('failed');
  });

  it('says nothing below the count, where the chip checked up front, or once this head was checked', () => {
    expect(cardCheck(summary(3), undefined, pinned, false)).toBeNull();
    expect(cardCheck(summary(100, true), { ...changes(0, 0, 110) }, pinned, false)).toBeNull();
  });
});

describe('in a partial workspace', () => {
  const partialSummary = (itemCount: number, headChangeset = 13): PartialIncoming => ({ branch: '/main', partial: true, headChangeset, itemCount });
  const item = (path: string, conflict = false): PartialIncomingItem => ({ kind: 'changed', path, isDirectory: false, conflict, loadedRevisionId: 1, headRevisionId: 2 });
  const partialChanges = (items: PartialIncomingItem[], headChangeset = 13): PartialIncomingChanges => ({ branch: '/main', partial: true, headChangeset, items });

  it('counts the items the head brings, and those changed locally too as conflicts', () => {
    const read = partialChanges([item('a.cs'), item('b.cs', true), item('c.cs', true)]);
    expect(incomingChipState(partialSummary(3), read, undefined)).toEqual({ kind: 'items', branch: '/main', count: 3, conflictCount: 2 });
    expect(incomingChipState(partialSummary(3), partialChanges([item('a.cs', true)], 12), undefined)).toEqual({ kind: 'items', branch: '/main', count: 3, conflictCount: 0 });
  });

  it('shows nothing when the head brings no item', () => {
    expect(incomingChipState(partialSummary(0), partialChanges([]), undefined)).toBeNull();
  });

  it('lists the first items read for the same head in the card, never changesets', () => {
    const read = partialChanges(['a', 'b', 'c', 'd', 'e', 'f'].map((path) => item(path)));
    expect(cardItems(partialSummary(6), read)?.map((one) => one.path)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(cardItems(partialSummary(6), partialChanges([item('a')], 12))).toBeUndefined();
    expect(cardItems(summary(3), read)).toBeUndefined();
    expect(cardChangesets(partialSummary(6), read, undefined)).toBeUndefined();
  });

  it('reads nothing more for the chip or the card: the check already compared the items', () => {
    expect(chipReadsIncomingChanges(partialSummary(3), true)).toBe(false);
    expect(cardReadsNewest(partialSummary(3), undefined, true)).toBe(false);
    expect(cardCheck(partialSummary(3), undefined, { pinned: true }, false)).toBeNull();
    expect(cardFailed(partialSummary(3), partialChanges([item('a')]), { open: true, pinned: true }, { changes: true, newest: true })).toBe(false);
  });

  it('keeps the check as the known summary', () => {
    expect(knownIncomingSummary(partialSummary(3), partialChanges([item('a')]))).toEqual(partialSummary(3));
  });
});

describe("the chip's words", () => {
  it("counts changesets, at least the check's when it stopped counting, and names the conflicts", () => {
    expect(chipLabel({ kind: 'incoming', branch: '/main', count: 2, countCapped: false, checked: true })).toBe('2 new changesets');
    expect(chipCount({ kind: 'incoming', branch: '/main', count: 100, countCapped: true, checked: false })).toBe('100+');
    expect(chipLabel({ kind: 'conflicts', branch: '/main', count: 3, countCapped: false, conflictCount: 1, mergeCount: 1, blockedCount: 0 })).toBe('3 new changesets, 1 conflict');
  });

  it('counts items in a partial workspace, and those changed locally too', () => {
    expect(chipLabel({ kind: 'items', branch: '/main', count: 1, conflictCount: 0 })).toBe('1 incoming item');
    expect(chipLabel({ kind: 'items', branch: '/main', count: 4, conflictCount: 2 })).toBe('4 incoming items, 2 conflicts');
    expect(chipCount({ kind: 'items', branch: '/main', count: 4, conflictCount: 2 })).toBe('4');
  });
});

describe('the chip of a workspace that has downloaded nothing', () => {
  const nothingDownloaded = { branch: '/main', nothingDownloaded: true, headChangeset: 432654 } as const;

  it('shows nothing and reads nothing: no count of the whole history, no diff from changeset 0', () => {
    expect(incomingChipState(nothingDownloaded, undefined, undefined)).toBeNull();
    expect(chipReadsIncomingChanges(nothingDownloaded, true)).toBe(false);
    expect(cardReadsNewest(nothingDownloaded, undefined, true)).toBe(false);
  });

  it('keeps the check as every screen counts it', () => {
    expect(knownIncomingSummary(nothingDownloaded, undefined)).toBe(nothingDownloaded);
  });
});

describe("chipUpdateStep, what the card's Update does with what it read again", () => {
  it('updates when nothing collides, and leads to Incoming when something does', () => {
    expect(chipUpdateStep(changes(0))).toEqual({ kind: 'update', read: changes(0) });
    expect(chipUpdateStep(changes(1))).toEqual({ kind: 'review', read: changes(1) });
    expect(chipUpdateStep(changes(0, 1))).toEqual({ kind: 'review', read: changes(0, 1) });
  });

  it('only keeps what it read off a branch or in a partial workspace', () => {
    const partial: PartialIncomingChanges = { branch: '/main', partial: true, headChangeset: 7, items: [] };
    expect(chipUpdateStep(partial)).toEqual({ kind: 'keep', read: partial });
    const offBranch: IncomingChanges = { branch: null, changesetCount: 0, countCapped: false, authors: [], changesets: [], moreChangesets: false, files: [], conflicts: [], blockedPaths: [] };
    expect(chipUpdateStep(offBranch)).toEqual({ kind: 'keep', read: offBranch });
  });

  it('does nothing for a workspace that has downloaded nothing: no chip shows, and Incoming offers its first update', () => {
    expect(chipUpdateStep({ branch: '/main', nothingDownloaded: true, headChangeset: 432654 })).toEqual({ kind: 'nothing' });
  });
});
