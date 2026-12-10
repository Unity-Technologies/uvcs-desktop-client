import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SwitchChangesAction, WholeBranchChangesAction } from '@shared/domain/switchWithChanges';
import type { WorkspaceKind } from '@shared/domain/workspace';
import { recordingContext } from '../operations/testing/recordingContext';
import { memorySettings } from '../settings/testing/memorySettings';
import { downloadWholeBranch, switchWithChanges, type SwitchDependencies } from './switchWithChanges';
import { playAlongDependencies } from './testing/playAlongDependencies';
import { playAlongWorkspace, type WorkspaceScenario } from './testing/playAlongWorkspace';

const EDITED_AND_ADDED = { 'src/a.txt': 'CH', 'src/new.txt': 'AD' };
const LEFT_ON_TASK1 = 'Automatic shelve created during switch operation (from br:37)';

let workspacePath: string;

beforeEach(async () => {
  workspacePath = join(await mkdtemp(join(tmpdir(), 'uvcs-switch-')), 'wk');
  await mkdir(join(workspacePath, 'src'), { recursive: true });
  await writeFile(join(workspacePath, 'src', 'new.txt'), 'added\n');
});

/** A workspace on /main/task1, with a `cm` that plays along, and the app's real records and left changes. */
function workspaceWith(scenario: WorkspaceScenario, { restoreLeftChangesAutomatically = false } = {}) {
  const workspace = playAlongWorkspace(workspacePath, scenario);
  return { ...workspace, ...playAlongDependencies(workspace.cm, workspacePath, memorySettings({ restoreLeftChangesAutomatically })) };
}

function switchTo(deps: SwitchDependencies, target: string, action?: SwitchChangesAction, context = recordingContext().context) {
  return switchWithChanges(deps, workspacePath, target, action, context);
}

const addedFileIsHere = (): boolean => existsSync(join(workspacePath, 'src', 'new.txt'));
/** The commands that change the workspace, in order. */
const writes = (lines: string[]): string[] => lines.filter((line) => /^(shelveset|undo|switch|merge sh:\d+ --merge)/.test(line)).map((line) => line.split(' ').slice(0, 2).join(' '));

describe('switching a workspace without changes', () => {
  it('just switches, as a process that can be stopped', async () => {
    const { deps, commands, branch } = workspaceWith({});
    const { context } = recordingContext();

    expect(await switchTo(deps, 'br:/main/task2', undefined, context)).toEqual({ kind: 'switched', notUpdated: [] });
    expect(branch()).toBe('/main/task2');
    const switched = commands.find((command) => command.args[0] === 'switch')!;
    expect(switched).toMatchObject({ via: 'execute', options: { signal: context.signal } });
    expect(switched.args).toEqual(['switch', 'br:/main/task2', '--forcedetailedprogress', '--noinput']);
  });

  it('undoes checkouts without edits and switches, asking nothing: they hold no change to lose', async () => {
    const { deps, lines, pending } = workspaceWith({ pending: { 'src/a.txt': 'CO', 'src/b.txt': 'CO' } });

    expect(await switchTo(deps, 'br:/main/task2')).toEqual({ kind: 'undidUnchangedCheckouts', count: 2, notUpdated: [] });
    expect(pending()).toEqual({});
    expect(writes(lines())).toEqual(['undo --unchanged', 'switch br:/main/task2']);
  });

  it('never counts private files as changes to take care of', async () => {
    const { deps, ran } = workspaceWith({ pending: { 'notes.txt': 'PR' } });

    expect(await switchTo(deps, 'br:/main/task2')).toEqual({ kind: 'switched', notUpdated: [] });
    expect(ran('shelveset')).toBe(false);
  });
});

/** A workspace whose kind reads partial, so `cm partial` switches and shelves it. */
function partialWorkspace(scenario: WorkspaceScenario = {}) {
  const workspace = workspaceWith(scenario);
  return { ...workspace, deps: { ...workspace.deps, kindOf: async () => 'partial' as const } };
}

