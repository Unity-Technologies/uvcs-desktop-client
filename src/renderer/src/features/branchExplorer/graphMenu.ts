import type { IssueReferenceReader } from '@shared/issueTrackers/issueReferences';
import type { CodeReviewSummary } from '@shared/domain/codeReview';
import { navigation } from '../../app/navigation/navigationStore';
import type { MenuEntry } from '../../lib/actions';
import { groupedMenu, withEntries } from '../../lib/menuGroups';
import type { MenuPlace } from '../../components/mergesOffered';
import { menuAction, menuSubmenu, type MenuHost } from '../../components/menuWords';
import { branchMenu } from '../branches/branchMenu';
import { changesetMenu } from '../changesets/changesetMenu';
import { codeReviewMenu } from '../codeReviews/codeReviewMenu';
import { labelMenu } from '../labels/labelMenu';
import type { GraphTarget } from './canvas/graphTargets';
import { branchPositionEntries, type BranchPositions } from './branchPosition';
import { graphActions } from './graphActions';
import { isSelected, type GraphSelection, type GraphSelections } from './graphSelection';
import { branchStartInGraph } from './model/branchStartInGraph';
import { labelInfo, selectedLabel } from './model/graphLabels';
import type { GraphLayout, Lane } from './model/layoutGraph';

interface GraphMenuContext extends MenuPlace {
  layout: GraphLayout;
  /** What the workspace is on, as the lists' menus take it. */
  currentBranch: string | undefined;
  loadedChangeset: number | null | undefined;
  /** The graph's objects don't say their repository; the full specs need it. */
  repository: string | undefined;
  goToChangeset: (id: number) => void;
  showRelatedTo: (branch: string) => void;
  revealCreatedBranch: (name: string) => void;
  /** Everything selected: a right-click on one of several gives the menu for all of them. */
  selections: GraphSelections;
  /** The branches moved in the repository shown: a branch's Position submenu moves it. */
  positions: BranchPositions | null;
  /** The place's tracker, which reads the issue a branch is for (`BranchMenuContext.issues`). */
  issues: IssueReferenceReader | undefined;
}

/**
 * The graph's menus are the lists' (`changesetMenu`, `branchMenu`, `labelMenu`, `codeReviewMenu`), with the graph's
 * own ways around it added in their group; "Show in Branch Explorer" would lead where the user is.
 */
export function graphMenu(target: GraphTarget | null, context: GraphMenuContext): MenuEntry[] {
  const host: MenuHost = { inBranchExplorer: true, onBranchCreated: context.revealCreatedBranch };
  if (context.selections.length > 1 && isSelected(context.selections, target)) return selectionMenu(context.selections, context, host);
  switch (target?.kind) {
    case 'changeset':
      return graphChangesetMenu(target.id, context, host);
    case 'branch':
      return graphBranchMenu(target.lane, context, host);
    case 'label': {
      const { label } = target;
      return withEntries(labelMenu(context, [labelInfo(context.layout, label, context.repository ?? '')], host), [
        menuAction('labeledChangeset', () => context.goToChangeset(label.changeset)),
      ]);
    }
    case 'codeReview':
      return graphCodeReviewMenu(target.review, context);
    case 'pending':
      // What Enter and a double-click open (`openSelection`), as the details panel's button names it.
      return [menuAction('diff', () => navigation.goToView('changes'), { label: 'Open Changes' })];
    case 'pendingMergeLink':
      return [menuAction('source', () => context.goToChangeset(target.link.sourceChangeset))];
    case 'mergeLink':
      return groupedMenu([
        menuAction('diffMerge', () => graphActions.diffChangeset(target.link.destinationChangeset)),
        menuAction('source', () => context.goToChangeset(target.link.sourceChangeset)),
        menuAction('destination', () => context.goToChangeset(target.link.destinationChangeset)),
      ]);
    case 'collapsed': // A click on it shows the changesets it stands for; it has no actions of its own.
    case undefined:
      return [];
  }
}

