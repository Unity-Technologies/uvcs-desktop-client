import { CheckCircle2 } from 'lucide-react';
import type { WorkspaceInfo } from '@shared/domain/workspace';
import { EmptyState } from '../../../ui/EmptyState';
import { SuccessEmptyState } from '../SuccessEmptyState';
import type { SuccessMoment } from '../successMoment';
import { shownNextStep } from './changesNextStep';
import { NextStepCard } from './NextStepCard';
import { useChangesNextStep } from './useChangesNextStep';
import { WorkspaceShortcuts } from './WorkspaceShortcuts';
import styles from './NothingPending.module.css';

interface NothingPendingProps {
  workspacePath: string;
  workspace: WorkspaceInfo | undefined;
  /** A check-in or an update that just went well, shown until the next change. */
  successMoment: SuccessMoment | undefined;
}

/**
 * Changes with nothing pending, beside the empty list: "No pending changes" (or what just went well), the one next step
 * worth taking (`useChangesNextStep`), and quiet ways into the workspace's files
 * (docs/features/pending-changes.md "Nothing pending: the next step").
 */
export function NothingPending({ workspacePath, workspace, successMoment }: NothingPendingProps) {
  const { step, task, open, dismiss } = useChangesNextStep(workspacePath, workspace);
  const shown = shownNextStep(step);
  const next = (
    <div className={styles.next}>
      {shown && workspace && <NextStepCard workspacePath={workspacePath} workspace={workspace} step={shown} task={task} open={open} dismiss={dismiss} />}
      <WorkspaceShortcuts workspacePath={workspacePath} />
    </div>
  );

  if (successMoment && workspace) return <SuccessEmptyState moment={successMoment} repositoryName={workspace.repositoryName} server={workspace.server} next={next} />;
  return <EmptyState icon={<CheckCircle2 size={24} />} title="No pending changes" description="Changes you make show up here." action={next} wideAction />;
}