describe('switching a partial workspace', () => {
  it('switches to a branch with cm partial switch, which keeps the files it was configured to load', async () => {
    const { deps, commands, branch } = partialWorkspace();

    expect(await switchTo(deps, 'br:/main/task2')).toEqual({ kind: 'switched', notUpdated: [] });
    expect(branch()).toBe('/main/task2');
    expect(commands.find((command) => command.args[0] === 'partial')).toMatchObject({ via: 'execute', args: ['partial', 'switch', 'br:/main/task2', '--noinput'] });
  });

  it('switches to a changeset of its repository with cm partial switch too', async () => {
    const { deps, commands } = partialWorkspace();

    expect(await switchTo(deps, 'cs:12')).toEqual({ kind: 'switched', notUpdated: [] });
    expect(commands.find((command) => command.args[0] === 'partial')).toMatchObject({ via: 'execute', args: ['partial', 'switch', 'cs:12', '--noinput'] });
  });

  it('brings changes along with cm partial switch too', async () => {
    const { deps, lines, branch } = partialWorkspace({ pending: EDITED_AND_ADDED });

    expect(await switchTo(deps, 'br:/main/task2', 'bring')).toEqual({ kind: 'brought', notUpdated: [] });
    expect(branch()).toBe('/main/task2');
    expect(lines().some((line) => line.startsWith('partial switch br:/main/task2'))).toBe(true);
  });

  it('leaves changes that need a merge on their shelve, saying a partial workspace can’t merge them', async () => {
    const { deps, shelves, branch } = partialWorkspace({ pending: EDITED_AND_ADDED, fail: { shelveConflicts: 1 } });

    expect(await switchTo(deps, 'br:/main/task2', 'bring')).toEqual({ kind: 'bringPending', shelveId: 7, conflictCount: 1, mergesHere: false, notUpdated: [] });
    expect(branch()).toBe('/main/task2');
    expect(shelves()).toEqual([7]);
  });

  const refuses = async (target: string, message: string, scenario: WorkspaceScenario = {}) => {
    const { deps, lines, pending } = partialWorkspace({ pending: EDITED_AND_ADDED, ...scenario });
    const before = { ...pending() };

    await expect(switchTo(deps, target, 'leave')).rejects.toThrow(message);
    expect(lines().filter((line) => /^(shelveset|undo|switch|partial)/.test(line))).toEqual([]);
    expect(pending()).toEqual(before);
  };

  it.each([
    ['lb:v1', "A partial workspace can't switch to a label. To switch to one, download the whole branch first: right-click the workspace at the top of the window."],
    ['sh:4', "A partial workspace can't switch to a shelve. To switch to one, download the whole branch first: right-click the workspace at the top of the window."],
  ])('refuses %s, touching nothing, and says the way out: cm partial switch takes only a branch or a changeset', (target, message) => refuses(target, message));

  it.each(['br:/main@other@local', 'cs:12@other@local'])('refuses %s of another repository, touching nothing, and says the way out', (target) =>
    refuses(target, "A partial workspace can't switch to a branch or a changeset of another repository. To switch to one, download the whole branch first: right-click the workspace at the top of the window."));

  it('on a changeset, says to switch to a branch first: only on a branch can it download the whole branch', () =>
    refuses('lb:v1', "A partial workspace can't switch to a label. To switch to one, switch to a branch, then download the whole branch: right-click the workspace at the top of the window.", { onChangeset: 12 }));
});

