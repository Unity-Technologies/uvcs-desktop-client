import type { FileNotUpdated } from '@shared/domain/filesNotUpdated';
import type { PendingChangesSnapshot } from '@shared/domain/pendingChanges';
import type { WorkspaceKind } from '@shared/domain/workspace';
import type { PartialSwitchDisabledReason, PendingChangesAction, SwitchChangesAction, SwitchResult, SwitchShelveRecord, WholeBranchChangesAction } from '@shared/domain/switchWithChanges';
import type { CmClient } from '../cm/CmClient';
import { onLinksThemselves } from '../cm/symlinkArgs';
import { readWorkspaceLoad } from '../cm/workspaceStatus';
import { hasPendingChanges } from '../merge/hasPendingChanges';
import type { OperationContext } from '../operations/OperationTracker';
import type { SettingsStore } from '../settings/SettingsStore';
import { applyShelveCleanly } from './applyShelveCleanly';
import { moveNewItemsAside } from './moveNewItemsAside';
import { shelvedContents, summarizePending } from './pendingSnapshot';
import { failureReason } from './putShelvedChangesBack';
import { readPendingSnapshot } from './readPendingChanges';
import { privatesRenamedBySwitch } from './renamedPrivateFiles';
import { restoreOnArrival } from './restoreOnArrival';
import { rollBackSwitch } from './rollBackSwitch';
import { runSwitch } from './runSwitch';
import { selectorObjectRef } from './selectorObjectRef';
import type { ShelveFlowDependencies } from './shelveFlowDependencies';
import { newShelveRecord } from './shelveRecord';
import { switchApproach } from './switchApproach';
import { bringDisabledReason, describeSelector, leaveDisabledReason, parseSelectorSpec, partialSwitchDisabledReason, selectorPlace } from './switchSelectors';
import { createAutomaticShelve } from './verifiedShelve';
import { readWorkspaceIdentity, type WorkspaceIdentity } from './workspaceIdentity';

const IN_MERGE = "You're in the middle of a merge. Check it in or undo it before switching.";
const NEEDS_CHOICE = 'The workspace has pending changes. Choose whether to leave them, bring them along or undo them.';
const ALREADY_WHOLE = 'This workspace already has the whole branch.';
const CANT_LEAVE_ON_WHOLE_BRANCH = "Changes can't be left on a shelve as the whole branch downloads. Bring them along, or undo them.";
// `cm partial switch` takes a branch or a changeset of the workspace's repository, and neither a label, a shelve nor
// anything of another repository (docs/features/shelves-and-switching.md). Each refusal ends with the way out:
// downloading the whole branch (`downloadWholeBranch`) makes the workspace standard, and the menu of the top bar's
// workspace offers it only on a branch (`downloadsWholeBranch`), so a workspace on a changeset is told to switch to a
// branch first. The menu opens with a right-click, so the refusal says where to click.
const PARTIAL_REFUSED_TARGET: Record<PartialSwitchDisabledReason, string> = {
  label: 'a label',
  shelve: 'a shelve',
  otherRepository: 'a branch or a changeset of another repository',
};

function partialRefusal(reason: PartialSwitchDisabledReason, onBranch: boolean): string {
  const wayOut = onBranch ? 'download the whole branch first' : 'switch to a branch, then download the whole branch';
  return `A partial workspace can't switch to ${PARTIAL_REFUSED_TARGET[reason]}. To switch to one, ${wayOut}: right-click the workspace at the top of the window.`;
}

export interface SwitchDependencies extends ShelveFlowDependencies {
  /** Whether to restore changes left on the target as the switch arrives (`restoreLeftChangesAutomatically`). */
  settings: SettingsStore;
}

/**
 * Switches the workspace, taking care of its pending changes. `cm switch` only ever runs on a clean workspace
 * (whatever client.conf's PendingChangesOnSwitchAction says), so `cm` never shelves, re-applies or merges on its own:
 * 1. Shelve every pending change with the official automatic-shelve comment and check the shelve holds them all.
 * 2. Record the shelve, undo the changes, and move the added files, now private, out of the way.
 * 3. Switch. Leaving is done; bringing merges the shelve on the target when it applies cleanly,
 *    or leaves the conflicts for the merge view.
 * If anything fails before the switch lands, the changes are put back where they were (`rollBackSwitch`).
 * Discarding, which the user chose knowing the changes are lost, undoes them and switches, shelving nothing.
 */
