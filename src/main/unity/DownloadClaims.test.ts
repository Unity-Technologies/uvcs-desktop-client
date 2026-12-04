import { describe, expect, it } from 'vitest';
import { DownloadClaims, goneFromPendingChanges, pendingChangeHolder, type DownloadHolder, type WindowHolder } from './DownloadClaims';

const page = (windowId: number, scope: string, generation = 0): WindowHolder => ({ kind: 'window', windowId, generation, scope });
const changes = (path: string, windowId = 1): DownloadHolder => pendingChangeHolder(page(windowId, 'changes'), '/wk', path);

describe('DownloadClaims', () => {
  it('lets a download go with its last claim: two pages sharing a revision never delete each other’s', () => {
    const claims = new DownloadClaims();
    claims.claim(page(1, 'diff A'), 'rev 10');
    claims.claim(page(1, 'diff B'), 'rev 10');
    claims.claim(page(1, 'diff B'), 'rev 11');

    expect(claims.endScope(1, 0, 'diff A')).toEqual([]);
    expect(claims.isClaimed('rev 10')).toBe(true);
    expect(claims.endScope(1, 0, 'diff B').sort()).toEqual(['rev 10', 'rev 11']);
    expect(claims.isClaimed('rev 10')).toBe(false);
  });

  it('counts a holder once however many times it claims a download, and however its object was built', () => {
    const claims = new DownloadClaims();
    claims.claim(page(1, 'diff A'), 'rev 10');
    claims.claim({ scope: 'diff A', generation: 0, windowId: 1, kind: 'window' }, 'rev 10');

    expect(claims.endScope(1, 0, 'diff A')).toEqual(['rev 10']);
  });

  it('keeps a page’s download that a pending change holds too', () => {
    const claims = new DownloadClaims();
    claims.claim(page(1, 'diff A'), 'rev 10');
    claims.claim(changes('a.cs'), 'rev 10');

    expect(claims.endScope(1, 0, 'diff A')).toEqual([]);
    expect(claims.release(goneFromPendingChanges('/wk', []))).toEqual(['rev 10']);
  });

  it('holds one revision per pending change: the one its workspace loaded now, the one before let go', () => {
    const claims = new DownloadClaims();
    claims.claim(changes('a.cs'), 'rev 10');

    expect(claims.claim(changes('a.cs'), 'rev 12')).toEqual(['rev 10']);
    expect(claims.isClaimed('rev 12')).toBe(true);
  });

  it('lets go, after a check-in of some changes, of the revisions of those no longer pending alone', () => {
    const claims = new DownloadClaims();
    for (const [path, key] of [['a.cs', 'rev 1'], ['b.cs', 'rev 2'], ['c.cs', 'rev 3'], ['d.cs', 'rev 4']] as const) claims.claim(changes(path), key);

    expect(claims.release(goneFromPendingChanges('/wk', ['b.cs', 'd.cs'])).sort()).toEqual(['rev 1', 'rev 3']);
    expect(claims.isClaimed('rev 2') && claims.isClaimed('rev 4')).toBe(true);
  });

  it("lets go of another workspace's pending changes never", () => {
    const claims = new DownloadClaims();
    claims.claim(pendingChangeHolder(page(1, 'changes'), '/other', 'a.cs'), 'rev 1');

    expect(claims.release(goneFromPendingChanges('/wk', []))).toEqual([]);
  });

  it('lets go of everything a window held as it closes, and nothing of another window', () => {
    const claims = new DownloadClaims();
    claims.claim(page(1, 'diff A'), 'rev 1');
    claims.claim(changes('a.cs', 1), 'rev 2');
    claims.claim(page(2, 'diff A'), 'rev 3');

    expect(claims.closeWindow(1).sort()).toEqual(['rev 1', 'rev 2']);
    expect(claims.isClaimed('rev 3')).toBe(true);
  });

  it("lets go of a scope's pending changes with its pages: Changes of a workspace the window left", () => {
    const claims = new DownloadClaims();
    claims.claim(changes('a.cs'), 'rev 1');

    expect(claims.endScope(1, 0, 'changes')).toEqual(['rev 1']);
  });

  it('takes no claim of a scope ended, whenever its holder was made: work asked before a page closed, landing after', () => {
    const claims = new DownloadClaims();
    const made = page(1, 'diff A');
    claims.endScope(1, 0, 'diff A');

    expect(claims.claim(made, 'rev 10')).toEqual([]);
    expect(claims.claim(pendingChangeHolder(page(1, 'diff A'), '/wk', 'a.cs'), 'rev 11')).toEqual([]);
    expect(claims.isClaimed('rev 10') || claims.isClaimed('rev 11')).toBe(false);
    claims.claim(page(1, 'diff B'), 'rev 12');
    expect(claims.isClaimed('rev 12')).toBe(true);
  });

  it('takes no claim of a window closed', () => {
    const claims = new DownloadClaims();
    claims.closeWindow(1);

    claims.claim(page(1, 'diff A'), 'rev 10');

    expect(claims.isClaimed('rev 10')).toBe(false);
  });

  it('lets go of what a window’s page held before it loaded again, takes none of its claims after, and keeps the new page’s', () => {
    const claims = new DownloadClaims();
    claims.claim(page(1, 'diff A', 0), 'rev 1');
    claims.endScope(1, 0, 'diff B');

    expect(claims.startGeneration(1, 1)).toEqual(['rev 1']);
    claims.claim(page(1, 'diff A', 0), 'rev 2');
    claims.claim(page(1, 'diff B', 1), 'rev 3');

    expect(claims.isClaimed('rev 2')).toBe(false);
    expect(claims.isClaimed('rev 3')).toBe(true);
  });
});
