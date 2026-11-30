import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { workspacePlace, type Place } from '@shared/domain/place';
import type { AssetsPoint, UnityAssetsRequest } from '@shared/domain/unityAssets';
import { cmFails, fakeCmClient, type CmAnswer } from '../cm/testing/fakeCmClient';
import { treeListingOutput, type ListedRecord } from '../cm/testing/cmOutput';
import { fakeCat } from '../cm/testing/fakeCat';
import type { RevisionFile } from '../files/WorkspaceCopies';
import { RevisionDownloads } from '../unity/RevisionDownloads';
import { BRANCH_TREE_LIFE_MS, MAX_DOWNLOADED_AHEAD_BYTES, MAX_UNITY_ASSET_LOOKUPS, UNKNOWN_TEXTURE_BYTES } from '@shared/domain/unityAssets';
import { KEPT_INDEXES, RepositoryTrees } from '../unity/RepositoryTrees';
import { createUnityAssetsService } from './unityAssetsService';
import { WindowDownloads } from './WindowDownloads';

// The Materials look at a version's point of the repository (`AssetsPoint` `repository`): what `cm ls --tree` lists
// there, never the workspace's disk, whose files may be another revision's or not there at all.

const MAT_GUID = '0f2b6c1e9a8d4b3c8e7f6a5b4c3d2e1f';
const BARK_GUID = '6d1e0c9b8a7f4e3d2c1b0a9f8e7d6c5b';
const BRANCH = 'br:/main/child_1/subtask/123456';
const meta = (guid: string): string => `fileFormatVersion: 2\nguid: ${guid}\nTextureImporter:\n`;

/** The izh-27 glTF of the issue: its images in `textures/` beside it, on a branch the workspace never loaded. */
const GLTF_FOLDER: ListedRecord[] = [
  { path: '3DModels/izh-27', type: 'dir', revid: 29825 },
  { path: '3DModels/izh-27/scene.gltf', type: 'txt', size: 12952, revid: 29681 },
  { path: '3DModels/izh-27/textures', type: 'dir', revid: 29887 },
  { path: '3DModels/izh-27/textures/izh-27_baseColor.png', size: 8714025, revid: 29682, hash: 'gIxTMls7W/6uGzXpdYIprQ==' },
  { path: '3DModels/izh-27/textures/izh-27_normal.png', size: 12670152, revid: 29684 },
];

/** A Unity project whose tree model takes its textures from `Assets/Art/Textures` and a remapped `.mat`. */
const PROJECT: ListedRecord[] = [
  { path: 'Game', type: 'dir', revid: 1 },
  { path: 'Game/Assets', type: 'dir', revid: 2 },
  { path: 'Game/Assets/Art', type: 'dir', revid: 3 },
  { path: 'Game/Assets/Art/Textures', type: 'dir', revid: 4 },
  { path: 'Game/Assets/Art/Textures/bark.png', size: 10, revid: 5, changeset: 12, parentrevid: 50 },
  { path: 'Game/Assets/Art/Textures/bark.png.meta', type: 'txt', revid: 6 },
  { path: 'Game/Assets/Art/Textures/moss.png', size: 10, revid: 7, changeset: 12 },
  { path: 'Game/Assets/Art/Tree', type: 'dir', revid: 8 },
  { path: 'Game/Assets/Art/Tree/Tree.fbx', revid: 9 },
  { path: 'Game/Assets/Art/Materials', type: 'dir', revid: 10 },
  { path: 'Game/Assets/Art/Materials/Bark.mat', type: 'txt', revid: 11 },
  { path: 'Game/Assets/Art/Materials/Bark.mat.meta', type: 'txt', revid: 12 },
];
const TREE_FOLDER = PROJECT.filter((item) => item.path.startsWith('Game/Assets/Art/Tree'));
/** What each `.meta` revision holds, as the downloads read it. */
const METAS: Record<number, string> = { 6: meta(BARK_GUID), 12: meta(MAT_GUID) };

