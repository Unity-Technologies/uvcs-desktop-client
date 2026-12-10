import { describe, expect, it } from 'vitest';
import { wholeBranchWayOut } from './wholeBranchWayOut';

describe('wholeBranchWayOut', () => {
  it('says where to download the whole branch, on a branch', () => {
    expect(wholeBranchWayOut('To merge here', true)).toBe('To merge here, download the whole branch: right-click the workspace at the top of the window.');
  });

  it('says to switch to a branch first, off one', () => {
    expect(wholeBranchWayOut('To merge here', false)).toBe(
      'To merge here, switch to a branch, then download the whole branch: right-click the workspace at the top of the window.',
    );
  });
});
