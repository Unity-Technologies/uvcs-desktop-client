// `cm history <file> --moveddeleted --format=…` and the `cm find revision` that completes it: a workspace file's one
// revision, the one it loaded (revision 201 of item 301 at the loaded changeset, as `tree.cjs` lists every file).
const { formatRecords, optionValue } = require('./format.cjs');
const { FILES, OWNER, REPOSITORY, SERVER, WORKSPACE, workspacePathOf } = require('./repository.cjs');

const LOADED = { itemid: 301, id: 201, parent: -1, changeset: WORKSPACE.changeset, type: 'txt' };

/** The revisions `cm find revision` finds, their fields named as `--format` names them. */
const REVISIONS_FOUND = [LOADED];

/** `cm history <absolute path> --moveddeleted --format=…`: its revisions, each a record. */
function historyOutput([path, ...options]) {
  const format = optionValue(options, 'format');
  if (format === undefined) throw new Error('The fake cm prints a history only with --format');
  const relative = workspacePathOf(path);
  if (relative === undefined || FILES[relative]?.loaded === undefined) throw new Error(`The item ${path} has no history`);
  const revision = {
    changesetid: LOADED.changeset,
    date: '2026-09-20T12:00:00.0000000+02:00',
    branch: WORKSPACE.branch,
    owner: OWNER,
    comment: 'Player jumps',
    repository: REPOSITORY,
    server: SERVER,
    path,
    itemid: LOADED.itemid,
    size: Buffer.byteLength(FILES[relative].loaded),
    datastatus: 'Available',
  };
  return formatRecords(format, [revision]);
}

module.exports = { REVISIONS_FOUND, historyOutput };