/** `cm ls <folder> --tree=<point> -R` answered from `items`: the folder and what's below it; a folder not there fails as `cm` does. */
function listing(items: ListedRecord[]): Extract<CmAnswer, (...args: never[]) => unknown> {
  return (command) => {
    const folder = command.args[1]!.replace(/^\//, '');
    const below = items.filter((item) => folder === '' || item.path === folder || item.path.startsWith(`${folder}/`));
    return below.length > 0 ? treeListingOutput(...below) : cmFails(`Can't resolve the selector for the item /${folder}`);
  };
}

async function setUp(items: ListedRecord[], { platform = 'darwin' as NodeJS.Platform, projectOnDisk = true } = {}) {
  const workspace = await mkdtemp(join(tmpdir(), 'assets-at-point-'));
  if (projectOnDisk) await mkdir(join(workspace, 'Game', 'ProjectSettings'), { recursive: true });
  const fake = fakeCmClient({ ls: listing(items) });
  const downloaded: RevisionFile[] = [];
  const fetched: RevisionFile[] = [];
  let time = 0;
  const downloads = {
    read: async (_place: Place, file: RevisionFile) => {
      downloaded.push(file);
      return Buffer.from(METAS[file.revision.revisionId] ?? 'bytes');
    },
    fetch: async (_place: Place, file: RevisionFile) => {
      fetched.push(file);
      if (file.revision.revisionId === 404) throw new Error('The specified revision was not found');
    },
    release: async () => undefined, endScope: async () => undefined, startGeneration: async () => undefined, closeWindow: async () => undefined,
  };
  const trees = new RepositoryTrees({ cm: fake.cm, downloads, platform, now: () => time });
  const unityAssets = createUnityAssetsService({ trees, downloads, windowDownloads: new WindowDownloads(downloads), watchers: { listen: () => () => undefined, coverageOf: () => 'full' }, platform });
  const find = (request: Partial<UnityAssetsRequest>, point: AssetsPoint = { kind: 'repository', at: 'cs:12' }) =>
    unityAssets.find(workspace, { modelPath: 'Game/Assets/Art/Tree/Tree.fbx', point, textures: [], guids: [], paths: [], searchTexturesGlobally: false, ...request }, 'model');
  return { workspace, unityAssets, fake, downloaded, fetched, find, later: (ms: number) => (time += ms) };
}

const lookup = (name: string, storedPaths: string[] = []) => ({ name, storedPaths, remapGuid: null });
const paths = (files: ({ path: string } | null)[]) => files.map((file) => file?.path ?? null);
const lsLines = (fake: ReturnType<typeof fakeCmClient>) => fake.commands.filter((command) => command.args[0] === 'ls').map((command) => `${command.via} ${command.args.slice(1, 3).join(' ')}`);

describe('unityAssets.find at a point of the repository', () => {
  it("finds a glTF's images beside it on a branch the workspace never loaded, by their revisions, listing only its folder", async () => {
    const { find, fake } = await setUp(GLTF_FOLDER, { projectOnDisk: false });
    const answer = await find(
      { modelPath: '3DModels/izh-27/scene.gltf', paths: ['3DModels/izh-27/textures/izh-27_baseColor.png', '3DModels/izh-27/textures/izh-27_normal.png', '3DModels/izh-27/textures/gone.png'] },
      { kind: 'repository', at: BRANCH },
    );
    expect(answer.paths).toEqual([
      { path: '3DModels/izh-27/textures/izh-27_baseColor.png', size: 8714025, stored: 'repository', revision: { revisionId: 29682, repository: 'eco@local' }, hash: 'gIxTMls7W/6uGzXpdYIprQ==' },
      { path: '3DModels/izh-27/textures/izh-27_normal.png', size: 12670152, stored: 'repository', revision: { revisionId: 29684, repository: 'eco@local' }, hash: 'hash29684==' },
      null,
    ]);
    expect(lsLines(fake)).toEqual([`execute /3DModels/izh-27 --tree=${BRANCH}`]);
  });

  it("finds a texture past the model's folder in the project's listing, asked once, in a process of its own", async () => {
    const { find, fake } = await setUp(PROJECT);
    expect(paths((await find({ textures: [lookup('bark.png'), lookup('gone.png')] })).textures)).toEqual(['Game/Assets/Art/Textures/bark.png', null]);
    expect(paths((await find({ textures: [lookup('moss.png')] })).textures)).toEqual(['Game/Assets/Art/Textures/moss.png']);
    expect(lsLines(fake)).toEqual(['execute /Game/Assets/Art/Tree --tree=cs:12', 'execute /Game --tree=cs:12']);
  });

  it('finds a remapped material by GUID through the .meta files of the point, read by revision', async () => {
    const { find, downloaded } = await setUp(PROJECT);
    const answer = await find({ guids: [MAT_GUID, BARK_GUID] });
    expect(paths(answer.guids)).toEqual(['Game/Assets/Art/Materials/Bark.mat', 'Game/Assets/Art/Textures/bark.png']);
    expect(answer.guidMisses).toBe('known');
    // Each found again is checked against its `.meta` once more (`pathOfGuid`), which the downloads keep.
    expect([...new Set(downloaded.map((file) => file.path))].sort()).toEqual(['Game/Assets/Art/Materials/Bark.mat.meta', 'Game/Assets/Art/Textures/bark.png.meta']);
  });

  it('lists each point once while kept: a changeset for good, a branch head again once it may have moved', async () => {
    const { find, fake, later } = await setUp(TREE_FOLDER);
    const branch: AssetsPoint = { kind: 'repository', at: BRANCH };
    const model = { paths: ['Game/Assets/Art/Tree/Tree.fbx'] };
    const atChangeset = 'execute /Game/Assets/Art/Tree --tree=cs:12';
    const atBranch = `execute /Game/Assets/Art/Tree --tree=${BRANCH}`;
    await Promise.all([find(model), find(model), find(model, branch), find(model, branch)]);
    // Finds run together reach `cm` in whichever order their disk checks end (`unityProjectFound`, `isFolder`): each point once, in any order.
    expect([...lsLines(fake)].sort()).toEqual([atChangeset, atBranch].sort());
    later(BRANCH_TREE_LIFE_MS);
    await Promise.all([find(model), find(model, branch)]);
    expect(lsLines(fake).slice(2)).toEqual([atBranch]);
  });

  it('lists again after a listing failed, and finds nothing where the point has no such folder', async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'assets-at-point-'));
    let fail = true;
    const fake = fakeCmClient({ ls: (command) => (fail ? ((fail = false), cmFails('The server is down')) : listing(TREE_FOLDER)(command) as string) });
    const downloads = { read: () => Promise.reject(new Error('no')), fetch: () => Promise.reject(new Error('no')), release: async () => undefined, endScope: async () => undefined, startGeneration: async () => undefined, closeWindow: async () => undefined };
    const unityAssets = createUnityAssetsService({ trees: new RepositoryTrees({ cm: fake.cm, downloads }), downloads, windowDownloads: new WindowDownloads(downloads), watchers: { listen: () => () => undefined, coverageOf: () => 'full' } });
    const request = { modelPath: 'Game/Assets/Art/Tree/Tree.fbx', point: { kind: 'repository', at: 'cs:12' } as const, textures: [], guids: [], paths: ['Game/Assets/Art/Tree/Tree.fbx'], searchTexturesGlobally: false };
    await expect(unityAssets.find(workspace, request, 'model')).rejects.toThrow('The server is down');
    expect(paths((await unityAssets.find(workspace, request, 'model')).paths)).toEqual(['Game/Assets/Art/Tree/Tree.fbx']);
    expect(paths((await unityAssets.find(workspace, { ...request, modelPath: 'Gone/Model.fbx', paths: ['Gone/a.png'] }, 'model')).paths)).toEqual([null]);
  });

  it("finds a GUID once the point's project listing that failed is listed again: one failure never sticks", async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'assets-at-point-'));
    await mkdir(join(workspace, 'Game', 'ProjectSettings'), { recursive: true });
    let failProject = true;
    const fake = fakeCmClient({
      ls: (command) => (command.args[1] === '/Game' && failProject ? cmFails('The server is down') : (listing(PROJECT)(command) as string)),
    });
    const downloads = { read: async (_place: Place, file: RevisionFile) => Buffer.from(METAS[file.revision.revisionId] ?? 'bytes'), fetch: async () => undefined, release: async () => undefined, endScope: async () => undefined, startGeneration: async () => undefined, closeWindow: async () => undefined };
    const unityAssets = createUnityAssetsService({ trees: new RepositoryTrees({ cm: fake.cm, downloads }), downloads, windowDownloads: new WindowDownloads(downloads), watchers: { listen: () => () => undefined, coverageOf: () => 'full' } });
    const request = { modelPath: 'Game/Assets/Art/Tree/Tree.fbx', point: { kind: 'repository', at: 'cs:12' } as const, textures: [], guids: [MAT_GUID], paths: [], searchTexturesGlobally: false };
    // The server is down for the whole first find: it can't tell.
    const first = await unityAssets.find(workspace, request, 'model');
    expect(first.guids).toEqual([null]);
    expect(first.guidMisses).not.toBe('known');
    failProject = false;
    expect(paths((await unityAssets.find(workspace, request, 'model')).guids)).toEqual(['Game/Assets/Art/Materials/Bark.mat']);
  });

  it('lists the folder once for both sides of a diff, each seeing it with its own change', async () => {
    const { find, fake } = await setUp(PROJECT);
    const after: AssetsPoint = { kind: 'repository', at: BRANCH };
    const before: AssetsPoint = { ...after, before: { kind: 'changes', changes: [{ path: 'Game/Assets/Art/Textures/bark.png', revision: { revisionId: 50, repository: 'eco@local' } }] } };
    const request = { textures: [lookup('bark.png')] };
    const [was, now] = await Promise.all([find(request, before), find(request, after)]);
    expect(was.textures[0]).toMatchObject({ revision: { revisionId: 50 } });
    expect(now.textures[0]).toMatchObject({ revision: { revisionId: 5 } });
    expect(lsLines(fake)).toEqual([`execute /Game/Assets/Art/Tree --tree=${BRANCH}`, `execute /Game --tree=${BRANCH}`]);
  });

  it("lists a model's project once where its folder is the project's root or Assets, never the same subtree twice", async () => {
    const { find, fake } = await setUp([...PROJECT, { path: 'Game/Assets/Rock.fbx', revid: 70 }]);
    await find({ modelPath: 'Game/Assets/Rock.fbx', textures: [lookup('bark.png')], paths: ['Game/Assets/Rock.fbx'] });
    expect(lsLines(fake)).toEqual(['execute /Game --tree=cs:12']);
  });

  it(".meta files of a folder are downloaded together, in one cm cat, past the 16 the index asks at once", async () => {
    const workspace = await mkdtemp(join(tmpdir(), 'assets-at-point-'));
    await mkdir(join(workspace, 'Game', 'ProjectSettings'), { recursive: true });
    const guidOf = (i: number) => i.toString(16).padStart(32, 'a');
    const materials: ListedRecord[] = Array.from({ length: 20 }, (_, i) => [
      { path: `Game/Assets/Art/Tree/Materials/M${i}.mat`, type: 'txt' as const, revid: 100 + 2 * i },
      { path: `Game/Assets/Art/Tree/Materials/M${i}.mat.meta`, type: 'txt' as const, revid: 101 + 2 * i },
    ]).flat();
    const fake = fakeCmClient({
      ls: listing([...TREE_FOLDER, { path: 'Game/Assets/Art/Tree/Materials', type: 'dir', revid: 99 }, ...materials]),
      cat: async ({ args }) => {
        for (const arg of args.slice(1)) {
          const [revisionSpec = '', target = ''] = arg.split(';');
          const id = Number(/^revid:(\d+)@/.exec(revisionSpec)?.[1]);
          await writeFile(target, meta(guidOf((id - 101) / 2)));
        }
        return '';
      },
    });
    const downloads = new RevisionDownloads({ cm: fake.cm, tempFolder: workspace, pid: 1, isRunning: () => false });
    const unityAssets = createUnityAssetsService({ trees: new RepositoryTrees({ cm: fake.cm, downloads }), downloads, windowDownloads: new WindowDownloads(downloads), watchers: { listen: () => () => undefined, coverageOf: () => 'full' } });
    const answer = await unityAssets.find(workspace, { modelPath: 'Game/Assets/Art/Tree/Tree.fbx', point: { kind: 'repository', at: 'cs:12' }, textures: [], guids: [guidOf(19)], paths: [], searchTexturesGlobally: false }, 'model');
    expect(paths(answer.guids)).toEqual(['Game/Assets/Art/Tree/Materials/M19.mat']);
    const cats = fake.commands.filter((command) => command.args[0] === 'cat');
    expect(cats.map((command) => command.args.length - 1)).toEqual([20]);
  });

  it("reads the side before of a diff: what the diff changed as it was, what it added gone, what it deleted there", async () => {
    const { find } = await setUp(PROJECT);
    const before: AssetsPoint = {
      kind: 'repository',
      at: 'cs:12',
      before: {
        kind: 'changes',
        changes: [
          { path: 'Game/Assets/Art/Textures/bark.png', revision: { revisionId: 50, repository: 'eco@local' } },
          { path: 'Game/Assets/Art/Textures/moss.png', revision: null },
          { path: 'Game/Assets/Art/Old/leaf.png', revision: { revisionId: 60, repository: 'eco@local' } },
        ],
      },
    };
    const answer = await find({ textures: [lookup('bark.png'), lookup('moss.png'), lookup('leaf.png', ['../Old/leaf.png'])] }, before);
    expect(answer.textures).toEqual([
      { path: 'Game/Assets/Art/Textures/bark.png', size: -1, stored: 'repository', revision: { revisionId: 50, repository: 'eco@local' }, hash: null },
      null,
      { path: 'Game/Assets/Art/Old/leaf.png', size: -1, stored: 'repository', revision: { revisionId: 60, repository: 'eco@local' }, hash: null },
    ]);
  });

  it('reads the tree before a changeset: what it made as its parent revision, what it added gone', async () => {
    const { find } = await setUp(PROJECT);
    const answer = await find({ textures: [lookup('bark.png'), lookup('moss.png')] }, { kind: 'repository', at: 'cs:12', before: { kind: 'changeset', changeset: 12, repository: 'eco@local' } });
    expect(answer.textures).toEqual([{ path: 'Game/Assets/Art/Textures/bark.png', size: -1, stored: 'repository', revision: { revisionId: 50, repository: 'eco@local' }, hash: null }, null]);
  });

  it("leaves a file under an xlink made in its own repository's changeset of the same number", async () => {
    const xlinked = PROJECT.map((item) => (item.path.endsWith('moss.png') ? { ...item, repository: 'art@local' } : item));
    const { find } = await setUp(xlinked);
    const answer = await find({ textures: [lookup('moss.png')] }, { kind: 'repository', at: 'cs:12', before: { kind: 'changeset', changeset: 12, repository: 'eco@local' } });
    expect(answer.textures[0]).toMatchObject({ revision: { revisionId: 7, repository: 'art@local' } });
  });

  it('compares names as the disk does: case aside on macOS and Windows, exactly on Linux', async () => {
    const request = { textures: [lookup('BARK.png')] };
    expect(paths((await (await setUp(PROJECT, { platform: 'darwin' })).find(request)).textures)).toEqual(['Game/Assets/Art/Textures/bark.png']);
    expect(paths((await (await setUp(PROJECT, { platform: 'linux' })).find(request)).textures)).toEqual([null]);
  });

  it("refuses a point whose tree can't be listed, or that a command can't carry", async () => {
    const { find } = await setUp(PROJECT);
    await expect(find({}, { kind: 'repository', at: 'sh:3' })).rejects.toThrow("can't be listed");
    await expect(find({}, { kind: 'repository', at: 'br:/main;rm' })).rejects.toThrow("can't be listed");
    await expect(find({}, { kind: 'repository', at: 'cs:1', before: { kind: 'changes', changes: [{ path: '../x', revision: null }] } })).rejects.toThrow('outside the workspace');
  });
});

