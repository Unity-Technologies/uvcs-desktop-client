import { describe, expect, it } from 'vitest';
import type { FileConflict } from '@shared/domain/merge';
import { mergePlanOf, type PrintedMergePlan } from '../cm/mergeOutput';
import { cmFails, fakeCmClient, optionValue } from '../cm/testing/fakeCmClient';
import { folderListing, recordsIn, recordsOutput, statusHeader } from '../cm/testing/cmOutput';
import { readTreeItem, TREE_ITEM_FORMAT, TREE_ITEMS } from '../cm/treeItems';

const treeItemsIn = (output: string) => recordsIn(output, readTreeItem);
import { conflictListingArgs, destinationTree, noLoadedTreeMessage, withConflictRepositories, withRepositories } from './conflictRepositories';

const XLINKED = '/01project/src/client/plugins/editor-plugin/Packages/com.acme.editor.tests/Infrastructure/DiffWindowMockExtensions.cs';
const OWN = '/01project/src/client/cm/commands/merge/MergePrinter.cs';
const TEXTURE = '/01project/Assets/Textures/Grass.png';

const plan = (paths: string[]): PrintedMergePlan => ({
  status: 'ready',
  contributors: { source: { changesetId: 278738, branch: '/main/task1008583' }, destination: { changesetId: 278648, branch: '/main' } },
  changes: [],
  fileConflicts: paths.map((path) => ({ path, itemId: 425954, baseChangeset: 16828, sourceChangeset: 17092, destinationChangeset: 16973 })),
  directoryConflicts: [],
  warnings: [],
});

// `cm ls <paths> --tree=cs:278738 --format=TREE_ITEM_FORMAT` in acme@acme@cloud, where editor-plugin is an xlink to editorGUI.
const LISTING = recordsOutput(
  TREE_ITEMS,
  { name: 'DiffWindowMockExtensions.cs', wkpath: XLINKED, type: 'txt', size: 812, changeset: 17092, repspec: 'rep:editorGUI@acme@cloud', revid: 432251, itemid: 425954 },
  { name: 'MergePrinter.cs', wkpath: OWN, type: 'txt', size: 4211, changeset: 276520, repspec: 'rep:acme@acme@cloud', revid: 31259533, itemid: 420525 },
  { name: 'Grass.png', wkpath: TEXTURE, type: 'bin', size: 30889126, changeset: 276611, repspec: 'rep:acme@acme@cloud', revid: 31259610, itemid: 420530 },
);

describe('noLoadedTreeMessage', () => {
  it('says what to do on a shelve and in a partial workspace, neither of which has one changeset loaded', () => {
    expect(noLoadedTreeMessage({ kind: 'shelve', name: '3' })).toMatch(/shelve.*Switch it to a branch/);
    expect(noLoadedTreeMessage({ kind: 'branch', name: '/main' })).toMatch(/partial workspace.*standard workspace/);
  });
});

describe('destinationTree', () => {
  it('is the destination contributor, else the branch merged into, else the workspace tells', () => {
    const withoutContributors = { ...plan([OWN]), contributors: undefined };
    expect(destinationTree({ kind: 'merge', sourceSpec: 'br:/main/task1008583' }, plan([OWN]))).toBe('cs:278648');
    expect(destinationTree({ kind: 'merge', sourceSpec: 'cs:5', destinationBranch: '/main' }, withoutContributors)).toBe('br:/main');
    expect(destinationTree({ kind: 'merge', sourceSpec: 'cs:5' }, withoutContributors)).toBeNull();
  });
});

describe('conflictListingArgs', () => {
  it('lists the conflicting files, and the folders holding directory conflicts, in the tree the merge goes into', () => {
    expect(conflictListingArgs([XLINKED, OWN], 'cs:278648')).toEqual(['ls', XLINKED, OWN, '--tree=cs:278648', TREE_ITEM_FORMAT]);
  });
});

