import { SuggestionList } from '../../ui/SuggestionList';
import { FinishedTaskCard } from './FinishedTaskCard';
import { taskNextStepView } from './taskNextStep';
import { TaskNextStepButtons } from './TaskNextStepButtons';
import { useTaskNextStep } from './useTaskNextStep';
import styles from './MergeTaskSuggestion.module.css';

/**
 * Under a list of changes holding only files never checked in, which don't make a task unfinished: the task's next step
 * (`useTaskNextStep`), its single most useful action, quiet. On a clean workspace Changes offers it as a card instead
 * (`NextStepCard`).
 */
export function MergeTaskSuggestion({ workspacePath, branchName }: { workspacePath: string; branchName: string }) {
  const { task, step, open } = useTaskNextStep(workspacePath, branchName);
  const view = taskNextStepView(step, { quiet: true, open });

  if (step.kind === 'finished') {
    return (
      <SuggestionList>
        <FinishedTaskCard workspacePath={workspacePath} task={step.task} />
      </SuggestionList>
    );
  }
  if (!task || (view.actions.length === 0 && !view.taskMerge)) return null;

  return (
    <div className={styles.nextStep}>
      <TaskNextStepButtons task={task} step={step} view={view} placement="list" />
    </div>
  );
}