describe('downloading the whole branch into a partial workspace', () => {
  function downloadWhole(deps: SwitchDependencies, action?: WholeBranchChangesAction) {
    return downloadWholeBranch(deps, workspacePath, action, recordingContext().context);
  }

  /** The commands that change the workspace, in order, `cm partial`'s with their first word. */
  const changes = (lines: string[]): string[] =>
    lines
      .filter((line) => /^(partial )?(shelveset|undo|switch|merge sh:\d+ --merge)/.test(line))
      .map((line) => line.split(' ').slice(0, line.startsWith('partial ') ? 3 : 2).join(' '));

  it('switches to its own branch with a standard cm switch, which downloads everything and makes it standard', async () => {
    const { deps, commands, branch } = partialWorkspace();

    expect(await downloadWhole(deps)).toEqual({ kind: 'switched', notUpdated: [] });
    expect(branch()).toBe('/main/task1');
    expect(commands.some((command) => command.args[0] === 'partial')).toBe(false);
    expect(commands.find((command) => command.args[0] === 'switch')).toMatchObject({ via: 'execute', args: ['switch', 'br:/main/task1', '--forcedetailedprogress', '--noinput'] });
  });

  it('shelves the changes as a partial workspace does, then brings them back as a standard one merges', async () => {
    const { deps, lines, pending, branch } = partialWorkspace({ pending: EDITED_AND_ADDED });

    expect(await downloadWhole(deps, 'bring')).toEqual({ kind: 'brought', notUpdated: [] });
    expect(changes(lines())).toEqual(['partial shelveset create', 'undo -r', 'switch br:/main/task1', 'merge sh:7', 'shelveset delete']);
    expect(branch()).toBe('/main/task1');
    expect(pending()).toEqual(EDITED_AND_ADDED);
  });

  it('leaves changes that need a merge for the merge view, which the now standard workspace can take', async () => {
    const { deps, shelves } = partialWorkspace({ pending: EDITED_AND_ADDED, fail: { shelveConflicts: 1 } });

    expect(await downloadWhole(deps, 'bring')).toEqual({ kind: 'bringPending', shelveId: 7, conflictCount: 1, mergesHere: true, notUpdated: [] });
    expect(shelves()).toEqual([7]);
  });

  it('undoes the changes first when the user chose to lose them', async () => {
    const { deps, lines, pending } = partialWorkspace({ pending: EDITED_AND_ADDED });

    expect(await downloadWhole(deps, 'discard')).toMatchObject({ kind: 'discarded', count: 2 });
    expect(changes(lines())).toEqual(['undo -r', 'switch br:/main/task1']);
    expect(pending()).toEqual({});
  });

  it('asks what to do with pending changes, touching nothing', async () => {
    const { deps, lines, pending } = partialWorkspace({ pending: EDITED_AND_ADDED });

    await expect(downloadWhole(deps)).rejects.toThrow('The workspace has pending changes.');
    expect(changes(lines())).toEqual([]);
    expect(pending()).toEqual(EDITED_AND_ADDED);
  });

  it('puts the changes back as the workspace now is after the switch that makes it standard fails: cm may have converted it', async () => {
    const workspace = partialWorkspace({ pending: EDITED_AND_ADDED, fail: { switchBack: true } });
    let kind: WorkspaceKind = 'partial';
    const deps = { ...workspace.deps, kindOf: async () => kind, forgetKind: () => (kind = 'standard') };

    await expect(downloadWhole(deps, 'bring')).rejects.toThrow('Your changes were put back.');
    expect(changes(workspace.lines())).toEqual(['partial shelveset create', 'undo -r', 'switch br:/main/task1', 'merge sh:7', 'shelveset delete']);
    expect(workspace.pending()).toEqual(EDITED_AND_ADDED);
  });

  it('refuses a standard workspace, touching nothing: it has the whole branch already', async () => {
    const { deps, lines } = workspaceWith({});

    await expect(downloadWhole(deps)).rejects.toThrow('This workspace already has the whole branch.');
    expect(changes(lines())).toEqual([]);
  });

  it('refuses to leave the changes on a shelve, touching nothing: they stay on this branch, so they come along or are undone', async () => {
    const { deps, lines, pending } = partialWorkspace({ pending: EDITED_AND_ADDED });
    const before = { ...pending() };
    const leave = 'leave' as WholeBranchChangesAction; // what an untrusted renderer could still send

    await expect(downloadWhole(deps, leave)).rejects.toThrow("Changes can't be left on a shelve as the whole branch downloads. Bring them along, or undo them.");
    expect(changes(lines())).toEqual([]);
    expect(pending()).toEqual(before);
  });
});