describe('withRepositories', () => {
  it("names the xlinked repository of a file under a writable xlink, and the merged one's for the others, with the destination's revision there", () => {
    expect(withRepositories(plan([XLINKED, OWN]), treeItemsIn(LISTING)).fileConflicts.map(({ path, repository, destinationRevisionId }) => ({ path, repository, destinationRevisionId }))).toEqual([
      { path: XLINKED, repository: 'editorGUI@acme@cloud', destinationRevisionId: 432251 },
      { path: OWN, repository: 'acme@acme@cloud', destinationRevisionId: 31259533 },
    ]);
  });

  it("tells a binary by the type cm keeps for the destination's revision, with no byte of it read", () => {
    expect(withRepositories(plan([OWN, TEXTURE]), treeItemsIn(LISTING)).fileConflicts.map(({ path, destinationIsBinary }) => ({ path, destinationIsBinary }))).toEqual([
      { path: OWN, destinationIsBinary: false },
      { path: TEXTURE, destinationIsBinary: true },
    ]);
  });

  it('fails rather than read a conflicting file in a repository it may not be in', () => {
    expect(() => withRepositories(plan([XLINKED, '/elsewhere.cs']), treeItemsIn(LISTING))).toThrow('/elsewhere.cs');
  });

  it("fails rather than read a destination's version the listing names no revision of", () => {
    const withoutRevision = treeItemsIn(LISTING).map((item) => (item.path === OWN.slice(1) ? { ...item, revisionId: -1 } : item));
    expect(() => withRepositories(plan([XLINKED, OWN]), withoutRevision)).toThrow(`Couldn't tell which version of ${OWN} the destination has.`);
  });

  it('keeps a plan without file conflicts as it is', () => {
    expect(withRepositories(plan([]), []).fileConflicts).toEqual([]);
  });
});