/**
 * A review chip sits on its branch's header, so the graph names the reviewed branch from its lanes, with no command.
 * The canvas itself gives the chip's branch menu to a right-click and the context-menu key (`targetAt(..., false)`,
 * `graphKeyboard`); this one reads as the Merge requests view's wherever a chip's menu is asked for.
 */
function graphCodeReviewMenu(review: CodeReviewSummary, { place, layout, currentBranch }: GraphMenuContext): MenuEntry[] {
  const reviewed = [...layout.lanesByBranch.values()].find((lane) => lane.branch.id === review.targetBranchId)?.branch.name;
  const workspaceOn = currentBranch === undefined ? undefined : { kind: 'branch' as const, name: currentBranch };
  return codeReviewMenu(place, [reviewed === undefined ? review : { ...review, target: { kind: 'branch', branch: reviewed } }], workspaceOn);
}

function graphChangesetMenu(id: number, { place, workspaceKind, layout, currentBranch, loadedChangeset, repository, goToChangeset }: GraphMenuContext, host: MenuHost): MenuEntry[] {
  const changeset = layout.nodes.get(id)?.changeset;
  if (!changeset) return [];
  const branchStartOf = (branch: string) => branchStartInGraph(layout, branch);
  const menu = changesetMenu({ place, workspaceKind, loadedChangeset, loadedBranch: currentBranch, repository, branchStartOf }, [changeset], host);
  return withEntries(menu, [layout.nodes.has(changeset.parent) && menuAction('parent', () => goToChangeset(changeset.parent))]);
}

function graphBranchMenu(lane: Lane, { place, workspaceKind, layout, currentBranch, repository, goToChangeset, showRelatedTo, positions, issues }: GraphMenuContext, host: MenuHost): MenuEntry[] {
  const { branch, baseChangeset } = lane;
  const menu = branchMenu({ place, workspaceKind, currentBranch, issues }, [{ ...branch, repository }], host);
  return withEntries(menu, [
    layout.nodes.has(branch.headChangeset) && menuAction('head', () => goToChangeset(branch.headChangeset)),
    baseChangeset !== null && menuAction('base', () => goToChangeset(baseChangeset)),
    menuAction('related', () => showRelatedTo(branch.name)),
    menuSubmenu('position', branchPositionEntries(layout, [lane], positions)),
  ]);
}

/**
 * The lists' menus for every object selected, which offer what applies to several (a diff of two changesets or two
 * labels, hiding or deleting branches), and Position for branches, which moves them together; the graph's ways around
 * one object (its parent, head, base) aren't for several.
 */
function selectionMenu(selections: GraphSelections, context: GraphMenuContext, host: MenuHost): MenuEntry[] {
  const { place, workspaceKind, layout, currentBranch, loadedChangeset, repository, issues } = context;
  const lead = selections.at(-1)!;
  if (lead.kind === 'branch') {
    const lanes = selections.flatMap((selection) => (selection.kind === 'branch' ? present(layout.lanesByBranch.get(selection.name)) : []));
    const branches = lanes.map(({ branch }) => ({ ...branch, repository }));
    return withEntries(branchMenu({ place, workspaceKind, currentBranch, issues }, branches, host), [menuSubmenu('position', branchPositionEntries(layout, lanes, context.positions))]);
  }
  if (lead.kind === 'changeset' && lead.label !== undefined) {
    return labelMenu({ place, workspaceKind }, selections.flatMap((selection) => present(selectedLabel(layout, selection, repository ?? ''))), host);
  }
  const changesets = selections.flatMap((selection: GraphSelection) => (selection.kind === 'changeset' ? present(layout.nodes.get(selection.id)?.changeset) : []));
  return changesetMenu({ place, workspaceKind, loadedChangeset, loadedBranch: currentBranch, repository }, changesets, host);
}

function present<T>(value: T | undefined): T[] {
  return value === undefined ? [] : [value];
}
