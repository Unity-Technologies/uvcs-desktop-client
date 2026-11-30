import { useQuery } from '@tanstack/react-query';
import type { IssueRead } from '@shared/domain/issueTrackers';
import { useKeySettled } from '../../lib/useKeySettled';
import { issueQuery } from './issueQueries';
import type { PlaceTracker } from './placeTracker';
import { usePlaceTracker } from './useIssueTrackers';

/** The issue a branch is for, the place's tracker that reads it, and what was read of it. */
export interface BranchIssue {
  key: string;
  tracker: PlaceTracker;
  read: IssueRead | undefined;
}

/**
 * The issue a branch's name says it is for (`IssueReferenceReader.issueOfBranch`), read once the selection settled
 * (`useKeySettled`), through the batched reads (`IssueReadBatch`); none without a tracker, or for a name that names no
 * issue.
 */
export function useBranchIssue(branch: string | undefined): BranchIssue | null {
  const tracker = usePlaceTracker();
  const key = (branch !== undefined && tracker?.reader.issueOfBranch(branch)) || null;
  const settled = useKeySettled(key ?? '');
  const { data: read } = useQuery({ ...issueQuery(tracker?.connection.id ?? '', key ?? ''), enabled: settled && tracker !== null && key !== null });
  return tracker && key ? { key, tracker, read } : null;
}
