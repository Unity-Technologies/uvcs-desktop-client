import { describe, expect, it } from 'vitest';
import { incomingCheckWaits, infoPredatesRewrite, nothingDownloadedTitle, summaryWhileChecking } from './nothingDownloaded';

// `cm workspace create` leaves a new workspace on /main at changeset 0; its first update brings the whole branch.
const NEW_WORKSPACE = { branch: '/main', loadedChangeset: 0 };
const UPDATING = { rewritingFiles: true, infoPredatesRewrite: false };
const IDLE = { rewritingFiles: false, infoPredatesRewrite: false };

describe('incomingCheckWaits', () => {
  it('waits while an update or a switch rewrites a workspace that has downloaded nothing: it brings the whole branch', () => {
    expect(incomingCheckWaits(NEW_WORKSPACE, UPDATING)).toBe(true);
  });

  it('keeps waiting while the workspace info predates the update that just ended: it still says changeset 0', () => {
    expect(incomingCheckWaits(NEW_WORKSPACE, { rewritingFiles: false, infoPredatesRewrite: true })).toBe(true);
    expect(incomingCheckWaits({ branch: '/main', loadedChangeset: 41 }, { rewritingFiles: false, infoPredatesRewrite: true })).toBe(false);
  });

  it('keeps checking through an info read with no rewrite before it: a focus or a change to .plastic keeps NothingDownloaded', () => {
    expect(incomingCheckWaits(NEW_WORKSPACE, { rewritingFiles: false, infoPredatesRewrite: infoPredatesRewrite(5_000, undefined) })).toBe(false);
    expect(incomingCheckWaits(NEW_WORKSPACE, { rewritingFiles: false, infoPredatesRewrite: infoPredatesRewrite(5_000, 4_000) })).toBe(false);
  });

  it('checks a workspace that has downloaded nothing once nothing rewrites it: its first update failed or was stopped', () => {
    expect(incomingCheckWaits(NEW_WORKSPACE, IDLE)).toBe(false);
  });

  it('never waits for a workspace that downloaded something, a partial one, or one off a branch', () => {
    expect(incomingCheckWaits({ branch: '/main', loadedChangeset: 41 }, UPDATING)).toBe(false);
    expect(incomingCheckWaits({ branch: '/main', partial: true }, UPDATING)).toBe(false);
    expect(incomingCheckWaits(null, UPDATING)).toBe(false);
    expect(incomingCheckWaits(undefined, UPDATING)).toBe(false);
  });
});

describe('infoPredatesRewrite', () => {
  it('is true only while the workspace info was read before the last update or switch ended', () => {
    expect(infoPredatesRewrite(4_000, 5_000)).toBe(true);
    expect(infoPredatesRewrite(5_000, 5_000)).toBe(false);
    expect(infoPredatesRewrite(6_000, 5_000)).toBe(false);
  });

  it('is false with no rewrite ended, or no info read yet', () => {
    expect(infoPredatesRewrite(4_000, undefined)).toBe(false);
    expect(infoPredatesRewrite(undefined, 5_000)).toBe(false);
  });
});

describe('nothingDownloadedTitle', () => {
  it('names the branch by its own name', () => {
    expect(nothingDownloadedTitle('/main/task')).toBe('Nothing downloaded from task yet');
  });
});

describe('summaryWhileChecking', () => {
  const nothingDownloaded = { branch: '/main', nothingDownloaded: true, headChangeset: 432654 } as const;
  const behind = { branch: '/main', loadedChangeset: 10, headChangeset: 12, changesetCount: 2, countCapped: false, authors: [] };

  it('drops what an earlier check saw of a workspace with nothing downloaded while the check waits: a first update just brought the branch', () => {
    expect(summaryWhileChecking(nothingDownloaded, true)).toBeUndefined();
  });

  it('keeps it once the check runs again, and keeps any other summary', () => {
    expect(summaryWhileChecking(nothingDownloaded, false)).toBe(nothingDownloaded);
    expect(summaryWhileChecking(behind, true)).toBe(behind);
  });
});
