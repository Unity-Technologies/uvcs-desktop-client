import { describe, expect, it } from 'vitest';
import type { WorkspaceSelector } from '@shared/domain/workspace';
import { choosesDownloads, choosesDownloadsFor, chooseDownloadsNote, downloadsWholeBranch, showsChooseDownloadsButton } from './workspaceDownloads';

const onBranch: WorkspaceSelector = { kind: 'branch', name: '/main' };

describe('choosesDownloads', () => {
  it('lets a partial workspace on a branch choose what it downloads', () => {
    expect(choosesDownloads('partial', onBranch)).toBe(true);
  });

  it("doesn't offer it to a partial workspace off a branch, nor while its selector is unknown", () => {
    for (const kind of ['changeset', 'label'] as const) {
      expect(choosesDownloads('partial', { kind, name: '12' })).toBe(false);
    }
    expect(choosesDownloads('partial', undefined)).toBe(false);
  });

  it('lets a standard workspace on a branch choose too: the first choice makes it partial', () => {
    expect(choosesDownloads('standard', onBranch)).toBe(true);
  });

  it("keeps a standard workspace on a changeset, label or shelve as it is: it's made partial only on a branch", () => {
    for (const kind of ['changeset', 'label', 'shelve'] as const) {
      expect(choosesDownloads('standard', { kind, name: '12' })).toBe(false);
    }
  });

  it('never offers it to a dynamic workspace, or one whose kind or selector is unknown', () => {
    expect(choosesDownloads('dynamic', onBranch)).toBe(false);
    expect(choosesDownloads(undefined, onBranch)).toBe(false);
    expect(choosesDownloads('standard', undefined)).toBe(false);
  });
});

describe('showsChooseDownloadsButton', () => {
  it('shows the button in a partial workspace, where choosing folders is everyday work', () => {
    expect(showsChooseDownloadsButton('partial')).toBe(true);
  });

  it('leaves it out of a standard workspace, where choosing makes it partial: that stays in its menu and the palette', () => {
    expect(showsChooseDownloadsButton('standard')).toBe(false);
    expect(showsChooseDownloadsButton('dynamic')).toBe(false);
    expect(showsChooseDownloadsButton(undefined)).toBe(false);
  });
});

describe('downloadsWholeBranch', () => {
  it('lets a partial workspace download its whole branch, which makes it standard', () => {
    expect(downloadsWholeBranch('partial', onBranch)).toBe(true);
  });

  it('never offers it to a standard or dynamic workspace, which already download everything, or an unknown one', () => {
    expect(downloadsWholeBranch('standard', onBranch)).toBe(false);
    expect(downloadsWholeBranch('dynamic', onBranch)).toBe(false);
    expect(downloadsWholeBranch(undefined, onBranch)).toBe(false);
  });

  it('waits for the branch it downloads to be known', () => {
    expect(downloadsWholeBranch('partial', undefined)).toBe(false);
  });
});

describe('chooseDownloadsNote', () => {
  it('tells a standard workspace what becoming partial changes', () => {
    expect(chooseDownloadsNote('standard')).toBe(
      'Applying makes this a partial workspace: only what you check stays on this computer, and it can’t merge until you download the whole branch again.',
    );
  });

  it('tells a partial workspace that what it removes stays on the server', () => {
    expect(chooseDownloadsNote('partial')).toBe('What you uncheck is removed from this computer. It stays on the server.');
  });

  it('says nothing to another kind, or while the kind is unknown', () => {
    expect(chooseDownloadsNote(undefined)).toBeNull();
    expect(chooseDownloadsNote('dynamic')).toBeNull();
  });
});

describe('choosesDownloadsFor', () => {
  const item = { isPrivate: false, added: false };

  it('offers it on a checked-in item of a partial workspace, an xlink or an item under one too', () => {
    expect(choosesDownloadsFor(item, 'partial')).toBe(true);
  });

  it('never in a standard workspace, where it would make it partial: that stays in its menu and the palette', () => {
    expect(choosesDownloadsFor(item, 'standard')).toBe(false);
    expect(choosesDownloadsFor(item, 'dynamic')).toBe(false);
    expect(choosesDownloadsFor(item, undefined)).toBe(false);
  });

  it('not on a private or added item, which the server tree the dialog shows does not hold', () => {
    expect(choosesDownloadsFor({ ...item, isPrivate: true }, 'partial')).toBe(false);
    expect(choosesDownloadsFor({ ...item, added: true }, 'partial')).toBe(false);
  });
});
