import { CheckCircle2 } from 'lucide-react';
import { useRef } from 'react';
import type { WorkspaceInfo } from '@shared/domain/workspace';
import { SuggestionList } from '../../../ui/SuggestionList';
import { SuccessHeading } from '../SuccessHeading';
import type { SuccessMoment } from '../successMoment';
import { shownNextStep } from './changesNextStep';
import { NextStepRow } from './NextStepRow';
import { RestingHeading } from './RestingHeading';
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
 * Changes with nothing pending, beside the empty list: a heading saying so (or what just went well), then one list of
 * what to do next: the one next step worth taking (`useChangesNextStep`), first and tinted, and the workspace's folder
 * in the editor or the file manager, each with its shortcut (docs/features/changes.md "Nothing pending: the next step").
 */
export function NothingPending({ workspacePath, workspace, successMoment }: NothingPendingProps) {
  const { step, task, open, dismissShelve } = useChangesNextStep(workspacePath, workspace);
  const shown = shownNextStep(step);
  // Once shown, the list stays while the next step is read again (an update moves what's loaded): only its first row
  // waits, so nothing slides in above a row the user may click, nor does the whole list blink out.
  const listShown = useRef(false);
  if (step.kind !== 'reading') listShown.current = true;

  return (
    <div className={styles.page}>
      <div className={styles.column}>
        {successMoment && workspace ? (
          <SuccessHeading moment={successMoment} repositoryName={workspace.repositoryName} server={workspace.server} />
        ) : (
          <RestingHeading icon={<CheckCircle2 size={20} />} title="No pending changes" description="Changes you make show up here." />
        )}
        {/* Once the step is known, the list shows whole: no row slides in above another the user may be about to click. */}
        {workspace && listShown.current && (
          <SuggestionList>
            {shown && <NextStepRow workspacePath={workspacePath} step={shown} task={task} open={open} dismissShelve={dismissShelve} />}
            <WorkspaceShortcuts workspace={workspace} />
          </SuggestionList>
        )}
      </div>
    </div>
  );
}