describe('switching with changes refuses, touching nothing,', () => {
  const refuses = async (scenario: WorkspaceScenario, target: string, action: SwitchChangesAction | undefined, message: string | RegExp) => {
    const { deps, lines, pending } = workspaceWith(scenario);
    const before = { ...pending() };

    await expect(switchTo(deps, target, action)).rejects.toThrow(message);
    expect(writes(lines())).toEqual([]);
    expect(pending()).toEqual(before);
  };

  it('until the user chooses to leave, bring or undo the changes', () =>
    refuses({ pending: EDITED_AND_ADDED }, 'br:/main/task2', undefined, 'The workspace has pending changes. Choose whether to leave them, bring them along or undo them.'));

  it('in the middle of a merge, which no shelve can hold', () =>
    refuses({ pending: { 'src/a.txt': 'CH' }, mergingFrom: 3 }, 'br:/main/task2', 'leave', "You're in the middle of a merge. Check it in or undo it before switching."));

  it('leaving changes on a shelve, which takes none', () =>
    refuses({ pending: EDITED_AND_ADDED, onShelve: 4 }, 'br:/main/task2', 'leave', "Changes can't be left on a shelve. Bring them along, or check them in first."));

  it('bringing changes to a label, a fixed snapshot', () => refuses({ pending: EDITED_AND_ADDED }, 'lb:v1', 'bring', "Your changes can't be brought to this target."));

  it('bringing changes to another repository', () => refuses({ pending: EDITED_AND_ADDED }, 'br:/main@other@local', 'bring', "Your changes can't be brought to this target."));

  it('once stopped before anything was shelved', async () => {
    const { deps, lines } = workspaceWith({ pending: EDITED_AND_ADDED });
    const stop = new AbortController();
    stop.abort();

    await expect(switchTo(deps, 'br:/main/task2', 'leave', recordingContext(stop.signal).context)).rejects.toThrow('The switch was cancelled.');
    expect(writes(lines())).toEqual([]);
  });

  it("when the branch can't be found to name where the changes were made", () =>
    refuses({ pending: EDITED_AND_ADDED, knownBranches: ['/main/task2'] }, 'br:/main/task2', 'leave', "Couldn't find /main/task1 in the repository, so nothing was switched."));
});

describe('the shelve must hold every change before anything is undone', () => {
  it('deletes a shelve that misses a change, and leaves the workspace as it was', async () => {
    const { deps, lines, shelves, pending } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { shelveMisses: 'src/a.txt' } });

    await expect(switchTo(deps, 'br:/main/task2', 'leave')).rejects.toThrow("Some changes couldn't be shelved (src/a.txt), so the workspace was left as it was. Check them in first.");
    expect(shelves()).toEqual([]);
    expect(writes(lines())).toEqual(['shelveset create', 'shelveset delete']);
    expect(pending()).toEqual(EDITED_AND_ADDED);
  });

  it('deletes every shelve when changes under an xlink were shelved apart', async () => {
    const { deps, lines } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { shelveSplits: true } });

    await expect(switchTo(deps, 'br:/main/task2', 'leave')).rejects.toThrow("Changes inside Xlinks can't be shelved yet. Check them in first.");
    expect(lines().filter((line) => line.startsWith('shelveset delete'))).toEqual(['shelveset delete sh:7@eco@local', 'shelveset delete sh:3@lib@local']);
    expect(lines().some((line) => line.startsWith('undo') || line.startsWith('switch'))).toBe(false);
  });
});

