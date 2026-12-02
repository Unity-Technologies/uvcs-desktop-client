import type { WorkspaceInfo } from '@shared/domain/workspace';
import { updateRepositorySettings, useRepositorySettings } from '../../../app/settings/useScopedSettings';
import { useSettings } from '../../../app/settings/useSettings';
import { useRepositoryGuid } from '../../../app/workspace/repositoryGuid';
import { branchWorkedOn } from '../../../components/workingObject';
import { useIncomingSummary } from '../../incoming/useIncomingSummary';
import { useKnownIncomingSummary } from '../../incoming/useKnownIncomingSummary';
import { useTaskNextStep } from '../../mergeTask/useTaskNextStep';
import { useMyShelves } from '../../shelves/useMyShelves';
import { changesNextStepOf } from './changesNextStep';
import { shelveToResume } from './shelveToResume';

/**
 * The next step Changes offers on a clean workspace (`changesNextStepOf`), from what the window already reads: the
 * task's step (`useTaskNextStep`), the incoming check, the user's recent shelves. It reads nothing of its own.
 */
export function useChangesNextStep(workspacePath: string, workspace: WorkspaceInfo | undefined) {
  const branchName = branchWorkedOn(workspace?.selector);
  const task = useTaskNextStep(workspacePath, branchName);
  const incomingCheck = useIncomingSummary();
  const incoming = useKnownIncomingSummary();
  const shelves = useMyShelves();
  const { switchShelves } = useSettings();
  // What the user closed is kept with the repository's settings, by its GUID: none is offered until it's known.
  const repository = useRepositoryGuid(workspace?.repository);
  const { dismissedShelves = NO_SHELVES, startTaskSuggestionOff = false } = useRepositorySettings(repository);

  const step = changesNextStepOf({
    selector: workspace?.selector,
    task: task.settled ? { step: task.step, onTaskBranch: task.task !== undefined } : undefined,
    // A check that failed doesn't hold back what ranks below it.
    incoming: incoming ?? (incomingCheck.isPending ? undefined : null),
    shelve: shelves.isPending || repository === undefined
      ? undefined
      : (shelveToResume(shelves.data ?? [], switchShelves, { loadedChangeset: workspace?.loadedChangeset ?? null, dismissed: dismissedShelves }) ?? null),
    startTaskDismissed: startTaskSuggestionOff || repository === undefined,
  });
  const dismiss = {
    shelve: (shelveId: number): void => {
      if (repository) void updateRepositorySettings(repository, { dismissedShelves: [...dismissedShelves, shelveId] });
    },
    startTask: (): void => {
      if (repository) void updateRepositorySettings(repository, { startTaskSuggestionOff: true });
    },
  };
  return { step, task: task.task, open: task.open, dismiss };
}

const NO_SHELVES: number[] = [];
