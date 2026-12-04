import type { Place } from '@shared/domain/place';
import { useMemo } from 'react';
import type { Branch } from '@shared/domain/branch';
import { usePlace } from '../../app/workspace/useWorkspace';
import { Dialog } from '../../ui/dialog/Dialog';
import { askDialog } from '../../ui/dialog/dialogStore';
import { BranchSearchList } from './BranchSearchList';
import { branchesRead } from './branchSearchRows';
import { useBranches } from './useBranches';

interface PickBranchOptions {
  title: string;
  description?: string;
  /** A branch that can't be picked, e.g. the one the workspace is on. */
  exclude?: string;
  /** Another place's branches than the window's, e.g. an xlinked repository's (`repositoryPlace`). */
  place?: Place;
  /**
   * Opened from another dialog: closes it too when the user leaves for a branch's review from its chip, so it doesn't
   * stay over the review's page. `false` shows no review chips, for a dialog that can't be closed from here.
   */
  overDialog?: { close: () => void } | false;
}

/** Asks the user to choose a branch. Resolves to it as the branch list read it (its head too), or undefined if dismissed. */
export function pickBranch(options: PickBranchOptions): Promise<Branch | undefined> {
  return askDialog<Branch>((finish) => <BranchPickerDialog {...options} finish={finish} />);
}

function BranchPickerDialog({ title, description, exclude, place, overDialog, finish }: PickBranchOptions & { finish: (branch: Branch | undefined) => void }) {
  const windowPlace = usePlace();
  const branchesQuery = useBranches({}, place);
  const groups = useMemo(() => [{ title: 'Branches', branches: (branchesQuery.data ?? []).filter((branch) => branch.name !== exclude) }], [branchesQuery.data, exclude]);

  return (
    <Dialog title={title} description={description} width={520} onClose={() => finish(undefined)}>
      <BranchSearchList
        groups={groups}
        onPick={finish}
        read={branchesRead(branchesQuery)}
        // Another repository's branches (an xlink's) show no reviews: they don't bear on the pick.
        reviews={place || overDialog === false ? undefined : { place: windowPlace, leave: () => leave(overDialog, finish) }}
      />
    </Dialog>
  );
}

function leave(overDialog: { close: () => void } | undefined, finish: (branch: undefined) => void): void {
  finish(undefined);
  overDialog?.close();
}
