import type { Shelve } from '@shared/domain/shelve';
import type { SwitchShelveRecord } from '@shared/domain/switchWithChanges';
import { myShelves, type MyShelve } from '../../shelves/myShelves';

interface ShelveToResumeOptions {
  /** The changeset the workspace has loaded; null when it has none to match (a partial workspace, a shelve). */
  loadedChangeset: number | null;
  /** The shelves the user said not to offer again (`RepositorySettings.dismissedShelves`). */
  dismissed: readonly number[];
  now?: number;
}

/**
 * The shelve Changes offers to apply on a clean workspace: the user's newest made on the very changeset the workspace
 * has loaded, so it applies as it was shelved. Changes a switch or an update left are offered by "Welcome back"
 * (`LeftChangesBanner`) instead, and a dismissed shelve isn't offered again. Undefined when none fits.
 */
export function shelveToResume(shelves: readonly Shelve[], records: readonly SwitchShelveRecord[], { loadedChangeset, dismissed, now }: ShelveToResumeOptions): MyShelve | undefined {
  if (loadedChangeset === null) return undefined;
  const madeHere = shelves.filter((shelve) => shelve.parentChangeset === loadedChangeset && !dismissed.includes(shelve.id));
  return myShelves([...madeHere], [...records], { everyone: false, me: undefined }, now).find((shelve) => !shelve.left);
}