export async function switchWithChanges(
  deps: SwitchDependencies,
  workspacePath: string,
  targetSpec: string,
  action: SwitchChangesAction | undefined,
  context: OperationContext,
): Promise<SwitchResult> {
  const workspace = await readWorkspaceIdentity(deps.cm, workspacePath);
  const kind = await deps.kindOf(workspacePath);
  assertPartialCanSwitch(kind, targetSpec, workspace);
  const snapshot = await readPendingSnapshot(deps.cm, workspacePath);
  const switching: SwitchingWorkspace = { ...workspace, kind, switchesAs: kind, notUpdated: [] };
  const result = await switchFrom(deps, workspacePath, switching, snapshot, targetSpec, action, context);
  return { ...result, renamedPrivates: await privatesRenamedBySwitch(deps.cm, workspacePath, snapshot), notUpdated: switching.notUpdated };
}

/**
 * Makes a partial workspace standard by downloading everything its branch holds. `cm` has no command to convert a
 * workspace back: a standard `cm switch` to the branch it's on does it, where `cm update` refuses a partial workspace
 * with checkouts. So this is a switch to the workspace's own selector, with its pending changes shelved as a partial
 * workspace shelves them (`cm partial shelveset`) and brought back as a standard one merges them.
 */
export async function downloadWholeBranch(
  deps: SwitchDependencies,
  workspacePath: string,
  action: WholeBranchChangesAction | undefined,
  context: OperationContext,
): Promise<SwitchResult> {
  // The type keeps 'leave' out, but the action comes from the renderer, which isn't trusted.
  if ((action as SwitchChangesAction | undefined) === 'leave') throw new Error(CANT_LEAVE_ON_WHOLE_BRANCH);
  const workspace = await readWorkspaceIdentity(deps.cm, workspacePath);
  if ((await deps.kindOf(workspacePath)) !== 'partial') throw new Error(ALREADY_WHOLE);
  const snapshot = await readPendingSnapshot(deps.cm, workspacePath);
  const ownBranch = selectorPlace(workspace.selector).spec;
  const switching: SwitchingWorkspace = { ...workspace, kind: 'partial', switchesAs: 'standard', notUpdated: [] };
  const result = await switchFrom(deps, workspacePath, switching, snapshot, ownBranch, action, context);
  return { ...result, renamedPrivates: await privatesRenamedBySwitch(deps.cm, workspacePath, snapshot), notUpdated: switching.notUpdated };
}

/**
 * What the switch knows of the workspace: where it is, how it holds its files (`kind`, which `cm` shelves its changes)
 * and how it switches (`switchesAs`, which `cm` switches it and merges its changes back). They differ only as a partial
 * workspace downloads its whole branch (`downloadWholeBranch`). `notUpdated` gathers the files the one `cm switch` of
 * the flow couldn't write (`switchWorkspace`), for its result.
 */
type SwitchingWorkspace = WorkspaceIdentity & { kind: WorkspaceKind; switchesAs: WorkspaceKind; notUpdated: FileNotUpdated[] };

function assertPartialCanSwitch(kind: WorkspaceKind, targetSpec: string, workspace: WorkspaceIdentity): void {
  if (kind !== 'partial') return;
  const reason = partialSwitchDisabledReason(targetSpec, workspace.repositoryName);
  if (reason) throw new Error(partialRefusal(reason, workspace.selector.kind === 'branch'));
}