describe('leaving the changes', () => {
  it('shelves them with the official comment, undoes them, moves added files aside and switches', async () => {
    const { deps, lines, shelveComment, branch, pending } = workspaceWith({ pending: EDITED_AND_ADDED });

    expect(await switchTo(deps, 'br:/main/task2', 'leave')).toEqual({ kind: 'left', shelveId: 7, count: 2, sourceName: '/main/task1', notUpdated: [] });

    expect(writes(lines())).toEqual(['shelveset create', 'undo -r', 'switch br:/main/task2']);
    // Links themselves too: a checked-out link would stay pending otherwise.
    expect(lines()).toContain(`undo -r ${workspacePath} --symlink`);
    expect(shelveComment(7)).toBe(LEFT_ON_TASK1);
    expect(branch()).toBe('/main/task2');
    expect(pending()).toEqual({});
    // An added file stays on disk once undone: it would show up on the target as a private file.
    expect(addedFileIsHere()).toBe(false);
  });

  it('records the shelve before undoing anything, so the changes are found again whatever happens next', async () => {
    const { deps, records, recordOf } = workspaceWith({ pending: EDITED_AND_ADDED });
    const undo = deps.cm.execute;
    let recordedBeforeUndo = false;
    deps.cm.execute = async (args, options) => {
      if (args[0] === 'undo') recordedBeforeUndo = records.forWorkspace('a0411612-d36e-4eca-b9b5-97acad5969ea').length === 1;
      return undo(args, options);
    };

    await switchTo(deps, 'br:/main/task2', 'leave');
    expect(recordedBeforeUndo).toBe(true);
    expect(recordOf(7)).toMatchObject({
      mode: 'leave',
      source: { spec: 'br:/main/task1', name: '/main/task1', objectRef: 'br:37' },
      target: { spec: 'br:/main/task2', name: '/main/task2' },
      paths: ['src/a.txt', 'src/new.txt'],
      backup: { paths: ['src/new.txt'] },
    });
  });

  it('keeps each change in its changelist for when they come back', async () => {
    const { deps, recordOf } = workspaceWith({ pending: EDITED_AND_ADDED, changelists: [{ name: 'UI work', description: 'polish', paths: ['src/a.txt'] }] });

    await switchTo(deps, 'br:/main/task2', 'leave');
    expect(recordOf(7)!.changelists).toEqual([{ name: 'UI work', description: 'polish', paths: ['src/a.txt'] }]);
  });

  it('records where the switch really landed, as cm names it', async () => {
    const { deps, recordOf } = workspaceWith({ pending: EDITED_AND_ADDED });

    await switchTo(deps, '/main/task2', 'leave');
    expect(recordOf(7)!.target).toEqual({ spec: 'br:/main/task2', name: '/main/task2' });
  });

  it('tells which private files the switch renamed because the target has a file there', async () => {
    await writeFile(join(workspacePath, 'src', 'notes.txt'), 'mine\n');
    await writeFile(join(workspacePath, 'src', 'notes.txt.private.0'), 'mine\n');
    const { deps } = workspaceWith({ pending: { ...EDITED_AND_ADDED, 'src/notes.txt': 'PR' }, privateInTheWay: 'src/notes.txt' });

    expect(await switchTo(deps, 'br:/main/task2', 'leave')).toMatchObject({ renamedPrivates: [{ path: 'src/notes.txt', renamedTo: 'src/notes.txt.private.0' }] });
  });
});

