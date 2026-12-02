import { GitMerge, GitPullRequest } from 'lucide-react';
import type { ReactNode } from 'react';
import { usePlace } from '../../app/workspace/useWorkspace';
import { GitPullRequestPlus } from '../../components/GitPullRequestPlus';
import { Button } from '../../ui/Button';
import { openReview } from '../codeReviews/codeReviewOperations';
import { openCreateMergeRequestDialog } from '../codeReviews/CreateMergeRequestDialog';
import { setMergeRequestState } from '../codeReviews/mergeRequestOperations';
import { MergeRequestStateIcon } from '../codeReviews/MergeRequestStateIcon';
import { FinishedTaskCard } from './FinishedTaskCard';
import { openMergeRequestMerge, openTaskMerge } from './mergeTaskOperations';
import { TaskMergeButton } from './TaskMergeButton';
import { taskNextStepView, type TaskNextStepAction, type TaskNextStepLine } from './taskNextStep';
import { useTaskNextStep } from './useTaskNextStep';
import styles from './MergeTaskSuggestion.module.css';

/**
 * For a clean workspace on a task branch with changesets of its own, the task's next step (`taskNextStepOf`): create
 * its merge request, see where the request stands and move it on, merge it once reviewed; once merged, what to do
 * next (`useTaskNextStep` reads it). The merge itself is only previewed once its page opens. `quiet` where it sits under a list: the most useful action alone;
 * `besideAnotherAction` after a check-in, by its Copy link: the line, and that one action.
 */
export function MergeTaskSuggestion({
  workspacePath,
  branchName,
  quiet = false,
  besideAnotherAction = false,
}: {
  workspacePath: string;
  branchName: string;
  quiet?: boolean;
  besideAnotherAction?: boolean;
}) {
  const place = usePlace();
  const { task, step, open } = useTaskNextStep(workspacePath, branchName);
  const view = taskNextStepView(step, { quiet, besideAnotherAction, open });

  if (step.kind === 'finished') return <FinishedTaskCard workspacePath={workspacePath} task={step.task} />;
  if (!task || (view.actions.length === 0 && !view.taskMerge)) return null;

  const run = (action: TaskNextStepAction): void => {
    switch (action.kind) {
      case 'create':
        openCreateMergeRequestDialog(place, task);
        return;
      case 'readyForReview':
        if ('request' in step) void setMergeRequestState(place, step.request, action.move);
        return;
      case 'open':
        if ('request' in step) openReview(step.request);
        return;
      case 'merge':
        openMergeRequestMerge(action.merge.request, action.merge.source);
        return;
    }
  };

  return (
    <div className={styles.nextStep} data-quiet={quiet}>
      {view.line && <RequestLine line={view.line} />}
      {view.actions.length > 0 && (
        <div className={styles.actions}>
          {view.actions.map((action) => (
            <Button
              key={action.kind}
              variant={action.primary ? 'primary' : quiet ? 'ghost' : 'secondary'}
              size={quiet ? 'small' : 'medium'}
              icon={ACTION_ICONS[action.kind]}
              onClick={() => run(action)}
            >
              {action.label}
            </Button>
          ))}
        </div>
      )}
      {view.taskMerge && (
        <TaskMergeButton
          source={view.taskMerge.source}
          destination={view.taskMerge.destination}
          tooltip={view.taskMerge.tip}
          quiet={quiet}
          subdued={view.taskMerge.subdued}
          onClick={() => openTaskMerge(task)}
        />
      )}
    </div>
  );
}

const ACTION_ICONS: Record<TaskNextStepAction['kind'], ReactNode> = {
  create: <GitPullRequestPlus size={13} />,
  readyForReview: <GitPullRequest size={13} />,
  merge: <GitMerge size={13} />,
  open: undefined,
};

/** "⟟ Login screen · waiting for 2 reviewers": the title gives way first. */
function RequestLine({ line }: { line: TaskNextStepLine }) {
  return (
    <div className={styles.line} data-tip={line.tip}>
      <MergeRequestStateIcon mergeRequest={line.mergeRequest} tip={false} />
      <span className={styles.title}>{line.title}</span>
      <span className={styles.status}>· {line.status}</span>
    </div>
  );
}