async function switchFrom(
  deps: SwitchDependencies,
  workspacePath: string,
  workspace: SwitchingWorkspace,
  snapshot: PendingChangesSnapshot,
  targetSpec: string,
  action: SwitchChangesAction | undefined,
  context: OperationContext,
): Promise<SwitchResult> {
  const { cm } = deps;
  const summary = summarizePending(snapshot.changes);
  switch (switchApproach(summary)) {
    case 'switchAsIs':
      await switchWorkspace(deps, workspacePath, workspace, targetSpec, context);
      return { kind: 'switched', restored: await restoreOnArrival(deps, workspacePath, withoutStop(context)) };
    case 'refuseMerge':
      throw new Error(IN_MERGE);
    case 'undoUnchangedCheckouts':
      await cm.query(onLinksThemselves('undo', '--unchanged', '-r', workspacePath), { cwd: workspacePath });
      await switchWorkspace(deps, workspacePath, workspace, targetSpec, context);
      return { kind: 'undidUnchangedCheckouts', count: summary.pendingCount, restored: await restoreOnArrival(deps, workspacePath, withoutStop(context)) };
    case 'shelveChanges':
      if (action === 'discard') return discardChanges(deps, workspacePath, workspace, summary.pendingCount, targetSpec, context);
      return shelveChanges(deps, workspacePath, workspace, snapshot, targetSpec, action, context);
  }
}

/**
 * Undoes every change and switches. Nothing is shelved: the user chose to lose them. Added files stay on disk as
 * private files, as Undo in Changes leaves them (one the target has at the same path is renamed by `cm switch`).
 * With no shelve, a failure can't put anything back: its error says what is already undone instead.
 */
async function discardChanges(deps: SwitchDependencies, workspacePath: string, workspace: SwitchingWorkspace, count: number, targetSpec: string, context: OperationContext): Promise<SwitchResult> {
  const { cm } = deps;
  if (context.signal.aborted) throw new Error('The switch was cancelled.');
  const committed = withoutStop(context);
  committed.beginStep('Undoing your changes', 1, 2);
  // Links too: without `--symlink` a checked-out link stays pending (and its target would be undone instead).
  try {
    await cm.execute(onLinksThemselves('undo', '-r', workspacePath), { cwd: workspacePath });
    await assertClean(cm, workspacePath);
  } catch (error) {
    throw new Error(`${failureReason(error)}. Some of your changes may be undone already; nothing was switched.`);
  }

  committed.beginStep('Switching', 2, 2);
  try {
    await switchWorkspace(deps, workspacePath, workspace, targetSpec, committed);
  } catch (error) {
    throw new Error(`${failureReason(error)}. Your changes were undone, as you chose, but the switch didn't finish.`);
  }
  return { kind: 'discarded', count, restored: await restoreOnArrival(deps, workspacePath, committed) };
}

/** Shelves the changes and switches, then leaves them there or brings them along, as the user chose. */
async function shelveChanges(
  deps: SwitchDependencies,
  workspacePath: string,
  workspace: SwitchingWorkspace,
  snapshot: PendingChangesSnapshot,
  targetSpec: string,
  action: PendingChangesAction | undefined,
  context: OperationContext,
): Promise<SwitchResult> {
  if (!action) throw new Error(NEEDS_CHOICE);
  assertAllowed(action, targetSpec, workspace);

  if (context.signal.aborted) throw new Error('The switch was cancelled.');
  const committed = withoutStop(context);
  const record = await shelveAndSwitch(deps, workspacePath, workspace, snapshot, targetSpec, action, committed);
  if (action === 'leave') {
    const restored = await restoreOnArrival(deps, workspacePath, committed);
    return { kind: 'left', shelveId: record.shelveId, count: record.paths.length, sourceName: record.source.name, restored };
  }
  return bringChanges(deps, workspacePath, record, workspace.switchesAs, committed);
}

/**
 * Switches as the workspace switches (`switchesAs`). A switch that changes its kind may have changed it even if it
 * failed partway, so the kind is read again afterwards (`forgetKind`): a rollback then puts the changes back as the
 * workspace now is.
 */
async function switchWorkspace(deps: SwitchDependencies, workspacePath: string, workspace: SwitchingWorkspace, targetSpec: string, context: OperationContext): Promise<void> {
  try {
    workspace.notUpdated.push(...(await runSwitch(deps.cm, workspacePath, targetSpec, workspace.switchesAs, context)));
  } finally {
    if (workspace.switchesAs !== workspace.kind) deps.forgetKind(workspacePath);
  }
}

