import { GitMerge, GitPullRequest } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Branch } from '@shared/domain/branch';
import { usePlace } from '../../app/workspace/useWorkspace';
import { GitPullRequestPlus } from '../../components/GitPullRequestPlus';
import { Button } from '../../ui/Button';
import { openReview } from '../codeReviews/codeReviewOperations';
import { openCreateMergeRequestDialog } from '../codeReviews/CreateMergeRequestDialog';
import { setMergeRequestState } from '../codeReviews/mergeRequestOperations';
import { openMergeRequestMerge, openTaskMerge } from './mergeTaskOperations';
import { TaskMergeButton } from './TaskMergeButton';
import type { TaskNextStep, TaskNextStepAction, TaskNextStepView } from './taskNextStep';

interface TaskNextStepButtonsProps {
  task: Branch;
  step: TaskNextStep;
  view: TaskNextStepView;
  /** Under a list, quiet ghost buttons; in a card (`NextStepCard`), the card's own. */
  placement: 'list' | 'card';
}

/** The buttons of a task's next step (`taskNextStepView`): create its request, get it ready, open it, merge it; or merge the task with no request. */
export function TaskNextStepButtons({ task, step, view, placement }: TaskNextStepButtonsProps) {
  const quiet = placement === 'list';
  const place = usePlace();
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
    <>
      {view.actions.map((action) => (
        <Button key={action.kind} variant={action.primary ? 'primary' : quiet ? 'ghost' : 'secondary'} size="small" icon={ACTION_ICONS[action.kind]} onClick={() => run(action)}>
          {action.label}
        </Button>
      ))}
      {view.taskMerge && (
        <TaskMergeButton
          source={view.taskMerge.source}
          destination={view.taskMerge.destination}
          tooltip={view.taskMerge.tip}
          quiet={quiet}
          inRow={!quiet}
          subdued={view.taskMerge.subdued}
          onClick={() => openTaskMerge(task)}
        />
      )}
    </>
  );
}

const ACTION_ICONS: Record<TaskNextStepAction['kind'], ReactNode> = {
  create: <GitPullRequestPlus size={13} />,
  readyForReview: <GitPullRequest size={13} />,
  merge: <GitMerge size={13} />,
  open: undefined,
};

