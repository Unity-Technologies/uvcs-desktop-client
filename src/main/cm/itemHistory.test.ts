import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HISTORY_RECORDS, itemHistoryOf, itemHistoryTarget, itemRevisionsArgs, loadedRevisionOf, readFoundRevision, readWorkspaceItem, withServerOf, type HistoryRecord } from './itemHistory';
import { formatOutput, recordsIn, recordsOutput, UNITY_ORGANIZATION } from './testing/cmOutput';

const parseHistoryRecords = (output: string): HistoryRecord[] => recordsIn(output, HISTORY_RECORDS);

const parseWorkspaceItem = (output: string) => recordsIn(output, readWorkspaceItem)[0];

type HistoryFields = Partial<Record<(typeof HISTORY_RECORDS.fields)[number], string | number>>;

/** A revision as `cm history --format` prints it: its data status (`Available`) and item id say it's one. */
const revision = (changeset: number, comment: string, fields: HistoryFields = {}): HistoryFields => ({
  changesetid: changeset,
  'date:o': '2026-09-25T09:40:43.0000000+02:00',
  branch: '/main',
  owner: 'jane@example.com',
  comment,
  repository: 'game',
  server: 'local',
  path: 'README.md',
  itemid: 7,
  size: 42,
  datastatus: 'Available',
  ...fields,
});

/** How `--moveddeleted` prints a move or removal: no data status, path or item id, and what happened in the branch field. */
const move = (changeset: number, description: string): HistoryFields => ({
  changesetid: changeset,
  'date:o': '2026-09-25T09:41:00.0000000+02:00',
  branch: description,
  owner: 'bob@example.com',
  repository: 'game',
  server: 'local',
  size: 0,
});

const output = (...records: HistoryFields[]): string => recordsOutput(HISTORY_RECORDS, ...records);

/** `cm find revision --format={changeset}{id}{parent}{type}` output. */
const parse = (records: HistoryFields[], revisions: string) => itemHistoryOf(parseHistoryRecords(output(...records)), recordsIn(revisions, readFoundRevision));

describe('itemHistoryOf', () => {
  it('lists revisions newest first with their revision ids, parents and types', () => {
    const { revisions } = parse([revision(1, 'Initial import'), revision(4, 'Mention UI')], formatOutput([1, 15, -1, 'txt'], [4, 45, 15, 'txt']));

    expect(revisions.map((item) => [item.changesetId, item.revisionId, item.parentRevisionId, item.comment])).toEqual([
      [4, 45, 15, 'Mention UI'],
      [1, 15, -1, 'Initial import'],
    ]);
    expect(revisions[0]).toMatchObject({ branch: '/main', owner: 'jane@example.com', date: '2026-09-25T09:40:43.0000000+02:00', itemType: 'file', size: 42, repository: 'game@local' });
  });

  it('names each revision by its id too, which finds it before the file moved', () => {
    const [only] = parse([revision(4, 'Mention UI')], formatOutput([4, 45, 15, 'txt'])).revisions;
    expect(only).toMatchObject({ idSpec: 'revid:45@game@local' });
  });

  it("names a file's revisions under an xlink in the xlinked repository, whose changesets they are", () => {
    // `cm history` of DiffWindowMockExtensions.cs in acme@acme@cloud, under the editor-plugin xlink to editorGUI.
    const xlinked = revision(16828, 'Review 425296 comment d245ed6d', { branch: '/main/task1008582', repository: 'editorGUI', server: 'acme@cloud', path: '/work/editor-plugin/DiffWindowMockExtensions.cs', itemid: 425954, size: 627 });
    const [only] = parse([xlinked], formatOutput([16828, 425946, -1, 'txt'])).revisions;
    expect(only).toMatchObject({ changesetId: 16828, revisionId: 425946, repository: 'editorGUI@acme@cloud', idSpec: 'revid:425946@editorGUI@acme@cloud' });
  });

  it('falls back to the path spec for a revision without an id', () => {
    const [only] = parse([revision(4, 'Mention UI')], '').revisions;
    expect(only).toMatchObject({ revisionId: -1, parentRevisionId: -1, idSpec: 'README.md#cs:4' });
  });

  it('tells binary files and directories by the type cm find revision prints', () => {
    const { revisions } = parse([revision(3, '123'), revision(5, 'Add folder')], formatOutput([3, 37, -1, 'bin'], [5, 50, 37, 'dir']));
    expect(revisions.map((item) => [item.changesetId, item.itemType])).toEqual([
      [5, 'directory'],
      [3, 'binaryFile'],
    ]);
  });

  it("keeps a comment's control characters, multiple lines and Unicode as cm prints them", () => {
    const comment = 'Fix the build\u0010: retry\nSegunda línea, 日本語';
    const [only] = parse([revision(12, comment)], formatOutput([12, 15, -1, 'dir'])).revisions;
    expect(only?.comment).toBe(comment);
  });

  it('lists moves and removals apart, with what cm says they did', () => {
    const history = parse(
      [
        revision(1, 'Initial import', { datastatus: 'Purged' }),
        move(2, 'Moved from /README.txt to /README.md'),
        revision(3, 'Edit', { datastatus: 'Archivado' }),
        revision(5, 'Rename and edit'),
        move(5, 'Moved from /README.md to /docs/README.md'),
        move(6, 'Removed /docs/README.md'),
      ],
      formatOutput([1, 15, -1, 'txt'], [3, 30, 15, 'txt'], [5, 50, 30, 'txt']),
    );

    // Any data status, purged, archived or in the client's language, is a revision's; a move or removal has none.
    expect(history.revisions.map((item) => [item.changesetId, item.revisionId])).toEqual([
      [5, 50],
      [3, 30],
      [1, 15],
    ]);
    expect(history.pathChanges).toEqual([
      { changesetId: 6, owner: 'bob@example.com', date: '2026-09-25T09:41:00.0000000+02:00', description: 'Removed /docs/README.md' },
      { changesetId: 5, owner: 'bob@example.com', date: '2026-09-25T09:41:00.0000000+02:00', description: 'Moved from /README.md to /docs/README.md' },
      { changesetId: 2, owner: 'bob@example.com', date: '2026-09-25T09:41:00.0000000+02:00', description: 'Moved from /README.txt to /README.md' },
    ]);
  });
});

