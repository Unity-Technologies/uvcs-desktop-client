import { Anchor, Archive, ArrowDownToLine, Eye, GitBranch, GitMerge } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Branch } from '@shared/domain/branch';
import { updateUnlessUpToDate } from '../../../app/shell/workspaceOperations';
import { GitPullRequestPlus } from '../../../components/GitPullRequestPlus';
import { displayName } from '../../../lib/userName';
import { AvatarStack } from '../../../ui/AvatarStack';
import { Button } from '../../../ui/Button';
import { DetailsLink } from '../../../ui/DetailsLink';
import { SuggestionRow } from '../../../ui/SuggestionList';
import { openTaskMerge } from '../../mergeTask/mergeTaskOperations';
import { useBranchSwitcher } from '../../branches/branchSwitcherStore';
import type { OpenItems } from '../../codeReviews/mergeCard';
import { MergeRequestStateIcon } from '../../codeReviews/MergeRequestStateIcon';
import { FinishedTaskCard } from '../../mergeTask/FinishedTaskCard';
import { taskNextStepView } from '../../mergeTask/taskNextStep';
import { TaskNextStepButtons } from '../../mergeTask/TaskNextStepButtons';
import { applyShelve, showShelveChanges } from '../../shelves/shelveOperations';
import { hotkey } from '../../../lib/shortcutRegistry';
import { cardOf, holdsBack, taskButtonsOnRow, NEXT_STEP_SHORTCUTS, nextStepCardOf, stacksActions, type NextStepAction, type NextStepIcon, type ShownNextStep } from './nextStepCardView';

interface NextStepRowProps {
  workspacePath: string;
  step: ShownNextStep;
  /** The workspace's branch when it's a task, for the task's own buttons. */
  task: Branch | undefined;
  open: OpenItems | undefined;
  /** Stops offering a shelve (`dismissible`), for good in this repository. */
  dismissShelve: (shelveId: number) => void;
}

/** The one next step Changes offers on a clean workspace, the first row of its suggestions (`nextStepCardOf` says what it says). */
export function NextStepRow({ workspacePath, step, task, open, dismissShelve }: NextStepRowProps) {
  const card = cardOf(step);
  if (card.kind === 'finishedTask') return <FinishedTaskCard workspacePath={workspacePath} task={card.task} />;
  const shown = card.step;
  const view = nextStepCardOf(shown, open);

  const run = (action: NextStepAction): void => {
    switch (action.id) {
      case 'update':
        void updateUnlessUpToDate(workspacePath);
        return;
      case 'applyShelve':
        if (shown.kind === 'shelve') void applyShelve(workspacePath, shown.shelve.shelve.id, false);
        return;
      case 'viewShelve':
        if (shown.kind === 'shelve') showShelveChanges(shown.shelve.shelve);
        return;
      case 'switchBranch':
        useBranchSwitcher.getState().setOpen(true);
        return;
    }
  };

  const close = (): void => {
    if (shown.kind === 'shelve') dismissShelve(shown.shelve.shelve.id);
  };

  const taskView = shown.kind === 'task' ? taskButtonsOnRow(taskNextStepView(shown.step, { quiet: false, open }), view) : undefined;
  const actionCount = taskView ? taskView.actions.length + (taskView.taskMerge ? 1 : 0) : view.actions.length;

  return (
    <SuggestionRow
      icon={shown.kind === 'task' && 'request' in shown.step ? <MergeRequestStateIcon mergeRequest={shown.step.request.mergeRequest} size={17} tip={false} /> : ICONS[view.icon]}
      tone={view.tone}
      title={view.title}
      titleTip={view.titleTip}
      detail={
        view.detailLink && task ? (
          <>
            {view.detail}{' '}
            <span data-tip={view.detailLink.tip}>
              <DetailsLink onClick={() => openTaskMerge(task)}>{view.detailLink.label}</DetailsLink>
            </span>
          </>
        ) : (
          view.detail
        )
      }
      people={view.people.length > 0 && <AvatarStack size={18} avatars={view.people.map((user) => ({ user, tip: displayName(user) }))} still />}
      stacked={stacksActions(actionCount)}
      highlighted={holdsBack(step)}
      shortcut={view.actions[0] && shortcutOf(view.actions[0])}
      onDismiss={view.dismissible ? close : undefined}
      dismissLabel="Don't suggest this again"
      actions={
        task && shown.kind === 'task' && taskView ? (
          <TaskNextStepButtons task={task} step={shown.step} view={taskView} placement="card" />
        ) : (
          view.actions.map((action) => (
            <Button key={action.id} size="small" variant={action.primary ? 'primary' : 'secondary'} icon={ACTION_ICONS[action.id]} data-tip={action.tip ?? action.label} data-tip-shortcut={shortcutOf(action)} onClick={() => run(action)}>
              {action.label}
            </Button>
          ))
        )
      }
    />
  );
}

const ICONS: Record<NextStepIcon, ReactNode> = {
  incoming: <ArrowDownToLine size={17} />,
  shelve: <Archive size={17} />,
  fixedPoint: <Anchor size={17} />,
  createRequest: <GitPullRequestPlus size={17} />,
  finishTask: <GitMerge size={17} />,
  request: null,
};

const ACTION_ICONS: Record<NextStepAction['id'], ReactNode> = {
  update: <ArrowDownToLine size={13} />,
  applyShelve: <Archive size={13} />,
  viewShelve: <Eye size={13} />,
  switchBranch: <GitBranch size={13} />,
};

function shortcutOf(action: NextStepAction): string | undefined {
  const id = NEXT_STEP_SHORTCUTS[action.id];
  return id && hotkey(id);
}