describe('unityAssets.read', () => {
  it("reads a disk file from the disk, a repository's revision through the downloads, and refuses what isn't either", async () => {
    const { workspace, unityAssets, downloaded } = await setUp(PROJECT);
    const file = join(workspace, 'Art', 'bark.png');
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, 'png');
    expect(Buffer.from((await unityAssets.read(workspace, { path: 'Art/bark.png', size: 3, stored: 'disk', modified: 1 }, 'model'))!).toString()).toBe('png');
    expect(await unityAssets.read(workspace, { path: 'Art/gone.png', size: 3, stored: 'disk', modified: 1 }, 'model')).toBeNull();
    const revision = { revisionId: 12, repository: 'eco@local' };
    expect(Buffer.from((await unityAssets.read(workspace, { path: 'Art/Bark.mat.meta', size: -1, stored: 'repository', revision, hash: null }, 'model'))!).toString()).toBe(meta(MAT_GUID));
    expect(downloaded).toEqual([{ path: 'Art/Bark.mat.meta', revision, hash: null, size: -1 }]);
    await expect(unityAssets.read(workspace, { path: '../../etc/passwd', size: 1, stored: 'disk', modified: 1 }, 'model')).rejects.toThrow('outside the workspace');
    await expect(unityAssets.read(workspace, { path: 'a.png', size: 1, stored: 'repository', revision: { revisionId: 1, repository: 'eco@local;x' }, hash: null }, 'model')).rejects.toThrow('Not a revision');
  });
});