describe('undoing the changes', () => {
  it('undoes them and switches, shelving nothing: the user chose to lose them', async () => {
    const { deps, lines, shelves, records, branch, pending } = workspaceWith({ pending: EDITED_AND_ADDED });

    expect(await switchTo(deps, 'br:/main/task2', 'discard')).toEqual({ kind: 'discarded', count: 2, notUpdated: [] });
    expect(writes(lines())).toEqual(['undo -r', 'switch br:/main/task2']);
    // Links themselves too, as when shelving.
    expect(lines()).toContain(`undo -r ${workspacePath} --symlink`);
    expect(shelves()).toEqual([]);
    expect(records.forWorkspace('a0411612-d36e-4eca-b9b5-97acad5969ea')).toEqual([]);
    expect(branch()).toBe('/main/task2');
    expect(pending()).toEqual({});
  });

  it('keeps added files on disk as private files, as Undo in Changes does', async () => {
    const { deps } = workspaceWith({ pending: EDITED_AND_ADDED });

    await switchTo(deps, 'br:/main/task2', 'discard');
    expect(addedFileIsHere()).toBe(true);
  });

  it('undoes them on a shelve too, where changes can’t be left', async () => {
    const { deps, branch } = workspaceWith({ pending: EDITED_AND_ADDED, onShelve: 4 });

    expect(await switchTo(deps, 'br:/main/task2', 'discard')).toMatchObject({ kind: 'discarded' });
    expect(branch()).toBe('/main/task2');
  });

  it('touches nothing once stopped before undoing', async () => {
    const { deps, lines, pending } = workspaceWith({ pending: EDITED_AND_ADDED });
    const stop = new AbortController();
    stop.abort();

    await expect(switchTo(deps, 'br:/main/task2', 'discard', recordingContext(stop.signal).context)).rejects.toThrow('The switch was cancelled.');
    expect(writes(lines())).toEqual([]);
    expect(pending()).toEqual(EDITED_AND_ADDED);
  });

  it('stays where it is when changes are still pending after undoing them, saying some may be undone', async () => {
    const { deps, lines, branch } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { undoLeavesChanges: true } });

    await expect(switchTo(deps, 'br:/main/task2', 'discard')).rejects.toThrow(
      'Some changes are still pending after undoing them. Some of your changes may be undone already; nothing was switched.',
    );
    expect(writes(lines())).toEqual(['undo -r']);
    expect(branch()).toBe('/main/task1');
  });

  it('stays where it is when undoing fails, without a shelve to put anything back from', async () => {
    const { deps, ran, shelves, records, branch } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { undo: 'The file is in use.' } });

    await expect(switchTo(deps, 'br:/main/task2', 'discard')).rejects.toThrow('The file is in use. Some of your changes may be undone already; nothing was switched.');
    expect(ran('switch')).toBe(false);
    expect(branch()).toBe('/main/task1');
    expect(shelves()).toEqual([]);
    expect(records.forWorkspace('a0411612-d36e-4eca-b9b5-97acad5969ea')).toEqual([]);
  });

  it('says the changes are already undone when the switch fails', async () => {
    const { deps, lines, shelves, pending } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { switchTo: '/main/task2' } });

    await expect(switchTo(deps, 'br:/main/task2', 'discard')).rejects.toThrow(
      "Access to the path is denied. Your changes were undone, as you chose, but the switch didn't finish.",
    );
    // Nothing to put back: no shelve, and no switching back to restore one.
    expect(writes(lines())).toEqual(['undo -r', 'switch br:/main/task2']);
    expect(shelves()).toEqual([]);
    expect(pending()).toEqual({});
  });

  it('switches as a step that can’t be stopped: the changes are already gone', async () => {
    const { deps, commands } = workspaceWith({ pending: EDITED_AND_ADDED });
    const { context } = recordingContext();

    await switchTo(deps, 'br:/main/task2', 'discard', context);
    expect(commands.find((command) => command.args[0] === 'switch')!.options?.signal).not.toBe(context.signal);
  });

  it('restores changes left on the target, as any switch does', async () => {
    const workspace = workspaceWith({ branch: '/main/task2', pending: { 'src/b.txt': 'CH' } }, { restoreLeftChangesAutomatically: true });
    await switchTo(workspace.deps, 'br:/main/task1', 'leave');
    workspace.pending()['src/c.txt'] = 'CH';

    expect(await switchTo(workspace.deps, 'br:/main/task2', 'discard')).toEqual({ kind: 'discarded', count: 1, restored: { count: 1 }, notUpdated: [] });
    expect(workspace.pending()).toEqual({ 'src/b.txt': 'CH' });
  });
});

