import { describe, expect, it } from 'vitest';
import { incomingCheckWaits, nothingDownloadedDetail } from './nothingDownloaded';

// `cm workspace create` leaves a new workspace on /main at changeset 0; its first update brings the whole branch.
const NEW_WORKSPACE = { branch: '/main', loadedChangeset: 0 };

describe('incomingCheckWaits', () => {
  it('waits while an update or a switch rewrites a workspace that has downloaded nothing: it brings the whole branch', () => {
    expect(incomingCheckWaits(NEW_WORKSPACE, true)).toBe(true);
  });

  it('checks a workspace that has downloaded nothing once nothing rewrites it: its first update failed or was stopped', () => {
    expect(incomingCheckWaits(NEW_WORKSPACE, false)).toBe(false);
  });

  it('never waits for a workspace that downloaded something, a partial one, or one off a branch', () => {
    expect(incomingCheckWaits({ branch: '/main', loadedChangeset: 41 }, true)).toBe(false);
    expect(incomingCheckWaits({ branch: '/main', partial: true }, true)).toBe(false);
    expect(incomingCheckWaits(null, true)).toBe(false);
    expect(incomingCheckWaits(undefined, true)).toBe(false);
  });
});

describe('nothingDownloadedDetail', () => {
  it('names the one way out, and the branch by its own name', () => {
    expect(nothingDownloadedDetail('/main')).toBe('Update to download the latest from main.');
  });
});