describe('itemRevisionsArgs', () => {
  it('finds the revisions of the item the history names, in its repository, with their types', () => {
    const args = itemRevisionsArgs(parseHistoryRecords(output(move(2, 'Moved from /a to /b'), revision(1, 'Initial import'))));
    expect(args?.slice(0, 3)).toEqual(['find', 'revision', "where itemid = 7 on repository 'game@local'"]);
    expect(args?.[3]).toBe('--format={changeset}\u001f{id}\u001f{parent}\u001f{type}\u001e');
  });

  it('asks nothing for a history without revisions', () => {
    expect(itemRevisionsArgs(parseHistoryRecords(output(move(2, 'Removed /a'))))).toBeNull();
  });
});

describe('itemHistoryTarget', () => {
  it("reads the workspace's file, or the item of a revision in its repository", () => {
    expect(itemHistoryTarget({ workspacePath: '/work', path: 'src/a.cs' })).toBe(join('/work', 'src', 'a.cs'));
    expect(itemHistoryTarget({ revision: { revisionId: 432251, repository: 'editorGUI@acme@cloud' } })).toBe('rev:revid:432251@editorGUI@acme@cloud');
  });
});

describe('readWorkspaceItem', () => {
  it("reads the item's own revision and repository, listed before a directory's children", () => {
    expect(parseWorkspaceItem(formatOutput([100, 'rep:game@local']))).toEqual({ revisionId: 100, repository: 'game@local' });
    expect(parseWorkspaceItem(formatOutput([102, 'rep:lib@AcmeStudio@unity'], [100, 'rep:lib@AcmeStudio@unity']))).toEqual({
      revisionId: 102,
      repository: 'lib@AcmeStudio@unity',
    });
  });

  it('reads the size and hash the item was loaded with, which tell its copy on disk', () => {
    const pumpkin = parseWorkspaceItem(formatOutput([126, 'rep:models@local', 'Q9oQU4Ghx0O0blJW3KZXFQ==', 1824576]));
    expect(pumpkin).toEqual({ revisionId: 126, repository: 'models@local', hash: 'Q9oQU4Ghx0O0blJW3KZXFQ==', size: 1824576 });
    expect(loadedRevisionOf(pumpkin, 'Prop/Pumpkin.obj')).toEqual({ path: 'Prop/Pumpkin.obj', revision: { revisionId: 126, repository: 'models@local' }, hash: 'Q9oQU4Ghx0O0blJW3KZXFQ==', size: 1824576 });
    expect(loadedRevisionOf(parseWorkspaceItem(formatOutput([7, 'rep:models@local', 'aGFzaA==', ''])), 'a.txt')?.size).toBe(-1);
  });

  it("remembers no loaded revision for a checkout (-1, the disk's hash) or an item listed without a hash", () => {
    expect(loadedRevisionOf(parseWorkspaceItem(formatOutput([-1, 'rep:models@local', 'wZNJehoGssciMOYUb/RwgA==', 4])), 'a.txt')).toBeUndefined();
    expect(loadedRevisionOf(parseWorkspaceItem(formatOutput([100, 'rep:game@local'])), 'a.txt')).toBeUndefined();
  });

  it('finds no revision for an item the workspace has none of, and nothing in no output', () => {
    expect(parseWorkspaceItem(formatOutput([-1, 'rep:game@local']))).toEqual({ repository: 'game@local' });
    expect(parseWorkspaceItem('')).toBeUndefined();
  });
});

describe('withServerOf', () => {
  const record = (server: string) => parseHistoryRecords(output(revision(4, 'Fix', { server })));

  it("names a Unity organization's server, which cm history prints by its id, after the item's repository", () => {
    const named = withServerOf(record(UNITY_ORGANIZATION.byId), 'game@AcmeStudio@unity');

    expect(itemHistoryOf(named, recordsIn(formatOutput([4, 45, 15, 'txt']), readFoundRevision)).revisions[0]).toMatchObject({ repository: 'game@AcmeStudio@unity', idSpec: 'revid:45@game@AcmeStudio@unity' });
  });

  it('leaves servers by name, and the id when no repository names it', () => {
    expect(withServerOf(record('acme@cloud'), 'game@AcmeStudio@unity')[0]?.server).toBe('acme@cloud');
    expect(withServerOf(record(UNITY_ORGANIZATION.byId), undefined)[0]?.server).toBe(UNITY_ORGANIZATION.byId);
  });
});
