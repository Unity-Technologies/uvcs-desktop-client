import { useQuery } from '@tanstack/react-query';
import { workspacePlace } from '@shared/domain/place';
import { api } from '../../api/client';
import { queryKeys } from '../../api/queryKeys';
import { IMMUTABLE_QUERY, SLOW_CHANGING_QUERY } from '../../app/queryClient';
import { usePlace } from '../../app/workspace/useWorkspace';
import { useBranch } from '../branches/useBranches';
import { branchReviewsQuery } from '../codeReviews/changeRequests/useChangeRequests';
import { reviewConversationQuery } from '../codeReviews/conversation/useReviewConversation';
import { openItemsOfConversation } from '../codeReviews/mergeCard';
import { finishedTaskFor, useFinishedTasksStore } from './finishedTask';
import { isTaskBranch } from './mergeTaskSummary';
import { conversationToRead, keepsPreviousMergedCheck, mergedCheckDestinationOf, taskNextStepOf, taskStepSettled, type MergedCheck } from './taskNextStep';

/**
 * The next step of the task the workspace's branch is (`taskNextStepOf`), with what its conversation still has open,
 * the branch as read, and whether the step is final yet (`taskStepSettled`).
 * It stays cheap: one `cm find` reads the branch (never the list of every branch), one (limit 1) per branch head
 * tells whether the branch has changesets, and one merge link (limit 1) per head whether that head is already merged
 * where the task merges. The branch's reviews are the read Changes already makes (`branchReviewsQuery`, for the change
 * requests a check-in applies), and so is the conversation that counts a rework's change requests.
 */
export function useTaskNextStep(workspacePath: string, branchName: string | undefined) {
  const place = usePlace();
  const branchRead = useBranch(branchName);
  const branch = branchRead.data ?? undefined;
  const task = isTaskBranch(branch) ? branch : undefined;
  const changesets = useQuery({
    queryKey: queryKeys.inWorkspace(workspacePath, 'mergeTaskHasChangesets', task?.name, task?.headChangeset),
    queryFn: async () => (await api.changesets.list(workspacePlace(workspacePath), { branch: task!.name, limit: 1 })).length > 0,
    enabled: task !== undefined,
    // Keyed by the branch head: the answer only changes when the head moves, so refreshes skip it.
    staleTime: Infinity,
    meta: IMMUTABLE_QUERY,
  });
  const hasChangesets = changesets.data;
  const reviews = useQuery({ ...branchReviewsQuery(place, task?.name ?? ''), enabled: task !== undefined });
  const destination = mergedCheckDestinationOf(task, reviews.data, reviews.isError);
  const check: MergedCheck | undefined = task && destination !== undefined ? { branch: task.name, head: task.headChangeset, destination } : undefined;
  const merges = useQuery({
    // The check last, whole: what `placeholderData` compares the previous one with.
    queryKey: queryKeys.inWorkspace(workspacePath, 'mergeTaskMergedInto', check),
    queryFn: () => api.merge.mergedInto(workspacePath, check!.head, check!.destination),
    enabled: check !== undefined && hasChangesets === true,
    // A request created or closed moves the destination: the step stays while the head is looked for there.
    placeholderData: (previous, previousQuery) =>
      check && keepsPreviousMergedCheck(previousQuery?.queryKey.at(-1) as MergedCheck | undefined, check) ? previous : undefined,
    // Keyed by the branch head too. A merge found stays found; "not merged yet" is asked again after operations and,
    // like other slow lists, every few minutes at most.
    ...SLOW_CHANGING_QUERY,
    staleTime: (query) => (query.state.data == null ? SLOW_CHANGING_QUERY.staleTime : Infinity),
  });
  const mergedInto = merges.data;
  const merged = useFinishedTasksStore((state) => state.merged[workspacePath]);
  const dismissed = useFinishedTasksStore((state) => state.dismissed);

  // Off a branch no task is finished: no merged task is recorded for an empty name.
  const finished = finishedTaskFor({ branch: branchName ?? '', destination, merged, mergedInto, dismissed });
  const step = taskNextStepOf({ branch: task, hasChangesets, mergedInto, reviewsOfBranch: reviews.data, finished });
  const toRead = conversationToRead(step);
  const { data: conversation } = useQuery({ ...reviewConversationQuery(place, toRead ?? 0), ...SLOW_CHANGING_QUERY, enabled: toRead !== undefined });
  const open = conversation && toRead !== undefined ? openItemsOfConversation(conversation.comments) : undefined;
  const settled = taskStepSettled(step, {
    branchPending: branchRead.isPending,
    isTask: task !== undefined,
    hasChangesetsPending: changesets.isPending,
    hasChangesets,
    reviewsPending: reviews.isPending,
    mergedIntoPending: merges.isPending,
  });
  return { branch, task, step, open, settled };
}
