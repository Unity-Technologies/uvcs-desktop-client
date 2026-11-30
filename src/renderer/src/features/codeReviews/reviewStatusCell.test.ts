// The review section's words come with the merge card's, whose module reads the platform from the window.
import '../../testing/fakeWindow';
import { describe, expect, it } from 'vitest';
import type { CodeReviewStatus, MergeRequestState } from '@shared/domain/codeReview';
import { codeReviewSummary } from '../../testing/codeReviewSummary';
import { reviewStatusCellOf, reviewStatusWords } from './reviewStatusCell';

const plain = (status: CodeReviewStatus) => codeReviewSummary({ id: 1, status, reviewers: [{ name: 'ana', status }] });
const request = (state: MergeRequestState, status: CodeReviewStatus) => ({ ...plain(status), mergeRequest: { state, destination: '/main' } });

describe("the icon after a row's title", () => {
  it('shows a merge request as by a branch: whether it can merge, its state leading the row', () => {
    expect(reviewStatusCellOf(request('Open', 'Reviewed'))).toEqual({ kind: 'mergeRequest', state: 'Open', verdict: 'ready' });
    expect(reviewStatusCellOf(request('Open', 'Rework required'))).toEqual({ kind: 'mergeRequest', state: 'Open', verdict: 'blocked' });
    expect(reviewStatusCellOf(request('Open', 'Under review'))).toEqual({ kind: 'mergeRequest', state: 'Open', verdict: 'waiting' });
    expect(reviewStatusCellOf(request('Merged', 'Reviewed'))).toEqual({ kind: 'mergeRequest', state: 'Merged' });
  });

  it('shows a code review by its review status', () => {
    expect(reviewStatusCellOf(plain('Under review'))).toEqual({ kind: 'codeReview', status: 'Under review' });
  });
});

describe('reviewStatusWords', () => {
  it('says what the icon after the title says: a merge request its verdict, a code review its status', () => {
    expect(reviewStatusWords(request('Open', 'Reviewed'))).toBe('Ready to merge');
    expect(reviewStatusWords(plain('Rework required'))).toBe('Rework required');
  });

  it('says nothing for a merge request without a verdict, which shows no icon', () => {
    expect(reviewStatusWords(request('Merged', 'Reviewed'))).toBeNull();
  });
});
