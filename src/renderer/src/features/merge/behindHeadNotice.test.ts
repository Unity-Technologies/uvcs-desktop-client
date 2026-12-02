import { describe, expect, it } from 'vitest';
import type { IncomingSummary } from '@shared/domain/incoming';
import { behindHeadNotice } from './behindHeadNotice';

const behind = (changesetCount: number, countCapped = false): IncomingSummary => ({ branch: '/main', loadedChangeset: 10, headChangeset: 10 + changesetCount, changesetCount, countCapped, authors: [] });

describe('behindHeadNotice', () => {
  it('counts how far behind its branch the workspace merged into is', () => {
    expect(behindHeadNotice(behind(3))).toBe('Your workspace is 3 changesets behind /main. Update first to merge into the latest version.');
    expect(behindHeadNotice(behind(100, true))).toBe('Your workspace is 100+ changesets behind /main. Update first to merge into the latest version.');
  });

  it('says a workspace that has downloaded nothing has nothing of its branch, without counting it', () => {
    expect(behindHeadNotice({ branch: '/main', nothingDownloaded: true, headChangeset: 432654 })).toBe(
      'Your workspace has nothing downloaded from /main yet. Update first to merge into the latest version.',
    );
  });

  it('says nothing up to date, off a branch, in a partial workspace or before the check answers', () => {
    expect(behindHeadNotice(behind(0))).toBeNull();
    expect(behindHeadNotice({ branch: null, changesetCount: 0, countCapped: false, authors: [] })).toBeNull();
    expect(behindHeadNotice({ branch: '/main', partial: true, headChangeset: 7, itemCount: 2 })).toBeNull();
    expect(behindHeadNotice(undefined)).toBeNull();
  });
});