describe('bringing the changes', () => {
  it('merges the shelve on the target, puts the added files back and deletes the shelve', async () => {
    const { deps, lines, pending, deletedShelves, recordOf, branch } = workspaceWith({ pending: EDITED_AND_ADDED });

    expect(await switchTo(deps, 'br:/main/task2', 'bring')).toEqual({ kind: 'brought', notUpdated: [] });

    expect(writes(lines())).toEqual(['shelveset create', 'undo -r', 'switch br:/main/task2', 'merge sh:7', 'shelveset delete']);
    expect(lines()).toContainEqual(expect.stringMatching(/^merge sh:7 --merge .*--nointeractiveresolution/));
    expect(branch()).toBe('/main/task2');
    expect(pending()).toEqual(EDITED_AND_ADDED);
    expect(await readFile(join(workspacePath, 'src', 'new.txt'), 'utf8')).toBe('added\n');
    expect(deletedShelves).toEqual([7]);
    expect(recordOf(7)).toBeUndefined();
  });

  it('moves the added files aside while switching, so the target never gets them as private files', async () => {
    const { deps } = workspaceWith({ pending: EDITED_AND_ADDED });
    const execute = deps.cm.execute;
    let addedFileDuringSwitch: boolean | undefined;
    deps.cm.execute = async (args, options) => {
      if (args[0] === 'switch') addedFileDuringSwitch = addedFileIsHere();
      return execute(args, options);
    };

    await switchTo(deps, 'br:/main/task2', 'bring');
    expect(addedFileDuringSwitch).toBe(false);
  });

  it('leaves conflicts for the merge view, keeping the shelve and its record on the target', async () => {
    const { deps, recordOf, shelves, branch } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { shelveConflicts: 2 } });

    expect(await switchTo(deps, 'br:/main/task2', 'bring')).toEqual({ kind: 'bringPending', shelveId: 7, conflictCount: 2, mergesHere: true, notUpdated: [] });
    expect(branch()).toBe('/main/task2');
    expect(shelves()).toEqual([7]);
    expect(recordOf(7)).toMatchObject({ mode: 'bring', target: { spec: 'br:/main/task2' } });
  });

  it('keeps the switch when bringing fails: the changes wait safe in the shelve', async () => {
    const { deps, shelves, branch } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { shelveMerge: 'The merge failed.' } });

    expect(await switchTo(deps, 'br:/main/task2', 'bring')).toEqual({ kind: 'bringPending', shelveId: 7, conflictCount: 0, mergesHere: true, notUpdated: [] });
    expect(branch()).toBe('/main/task2');
    expect(shelves()).toEqual([7]);
  });
});

describe('a failure after shelving puts the changes back', () => {
  it('when undoing them fails: changes never undone are still here, and only the shelve goes', async () => {
    const { deps, pending, deletedShelves, recordOf, ran } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { undo: 'The file is in use.' } });

    await expect(switchTo(deps, 'br:/main/task2', 'leave')).rejects.toThrow('The file is in use. Your changes were put back.');
    expect(ran('switch')).toBe(false);
    expect(pending()).toEqual(EDITED_AND_ADDED);
    expect(deletedShelves).toEqual([7]);
    expect(recordOf(7)).toBeUndefined();
  });

  it('when changes are still pending after undoing them, without switching', async () => {
    const { deps, ran } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { undoLeavesChanges: true } });

    await expect(switchTo(deps, 'br:/main/task2', 'leave')).rejects.toThrow('Some changes are still pending after undoing them. Your changes were put back.');
    expect(ran('switch')).toBe(false);
  });

  it('going back to the source first when the switch failed halfway', async () => {
    const { deps, lines, branch, pending } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { switchTo: '/main/task2' } });

    await expect(switchTo(deps, 'br:/main/task2', 'bring')).rejects.toThrow('Access to the path is denied. Your changes were put back.');
    expect(writes(lines())).toEqual(['shelveset create', 'undo -r', 'switch br:/main/task2', 'switch br:/main/task1', 'merge sh:7', 'shelveset delete']);
    expect(branch()).toBe('/main/task1');
    expect(pending()).toEqual(EDITED_AND_ADDED);
    expect(addedFileIsHere()).toBe(true);
  });

  it("or says where to go to restore them when it can't go back", async () => {
    const { deps, recordOf, shelves } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { switchTo: '/main/task2', switchBack: true } });

    await expect(switchTo(deps, 'br:/main/task2', 'bring')).rejects.toThrow(
      'Access to the path is denied. Your changes are safe in shelve 7; switch back to /main/task1 to restore them.',
    );
    expect(shelves()).toEqual([7]);
    // Offered as left changes once the workspace is back on the source.
    expect(recordOf(7)).toMatchObject({ mode: 'leave', source: { spec: 'br:/main/task1' } });
  });

  it("or offers them in Changes when they don't merge back cleanly", async () => {
    const { deps, recordOf, shelves } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { switchTo: '/main/task2', shelveConflicts: 1 } });

    await expect(switchTo(deps, 'br:/main/task2', 'bring')).rejects.toThrow('Access to the path is denied. Your changes are safe in shelve 7; restore them from Changes.');
    expect(shelves()).toEqual([7]);
    expect(recordOf(7)).toMatchObject({ mode: 'leave' });
  });
});

