import type { IssueReferenceReader } from '@shared/issueTrackers/issueReferences';
import { workspacePlace } from '@shared/domain/place';
import type { Branch } from '@shared/domain/branch';
import type { Changeset } from '@shared/domain/changeset';
import type { Label } from '@shared/domain/label';
import type { WorkspaceInfo } from '@shared/domain/workspace';
import { branchWorkedOn } from '../../components/workingObject';
import type { MenuEntry } from '../../lib/actions';
import { changesetMenu } from '../changesets/changesetMenu';
import { labelMenu } from '../labels/labelMenu';
import { shelveMenu, type ShelveInfo } from '../shelves/shelveMenu';
import { branchMenu } from './branchMenu';

/** What the workspace is loaded from, once read. */
export type WorkingObject =
  | { kind: 'branch'; branch: Branch }
  | { kind: 'changeset'; changeset: Changeset }
  | { kind: 'label'; label: Label }
  | { kind: 'shelve'; shelve: ShelveInfo };

/** Shown while what the workspace is on is still being read. */
const LOADING: MenuEntry[] = [{ id: 'loading', label: 'Loading…', disabled: true, run: () => {} }];

/**
 * The top bar's menu of what the workspace is on: that object's own menu, the one its list and the Branch Explorer
 * show. A shelve there is treated as someone else's: the pill doesn't know whose it is, and deleting stays in the lists.
 */
export function workingObjectMenu(workspace: WorkspaceInfo, object: WorkingObject | undefined, issues: IssueReferenceReader | undefined): MenuEntry[] {
  const currentBranch = branchWorkedOn(workspace.selector);
  const place = workspacePlace(workspace.path);
  const workspaceKind = workspace.kind;
  switch (object?.kind) {
    case 'branch':
      return branchMenu({ place, workspaceKind, currentBranch, issues }, [object.branch]);
    case 'changeset':
      return changesetMenu({ place, workspaceKind, loadedChangeset: workspace.loadedChangeset, loadedBranch: object.changeset.branch }, [object.changeset]);
    case 'label':
      return labelMenu({ place, workspaceKind }, [object.label]);
    case 'shelve':
      return shelveMenu(place, [object.shelve], { mine: false });
    default:
      return LOADING;
  }
}
