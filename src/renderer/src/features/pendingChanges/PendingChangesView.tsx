import { CheckCircle2 } from 'lucide-react';
import { useEffect, useMemo } from 'react';
import type { PendingChange } from '@shared/domain/pendingChanges';
import { usePlace, useWorkspaceInfo, useWorkspacePath } from '../../app/workspace/useWorkspace';
import { branchWorkedOn } from '../../components/workingObject';
import { useDiffExpanded } from '../../components/diffExpansionStore';
import { EmptyState } from '../../ui/EmptyState';
import { Stowable } from '../../ui/Stowable';
import { LeftChangesBanner } from '../leftChanges/LeftChangesBanner';
import { MergeTaskSuggestion } from '../mergeTask/MergeTaskSuggestion';
import { isCheckinCandidate } from './changeCategories';
import { PendingChangesHeader } from './PendingChangesHeader';
import { PendingChangesPanes } from './PendingChangesPanes';
import { usePendingReview } from './review/usePendingReview';
import { SuccessEmptyState } from './SuccessEmptyState';
import { isMomentOver, useSuccessMomentStore } from './successMoment';
import { usePendingChanges } from './usePendingChanges';
import { changesDownloadsScope, DownloadsScopeContext } from '../../app/navigation/downloadsScopes';

const NO_CHANGES: PendingChange[] = [];

/**
 * Changes, its search's and model diffs' downloads kept while the window shows its workspace
 * (`changesDownloadsScope`).
 */
export function PendingChangesView() {
  return (
    <DownloadsScopeContext.Provider value={changesDownloadsScope(usePlace())}>
      <PendingChangesContent />
    </DownloadsScopeContext.Provider>
  );
}

function PendingChangesContent() {
  const workspacePath = useWorkspacePath();
  const { data: workspace, dataUpdatedAt: workspaceReadAt } = useWorkspaceInfo();
  const { data: snapshot, isFetching, isPlaceholderData, dataUpdatedAt, error } = usePendingChanges();
  const allChanges = snapshot?.changes ?? NO_CHANGES;
  // Kept while nothing is pending too: a burst of changes counts from the empty workspace, and checked-in files lose their marks.
  const review = usePendingReview(workspacePath, allChanges, snapshot !== undefined && !isPlaceholderData);
  const pendingCount = useMemo(() => allChanges.filter(isCheckinCandidate).length, [allChanges]);
  const successMoment = useSuccessMomentStore((state) => state.moments[workspacePath]);
  const clearSuccessMoment = useSuccessMomentStore((state) => state.clear);
  const diffExpanded = useDiffExpanded();

  // The next change ends the success moment, and so does the workspace moving to another changeset.
  const loadedChangeset = workspace?.loadedChangeset;
  useEffect(() => {
    const workspaceRead = loadedChangeset === undefined ? undefined : { readAt: workspaceReadAt, loadedChangeset };
    if (successMoment && isMomentOver(successMoment, { readAt: dataUpdatedAt, count: allChanges.length }, workspaceRead)) clearSuccessMoment(workspacePath);
  }, [successMoment, dataUpdatedAt, allChanges.length, workspaceReadAt, loadedChangeset]);

  const empty = snapshot?.changes.length === 0;
  const header = <PendingChangesHeader workspacePath={workspacePath} pendingCount={empty ? undefined : snapshot && pendingCount} fetching={isFetching} />;

  if (error) return <>{header}<EmptyState title="Couldn't read pending changes" description={error.message} /></>;

  const branchName = branchWorkedOn(workspace?.selector);
  // After a check-in, beside its Copy link: the suggestion's one most useful button, so the screen keeps two at most.
  const suggestion = (besideAnotherAction: boolean) =>
    branchName !== undefined && <MergeTaskSuggestion workspacePath={workspacePath} branchName={branchName} besideAnotherAction={besideAnotherAction} />;
  // Beside the empty list, where the diff goes: the layout never changes shape.
  const nothingPending =
    successMoment && workspace ? (
      <SuccessEmptyState moment={successMoment} repositoryName={workspace.repositoryName} server={workspace.server} suggestion={suggestion(true)} />
    ) : (
      <EmptyState icon={<CheckCircle2 size={24} />} title="No pending changes" description="Changes you make show up here." action={suggestion(false)} />
    );

  return (
    <>
      <Stowable stowed={diffExpanded}>
        {header}
        <LeftChangesBanner />
      </Stowable>
      <PendingChangesPanes workspacePath={workspacePath} workspace={workspace} snapshot={snapshot} nothingPending={nothingPending} review={review} readAt={dataUpdatedAt} />
    </>
  );
}