describe('withConflictRepositories after a directory decision', () => {
  const MOVED = '/01project/maps/MergePrinter.cs';
  const completed: FileConflict = { path: OWN, destinationPath: OWN, itemId: 425954, baseChangeset: 16828, sourceChangeset: 17092, destinationChangeset: 16973, repository: 'acme@acme@cloud', destinationRevisionId: 31259533, destinationIsBinary: false };

  it('takes a file conflict completed before at the path the decision moved it to, listing only the others', async () => {
    const { cm, lines } = fakeCmClient({ ls: recordsOutput(TREE_ITEMS, { name: 'Grass.png', wkpath: TEXTURE, type: 'bin', size: 1, changeset: 1, repspec: 'rep:acme@acme@cloud', revid: 31259610, itemid: 420530 }) });
    const moved = plan([MOVED, TEXTURE]);
    moved.fileConflicts[1] = { ...moved.fileConflicts[1]!, itemId: 420530 };

    const completedPlan = await withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, moved, undefined, { fileConflicts: [completed], directoryConflicts: [] });

    expect(completedPlan.fileConflicts).toEqual([
      { ...completed, path: MOVED },
      expect.objectContaining({ path: TEXTURE, destinationRevisionId: 31259610, destinationIsBinary: true }),
    ]);
    expect(lines()).toEqual([conflictListingArgs([moved.fileConflicts[1]!.path], 'cs:278648').join(' ')]);
  });

  // Moved by the destination into a folder added on both sides, a file changed on both is revealed where the source
  // has it once the incoming folder is kept: the destination's tree has no such path, the source's has it.
  const ENEMY = '/01project/plugins/editor-plugin/Enemy.fbx';
  const notInTree = (path: string) => cmFails(`Can't resolve the selector for the item ${path}`);
  const enemyInSource = recordsOutput(TREE_ITEMS, { name: 'Enemy.fbx', wkpath: ENEMY, type: 'bin', size: 9, changeset: 17092, repspec: 'rep:editorGUI@acme@cloud', revid: 432299, itemid: 425960 });
  const textureInDestination = recordsOutput(TREE_ITEMS, { name: 'Grass.png', wkpath: TEXTURE, type: 'bin', size: 1, changeset: 1, repspec: 'rep:acme@acme@cloud', revid: 31259610, itemid: 420530 });
  const revealedPlan = (): PrintedMergePlan => {
    const revealed = plan([ENEMY, TEXTURE, MOVED]);
    revealed.fileConflicts[0] = { ...revealed.fileConflicts[0]!, itemId: 425960 };
    revealed.fileConflicts[1] = { ...revealed.fileConflicts[1]!, itemId: 420530 };
    return revealed;
  };

  it("lists a file conflict the decision revealed where the destination's tree has no such path in the source's, and reads it by item", async () => {
    const { cm, lines } = fakeCmClient({
      ls: ({ args }) => {
        if (optionValue(args, '--tree=') === 'cs:278738') return enemyInSource;
        return args.includes(ENEMY) ? notInTree(ENEMY) : textureInDestination;
      },
    });

    const completedPlan = await withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, revealedPlan(), undefined, { fileConflicts: [completed], directoryConflicts: [] });

    // The repository and type its listing in the source's tree tells, under an xlink too; no destination revision.
    const [enemy, texture, moved] = completedPlan.fileConflicts;
    expect(enemy).toEqual({ ...revealedPlan().fileConflicts[0], destinationPath: ENEMY, repository: 'editorGUI@acme@cloud', destinationIsBinary: true });
    expect(texture).toMatchObject({ path: TEXTURE, destinationRevisionId: 31259610, destinationIsBinary: true });
    expect(moved).toEqual({ ...completed, path: MOVED });
    // Then listed again without it, and in the source's tree, both at once: in either order.
    const listings = lines().map((line) => line.split(' --format')[0]);
    expect(listings[0]).toBe(`ls ${ENEMY} ${TEXTURE} --tree=cs:278648`);
    expect(listings.slice(1).sort()).toEqual([`ls ${ENEMY} --tree=cs:278738`, `ls ${TEXTURE} --tree=cs:278648`].sort());
  });

  it('lists in the source\'s tree every revealed file conflict the destination\'s tree has no such path for, however many', async () => {
    const PLAYER = '/01project/plugins/editor-plugin/Player.fbx';
    const bothInSource = recordsOutput(
      TREE_ITEMS,
      { name: 'Enemy.fbx', wkpath: ENEMY, type: 'bin', size: 9, changeset: 17092, repspec: 'rep:editorGUI@acme@cloud', revid: 432299, itemid: 425960 },
      { name: 'Player.fbx', wkpath: PLAYER, type: 'bin', size: 9, changeset: 17092, repspec: 'rep:editorGUI@acme@cloud', revid: 432300, itemid: 425961 },
    );
    const { cm } = fakeCmClient({
      ls: ({ args }) => {
        if (optionValue(args, '--tree=') === 'cs:278738') return bothInSource;
        if (args.includes(ENEMY)) return cmFails(`Can't resolve the selector for the item ${ENEMY}\nCan't resolve the selector for the item ${PLAYER}\n`);
        return textureInDestination;
      },
    });
    const twoRevealed = revealedPlan();
    twoRevealed.fileConflicts.push({ ...twoRevealed.fileConflicts[0]!, path: PLAYER, itemId: 425961 });

    const completedPlan = await withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, twoRevealed, undefined, { fileConflicts: [completed], directoryConflicts: [] });

    expect(completedPlan.fileConflicts.filter((conflict) => conflict.destinationRevisionId === undefined).map((conflict) => conflict.path)).toEqual([ENEMY, PLAYER]);
  });

  it("fails as cm does when a revealed file conflict's path is in neither tree", async () => {
    const { cm } = fakeCmClient({ ls: ({ args }) => (args.includes(ENEMY) ? notInTree(ENEMY) : textureInDestination) });

    await expect(withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, revealedPlan(), undefined, { fileConflicts: [completed], directoryConflicts: [] })).rejects.toThrow(
      "Can't resolve the selector",
    );
  });

  it('fails as cm does when the listing fails otherwise after a decision, guessing nothing', async () => {
    const { cm, lines } = fakeCmClient({ ls: cmFails('The server is unreachable.') });

    await expect(withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, revealedPlan(), undefined, { fileConflicts: [completed], directoryConflicts: [] })).rejects.toThrow(
      'The server is unreachable.',
    );
    expect(lines()).toHaveLength(1);
  });

  it('fails at once when cm names no path among the conflicts as not in the tree', async () => {
    const { cm, lines } = fakeCmClient({ ls: notInTree('/01project/Other.cs') });

    await expect(withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, revealedPlan(), undefined, { fileConflicts: [completed], directoryConflicts: [] })).rejects.toThrow(
      "Can't resolve the selector",
    );
    expect(lines()).toHaveLength(1);
  });

  it('fails as cm does when listing a conflicting file fails before any decision', async () => {
    const { cm } = fakeCmClient({ ls: notInTree(ENEMY) });

    await expect(withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, plan([ENEMY]))).rejects.toThrow("Can't resolve the selector");
  });

  it('lists nothing when every file conflict was completed before', async () => {
    const { cm, commands } = fakeCmClient();

    await withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, plan([MOVED]), undefined, { fileConflicts: [completed], directoryConflicts: [] });

    expect(commands).toEqual([]);
  });
});