/** Once the workspace starts changing (changes shelved, a restore under way), stopping halfway would leave a mess. */
function withoutStop(context: OperationContext): OperationContext {
  return { ...context, signal: new AbortController().signal };
}

function assertAllowed(action: PendingChangesAction, targetSpec: string, workspace: WorkspaceIdentity): void {
  if (action === 'leave' && leaveDisabledReason(workspace.selector)) throw new Error("Changes can't be left on a shelve. Bring them along, or check them in first.");
  if (action === 'bring' && bringDisabledReason(targetSpec, workspace.repositoryName)) throw new Error("Your changes can't be brought to this target.");
}

async function shelveAndSwitch(
  deps: SwitchDependencies,
  workspacePath: string,
  workspace: SwitchingWorkspace,
  snapshot: PendingChangesSnapshot,
  targetSpec: string,
  mode: PendingChangesAction,
  context: OperationContext,
): Promise<SwitchShelveRecord> {
  const { cm, records } = deps;
  const steps = mode === 'bring' ? 4 : 3;
  context.beginStep('Shelving your changes', 1, steps);
  const objectRef = await sourceObjectRef(cm, workspacePath, workspace);
  const shelve = await createAutomaticShelve(cm, workspacePath, snapshot.changes, objectRef, workspace.kind, context);
  const target = selectorPlace(parseSelectorSpec(targetSpec).selector);
  const record = newShelveRecord(workspace, shelve.id, shelvedContents(snapshot), { mode, objectRef, target });
  records.save(record);

  // From here on the changes live in the shelve: any failure puts them back.
  try {
    context.beginStep('Undoing them here', 2, steps);
    // Links too: without `--symlink` a checked-out link stays pending (and its target would be undone instead).
    await cm.execute(onLinksThemselves('undo', '-r', workspacePath), { cwd: workspacePath });
    await moveNewItemsAside(cm, records, workspacePath, snapshot.changes, record, deps.backupsRoot);
    await assertClean(cm, workspacePath);

    context.beginStep('Switching', 3, steps);
    await switchWorkspace(deps, workspacePath, workspace, targetSpec, context);
  } catch (error) {
    throw await rollBackSwitch(deps, workspacePath, record, error, context);
  }

  // Record where the switch really landed, as `cm status` names it, to recognize it later.
  const landed = (await readWorkspaceLoad(cm, workspacePath)).selector;
  const switched = { ...record, target: selectorPlace(landed) };
  records.save(switched);
  return switched;
}

/** The official comment names where the changes were made. Shelve selectors have no such reference. */
async function sourceObjectRef(cm: CmClient, workspacePath: string, workspace: WorkspaceIdentity): Promise<string> {
  if (workspace.selector.kind === 'shelve') return `sh:${workspace.selector.name}`;
  const objectRef = await selectorObjectRef(cm, workspacePath, workspace.selector);
  if (!objectRef) throw new Error(`Couldn't find ${describeSelector(workspace.selector)} in the repository, so nothing was switched.`);
  return objectRef;
}

async function assertClean(cm: CmClient, workspacePath: string): Promise<void> {
  if (await hasPendingChanges(cm, workspacePath)) throw new Error('Some changes are still pending after undoing them.');
}

/** `kind` is the workspace's once switched: a partial workspace can't merge, so it applies the shelve as `cm partial` does. */
async function bringChanges(deps: SwitchDependencies, workspacePath: string, record: SwitchShelveRecord, kind: WorkspaceKind, context: OperationContext): Promise<SwitchResult> {
  context.beginStep('Bringing your changes', 4, 4);
  const mergesHere = kind !== 'partial';
  try {
    const outcome = await applyShelveCleanly(deps.cm, workspacePath, record.shelveId, kind, context);
    if (outcome.kind === 'applied') {
      await deps.leftChanges.finish(workspacePath, record);
      return { kind: 'brought' };
    }
    return { kind: 'bringPending', shelveId: record.shelveId, conflictCount: outcome.kind === 'conflicts' ? outcome.count : 0, mergesHere };
  } catch {
    // The switch is done and the changes are safe in the shelve; the merge view explains what went wrong.
    return { kind: 'bringPending', shelveId: record.shelveId, conflictCount: 0, mergesHere };
  }
}
