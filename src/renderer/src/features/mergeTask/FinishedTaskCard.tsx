import { EyeOff, GitBranch, GitBranchPlus, GitMerge } from 'lucide-react';
import { workspacePlace } from '@shared/domain/place';
import { branchLabel } from '../../lib/branchLabels';
import { Button } from '../../ui/Button';
import { SuggestionRow } from '../../ui/SuggestionList';
import { switchToBranch } from '../branches/branchOperations';
import { openCreateBranchDialog } from '../branches/CreateBranchDialog';
import { finishedTaskText, useFinishedTasksStore, type FinishedTask } from './finishedTask';
import { hideTaskBranch } from './mergeTaskOperations';

/**
 * Closes the loop once a task is merged: where it landed, and the next steps (back to the parent, a new task, tidy up).
 * A row of a `SuggestionList`.
 */
export function FinishedTaskCard({ workspacePath, task }: { workspacePath: string; task: FinishedTask }) {
  const { remember, dismiss } = useFinishedTasksStore();
  // The destination's last name keeps the buttons short; their tooltips say it whole.
  const destination = branchLabel(task.destination);
  const { title, titleTip, detail } = finishedTaskText(task);

  const hide = async (): Promise<void> => {
    if (await hideTaskBranch(workspacePath, task.branch)) {
      remember(workspacePath, { ...task, hidden: true });
    }
  };

  const startNext = (): void =>
    void openCreateBranchDialog(workspacePlace(workspacePath), {
      parentBranch: task.destination,
      startingPoint: `cs:${task.changesetId}`,
      startingPointLabel: `changeset ${task.changesetId} (the merge)`,
    });

  return (
    <SuggestionRow
      icon={<GitMerge size={17} />}
      tone="merged"
      title={title}
      titleTip={titleTip}
      detail={detail}
      stacked
      highlighted
      onDismiss={() => dismiss(task)}
      actions={
        <>
          <Button
            size="small"
            variant="primary"
            icon={<GitBranch size={13} />}
            onClick={() => void switchToBranch(workspacePath, task.destination)}
            data-tip={`Switch to ${task.destination}`}
          >
            Switch to {destination}
          </Button>
          <Button size="small" icon={<GitBranchPlus size={13} />} onClick={startNext}>
            Start next task…
          </Button>
          {!task.hidden && (
            <Button size="small" variant="ghost" icon={<EyeOff size={13} />} onClick={() => void hide()} data-tip="Hide the branch from the lists">
              Hide branch
            </Button>
          )}
        </>
      }
    />
  );
}