describe('withConflictRepositories when cm printed no contributors', () => {
  it("lists in the workspace's loaded changeset", async () => {
    const { cm, lines } = fakeCmClient({ 'status --header --xml': statusHeader('/main', { changeset: 278648 }), ls: LISTING });

    await withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'cs:5' }, { ...plan([OWN]), contributors: undefined });

    expect(lines().at(-1)).toContain('--tree=cs:278648');
  });

  it("refuses a merge into a partial workspace, which loaded no one changeset (cm prints -1)", async () => {
    const { cm } = fakeCmClient({ 'status --header --xml': statusHeader('/main', { changeset: -1 }) });

    await expect(withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'cs:5' }, { ...plan([OWN]), contributors: undefined })).rejects.toThrow(
      "partial workspace can't take a merge",
    );
  });

  it("refuses a merge into a partial workspace on a changeset too, as into any partial workspace", async () => {
    const { cm } = fakeCmClient({ 'status --header --xml': statusHeader('12', { type: 'Changeset', changeset: -1 }) });

    await expect(withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'cs:5' }, { ...plan([OWN]), contributors: undefined })).rejects.toThrow(
      "partial workspace can't take a merge",
    );
  });

  it("refuses a merge into a workspace on a shelve, whose tree can't be listed", async () => {
    const { cm } = fakeCmClient({ 'status --header --xml': statusHeader('7', { type: 'Shelve', changeset: -7 }) });

    await expect(withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'cs:5' }, { ...plan([OWN]), contributors: undefined })).rejects.toThrow('on a shelve');
  });
});

describe('withConflictRepositories with directory conflicts', () => {
  // Inside the writable xlink /01project/engine, a file one side deleted while the other changed it.
  const LEGACY = '/01project/engine/Runtime/Legacy.cs';
  const inEngine = mergePlanOf([
    ['DIR_CONFLICT', 'RM_CHG', 'Delete/Change conflict', 'Deleted.', `Deleted ${LEGACY}`, `Modified ${LEGACY}`, '19', 'False', 'RM', LEGACY, 'CHG', LEGACY],
  ]).directoryConflicts;
  const withDirectories = (paths: string[]): PrintedMergePlan => ({ ...plan(paths), directoryConflicts: inEngine });

  it('lists the folder holding each one in the same cm ls as the conflicting files, which names its repository', async () => {
    const { cm, lines } = fakeCmClient({ ls: LISTING + folderListing('engine@acme@cloud', '/01project/engine/Runtime') });

    const completed = await withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, withDirectories([OWN]));

    expect(lines()).toEqual([conflictListingArgs([OWN, '/01project/engine/Runtime'], 'cs:278648').join(' ')]);
    expect(completed.directoryConflicts[0]!.repository).toBe('engine@acme@cloud');
    expect(completed.fileConflicts[0]!.repository).toBe('acme@acme@cloud');
  });

  it("lists the folders alone when no file conflicts, and leaves the repository unknown for a folder the destination's tree doesn't hold", async () => {
    const { cm, lines } = fakeCmClient({ ls: cmFails("Can't resolve the selector for the item /01project/engine/Runtime") });

    const completed = await withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, withDirectories([]));

    expect(lines()).toEqual([conflictListingArgs(['/01project/engine/Runtime'], 'cs:278648').join(' ')]);
    expect(completed.directoryConflicts[0]!.repository).toBeUndefined();
  });

  it('lists nothing for a directory conflict known before a decision', async () => {
    const { cm, commands } = fakeCmClient();
    const known = [{ ...inEngine[0]!, repository: 'engine@acme@cloud' }];

    const completed = await withConflictRepositories(cm, '/work', { kind: 'merge', sourceSpec: 'br:/main/task1008583' }, withDirectories([]), undefined, { fileConflicts: [], directoryConflicts: known });

    expect(commands).toEqual([]);
    expect(completed.directoryConflicts[0]!.repository).toBe('engine@acme@cloud');
  });
});