describe('arriving where changes were left', () => {
  /** Changes left on /main/task2 earlier, by this app. */
  async function leftOnTask2(options: { restoreLeftChangesAutomatically: boolean }) {
    const workspace = workspaceWith({ branch: '/main/task2', pending: { 'src/b.txt': 'CH' } }, options);
    await switchTo(workspace.deps, 'br:/main/task1', 'leave');
    return workspace;
  }

  it('restores them right away when the setting allows it and they apply cleanly', async () => {
    const { deps, pending, recordOf } = await leftOnTask2({ restoreLeftChangesAutomatically: true });

    expect(await switchTo(deps, 'br:/main/task2')).toEqual({ kind: 'switched', restored: { count: 1 }, notUpdated: [] });
    expect(pending()).toEqual({ 'src/b.txt': 'CH' });
    expect(recordOf(7)).toBeUndefined();
  });

  it('leaves them for "Welcome back" when the setting says so', async () => {
    const { deps, pending, recordOf } = await leftOnTask2({ restoreLeftChangesAutomatically: false });

    expect(await switchTo(deps, 'br:/main/task2')).toEqual({ kind: 'switched', notUpdated: [] });
    expect(pending()).toEqual({});
    expect(recordOf(7)).toBeDefined();
  });

  it('leaves the choice to "Welcome back" when changes were left there more than once', async () => {
    const workspace = workspaceWith({ branch: '/main/task2', pending: { 'src/b.txt': 'CH' } });
    await switchTo(workspace.deps, 'br:/main/task1', 'leave');
    await switchTo(workspace.deps, 'br:/main/task2');
    workspace.pending()['src/c.txt'] = 'CH';
    await switchTo(workspace.deps, 'br:/main/task1', 'leave');
    workspace.deps.settings.update({ restoreLeftChangesAutomatically: true });

    expect(await switchTo(workspace.deps, 'br:/main/task2')).toEqual({ kind: 'switched', notUpdated: [] });
    expect(workspace.shelves()).toEqual([7, 8]);
  });

  it("asks the server nothing about left changes when this app left none there", async () => {
    const { deps, ran } = workspaceWith({}, { restoreLeftChangesAutomatically: true });

    await switchTo(deps, 'br:/main/task2');
    expect(ran('find shelve')).toBe(false);
  });
});

describe('a switch that lands but leaves a file another program holds', () => {
  const HELD = { path: 'src/a.txt', reason: 'inUse', message: 'The process cannot access the file because it is being used by another process.' };

  it('switches all the same, naming the file', async () => {
    const { deps, branch } = workspaceWith({ fail: { switchCantWrite: 'src/a.txt' } });

    expect(await switchTo(deps, 'br:/main/task2')).toEqual({ kind: 'switched', notUpdated: [HELD] });
    expect(branch()).toBe('/main/task2');
  });

  it('brings the changes along instead of putting them back: the workspace is on the target', async () => {
    const { deps, lines, branch, pending, deletedShelves } = workspaceWith({ pending: EDITED_AND_ADDED, fail: { switchCantWrite: 'src/a.txt' } });

    expect(await switchTo(deps, 'br:/main/task2', 'bring')).toEqual({ kind: 'brought', notUpdated: [HELD] });
    expect(writes(lines())).toEqual(['shelveset create', 'undo -r', 'switch br:/main/task2', 'merge sh:7', 'shelveset delete']);
    expect(branch()).toBe('/main/task2');
    expect(pending()).toEqual(EDITED_AND_ADDED);
    expect(deletedShelves).toEqual([7]);
  });
});