describe('unityAssets.download', () => {
  it("fetches the repository's revisions among the files, never a disk file, and leaves a failure for the read to tell", async () => {
    const { workspace, unityAssets, fetched } = await setUp(PROJECT);
    const revision = (revisionId: number) => ({ revisionId, repository: 'eco@local' });
    await unityAssets.download(workspace, [
      { path: 'Art/bark.png', size: 3, stored: 'disk', modified: 1 },
      { path: 'Art/leaves.png', size: 5, stored: 'repository', revision: revision(12), hash: 'aGFzaA==' },
      { path: 'Art/gone.png', size: 5, stored: 'repository', revision: revision(404), hash: null },
    ], 'model');
    expect(fetched).toEqual([
      { path: 'Art/leaves.png', revision: revision(12), hash: 'aGFzaA==', size: 5 },
      { path: 'Art/gone.png', revision: revision(404), hash: null, size: 5 },
    ]);
  });

  it("refuses a path out of the workspace, a revision cm can't name, and more files than a look reads", async () => {
    const { workspace, unityAssets, fetched } = await setUp(PROJECT);
    const file = (path: string, repository = 'eco@local') => ({ path, size: 1, stored: 'repository' as const, revision: { revisionId: 1, repository }, hash: null });
    await expect(unityAssets.download(workspace, [file('../../etc/passwd')], 'model')).rejects.toThrow('outside the workspace');
    await expect(unityAssets.download(workspace, [file('a.png', 'eco@local;x')], 'model')).rejects.toThrow('Not a revision');
    await expect(unityAssets.download(workspace, Array.from({ length: MAX_UNITY_ASSET_LOOKUPS + 1 }, (_, i) => file(`${i}.png`)), 'model')).rejects.toThrow('Too many files');
    const half = { ...file('a.png'), size: MAX_DOWNLOADED_AHEAD_BYTES / 2 + 1 };
    await expect(unityAssets.download(workspace, [half, { ...half, path: 'b.png' }], 'model')).rejects.toThrow('more than is downloaded ahead');
    // Of unknown size (a diff's side before), each counts as a big texture.
    const unknown = Array.from({ length: MAX_DOWNLOADED_AHEAD_BYTES / UNKNOWN_TEXTURE_BYTES + 1 }, (_, i) => file(`${i}.png`));
    await expect(unityAssets.download(workspace, unknown.map((one) => ({ ...one, size: -1 })), 'model')).rejects.toThrow('more than is downloaded ahead');
    expect(fetched).toEqual([]);
  });
});

