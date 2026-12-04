import { describe, expect, it } from 'vitest';
import { finishedTaskFor, finishedTaskKey, finishedTaskText, type FinishedTask } from './finishedTask';

const merged: FinishedTask = { branch: '/main/task001', destination: '/main', changesetId: 5, hidden: true };
const none = new Set<string>();

describe('finishedTaskFor', () => {
  it('shows the merge made from this window while the workspace stays on the task', () => {
    expect(finishedTaskFor({ branch: '/main/task001', destination: undefined, merged, mergedInto: undefined, dismissed: none })).toBe(merged);
    expect(finishedTaskFor({ branch: '/main/task002', destination: '/main', merged, mergedInto: null, dismissed: none })).toBeNull();
  });

  it('shows a merge of the branch head the server knows of', () => {
    expect(finishedTaskFor({ branch: '/main/task002', destination: '/main', merged: undefined, mergedInto: 9, dismissed: none })).toEqual({
      branch: '/main/task002',
      destination: '/main',
      changesetId: 9,
      hidden: false,
    });
  });

  it('shows nothing while asking, when the head was not merged, or once dismissed', () => {
    const input = { branch: '/main/task002', destination: '/main', merged: undefined, dismissed: none };
    expect(finishedTaskFor({ ...input, mergedInto: undefined })).toBeNull();
    expect(finishedTaskFor({ ...input, mergedInto: null })).toBeNull();
    expect(finishedTaskFor({ branch: '/main/task001', destination: '/main', merged, mergedInto: 5, dismissed: new Set([finishedTaskKey(merged)]) })).toBeNull();
  });
});

describe('finishedTaskText', () => {
  it('says where the task landed, the destination whole in the tooltip', () => {
    expect(finishedTaskText({ branch: '/main/release/task', destination: '/main/release', changesetId: 52, hidden: false })).toEqual({
      title: 'Merged into release as cs:52',
      titleTip: 'Merged into /main/release as changeset 52',
      detail: 'Your task is done.',
    });
  });
});
