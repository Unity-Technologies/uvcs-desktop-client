import type { WorkspaceInfo } from '@shared/domain/workspace';
import { updateRepositorySettings, useRepositorySettings } from '../../../app/settings/useScopedSettings';
import { useSettings } from '../../../app/settings/useSettings';
import { useRepositoryGuidRead } from '../../../app/workspace/repositoryGuid';
import { branchWorkedOn } from '../../../components/workingObject';
import { useIncomingCheckWaits, useIncomingSummary } from '../../incoming/useIncomingSummary';
import { useKnownIncomingSummary } from '../../incoming/useKnownIncomingSummary';
import { useTaskNextStep } from '../../mergeTask/useTaskNextStep';
import { useMyShelves } from '../../shelves/useMyShelves';
import { changesNextStepOf, incomingInputOf, shelveInputOf } from './changesNextStep';
import { shelveToResume } from './shelveToResume';

/**
 * The next step Changes offers on a clean workspace (`changesNextStepOf`), from what the window already reads: the
 * task's step (`useTaskNextStep`), the incoming check, the user's recent shelves. Its one read of its own is the
 * repository's GUID, for the shelves the user dismissed, and only while a shelve made here could be offered.
 */
export function useChangesNextStep(workspacePath: string, workspace: WorkspaceInfo | undefined) {
  const branchName = branchWorkedOn(workspace?.selector);
  const task = useTaskNextStep(workspacePath, branchName);
  const incomingCheck = useIncomingSummary();
  const incoming = useKnownIncomingSummary();
  const { waits, downloading } = useIncomingCheckWaits();
  const shelves = useMyShelves();
  const { switchShelves } = useSettings();
  const loadedChangeset = workspace?.loadedChangeset ?? null;
  const madeHere = shelves.data && shelveToResume(shelves.data, switchShelves, { loadedChangeset, dismissed: [] });
  // What the user dismissed is kept with the repository's settings, by its GUID: asked for only once a shelve made here
  // could be offered, which costs a listing of the server when no listing taught it yet (`repositoryGuidOf`).
  const guid = useRepositoryGuidRead(workspace?.repository, { read: madeHere !== undefined });
  const { dismissedShelves = NO_SHELVES } = useRepositorySettings(guid.guid);

  const step = changesNextStepOf({
    selector: workspace?.selector,
    task: task.settled ? task.step : undefined,
    incoming: incomingInputOf(incoming, incomingCheck.isPending || waits, downloading),
    shelve: shelveInputOf({
      shelvesPending: shelves.isPending,
      madeHere,
      notDismissed: shelves.data && shelveToResume(shelves.data, switchShelves, { loadedChangeset, dismissed: dismissedShelves }),
      guidKnown: guid.guid !== undefined,
      guidUnreadable: guid.unreadable,
    }),
  });
  const repository = guid.guid;
  const dismissShelve = (shelveId: number): void => {
    if (repository) void updateRepositorySettings(repository, { dismissedShelves: [...dismissedShelves, shelveId] });
  };
  return { step, task: task.task, open: task.open, dismissShelve };
}

const NO_SHELVES: number[] = [];