describe("a model's downloads, kept while the page showing it is open", () => {
  async function setUpDownloads({ maxMetaDownloads, cat }: { maxMetaDownloads?: number; cat?: CmAnswer } = {}) {
    const workspace = await mkdtemp(join(tmpdir(), 'assets-at-point-'));
    await mkdir(join(workspace, 'Game', 'ProjectSettings'), { recursive: true });
    const sessions = await mkdtemp(join(tmpdir(), 'assets-session-'));
    const fake = fakeCmClient({ ls: listing(PROJECT), cat: cat ?? fakeCat((spec) => METAS[Number(/^revid:(\d+)@/.exec(spec)?.[1])] ?? 'png') });
    const downloads = new RevisionDownloads({ cm: fake.cm, tempFolder: sessions, pid: 1, isRunning: () => false });
    const windowDownloads = new WindowDownloads(downloads);
    const trees = new RepositoryTrees({ cm: fake.cm, downloads, maxMetaDownloads });
    const unityAssets = createUnityAssetsService({ trees, downloads, windowDownloads, watchers: { listen: () => () => undefined, coverageOf: () => 'full' } });
    /** The files in the session's downloads folder. */
    const files = async (): Promise<string[]> => {
      const [folder] = await readdir(sessions);
      return folder === undefined ? [] : readdir(join(sessions, folder));
    };
    const findMaterial = (scope: string) =>
      unityAssets.find(workspace, { modelPath: 'Game/Assets/Art/Tree/Tree.fbx', point: { kind: 'repository', at: 'cs:12' }, textures: [], guids: [MAT_GUID], paths: [], searchTexturesGlobally: false }, scope);
    return { workspace, fake, unityAssets, windowDownloads, files, findMaterial, trees };
  }
  const texture = (revisionId: number) => ({ path: `Game/Assets/Art/Textures/${revisionId}.png`, size: 3, stored: 'repository' as const, revision: { revisionId, repository: 'eco@local' }, hash: null });

  it("deletes the files of a model's materials as its page closes, keeping those a page still open holds", async () => {
    const { workspace, unityAssets, windowDownloads, files, findMaterial } = await setUpDownloads();
    // Both pages find the material through the `.meta` files and read one texture; the first fetched one more ahead.
    await findMaterial('changeset 12');
    await findMaterial('review 41');
    await unityAssets.download(workspace, [texture(5), texture(7)], 'changeset 12');
    await unityAssets.read(workspace, texture(5), 'review 41');
    const downloaded = (await files()).length;
    // The two `.meta` files the GUID search read, and the two textures.
    expect(downloaded).toBe(4);

    await windowDownloads.release('changeset 12');
    expect(await files()).toHaveLength(downloaded - 1);

    await windowDownloads.release('review 41');
    expect(await files()).toEqual([]);
  });

  it('keeps no texture a page asked for after it closed: a load queued before, landing after', async () => {
    const { workspace, unityAssets, windowDownloads, files } = await setUpDownloads();
    await windowDownloads.release('changeset 12');

    await unityAssets.download(workspace, [texture(5)], 'changeset 12');
    await unityAssets.read(workspace, texture(7), 'changeset 12');

    expect(await files()).toEqual([]);
  });

  it(".meta files a page downloads count against its own budget: a page opened after another closed finds its materials too", async () => {
    // The material's GUID is read through the project's two `.meta` files: a budget of two, each page's.
    const { windowDownloads, findMaterial } = await setUpDownloads({ maxMetaDownloads: 2 });
    expect(paths((await findMaterial('changeset 12')).guids)).toEqual(['Game/Assets/Art/Materials/Bark.mat']);
    await windowDownloads.release('changeset 12');

    expect(paths((await findMaterial('changeset 12 again')).guids)).toEqual(['Game/Assets/Art/Materials/Bark.mat']);
  });

  it("keeps none of the .meta files a page's lookup reads after the page closed", async () => {
    const held = { answer: (): void => undefined, asked: Promise.resolve() };
    let sent = (): void => undefined;
    held.asked = new Promise<void>((resolve) => (sent = resolve));
    const answered = new Promise<void>((resolve) => (held.answer = resolve));
    let calls = 0;
    const serve = fakeCat((spec) => METAS[Number(/^revid:(\d+)@/.exec(spec)?.[1])] ?? 'png');
    const { windowDownloads, files, findMaterial } = await setUpDownloads({
      cat: async (command) => {
        if (calls++ === 0) {
          sent();
          await answered;
        }
        return serve(command);
      },
    });
    const finding = findMaterial('changeset 12');
    await held.asked;

    await windowDownloads.release('changeset 12');
    held.answer();
    await finding;

    expect(await files()).toEqual([]);
  });

  it('keeps the indexes of the latest pages at a point, and a page whose index went still finds its materials', async () => {
    const { workspace, trees, findMaterial } = await setUpDownloads();
    const pages = Array.from({ length: 9 }, (_, i) => `page ${i}`);
    for (const page of pages) await findMaterial(page);

    expect(trees.at(workspacePlace(workspace), 'cs:12').indexes.size).toBeLessThanOrEqual(KEPT_INDEXES);
    expect(paths((await findMaterial(pages[0]!)).guids)).toEqual(['Game/Assets/Art/Materials/Bark.mat']);
  });

  it("downloads a model's files again once its page is opened again", async () => {
    const { workspace, fake, unityAssets, windowDownloads } = await setUpDownloads();
    await unityAssets.read(workspace, texture(5), 'changeset 12');

    await windowDownloads.release('changeset 12');
    await unityAssets.read(workspace, texture(5), 'changeset 12');

    expect(fake.commands.filter((command) => command.args[0] === 'cat')).toHaveLength(2);
  });
});
