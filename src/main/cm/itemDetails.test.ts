import { describe, expect, it } from 'vitest';
import { ITEM_DETAILS, itemDetailsArgs, theItemDetails, UNREADABLE_NAME_MESSAGE } from './itemDetails';
import { recordsIn, recordsOutput } from './testing/cmOutput';

const detailsOf = (output: string) => theItemDetails(recordsIn(output, ITEM_DETAILS));

describe('ITEM_DETAILS', () => {
  it('asks for the fields it reads, PascalCase as cm fileinfo names them, a link as itself', () => {
    expect(itemDetailsArgs('/work/a.cs')).toEqual(['fileinfo', '/work/a.cs', '--format={ServerPath}\u001f{Status}\u001f{RevisionChangeset}\u001f{Owner}\u001f{Hash}\u001f{RepSpec}\u001f{Changelist}\u001f{XlinkTarget}\u001f{UnderXlinkTarget}\u001e', '--symlink']);
  });

  it('reads a checked-in file', () => {
    const output = recordsOutput(ITEM_DETAILS, { ServerPath: '/README.md', Status: 'controlled', RevisionChangeset: 1, Owner: 'ana', Hash: 'vQ0gv0TdXbP1K++HX6oPxA==', RepSpec: 'game@local' });
    expect(detailsOf(output)).toEqual({
      serverPath: '/README.md',
      status: 'controlled',
      loadedChangeset: 1,
      owner: 'ana',
      hash: 'vQ0gv0TdXbP1K++HX6oPxA==',
      repository: 'game@local',
      changelist: '',
      xlinkTarget: '',
      underXlinkTarget: '',
    });
  });

  it('reads a checked-out file in a changelist', () => {
    const output = recordsOutput(ITEM_DETAILS, { ServerPath: '/src/a.cs', Status: 'checked-out', RevisionChangeset: 4, Owner: 'ana', Hash: 'abc=', RepSpec: 'game@local', Changelist: 'Shaders' });
    expect(detailsOf(output)).toMatchObject({ status: 'checked-out', loadedChangeset: 4, changelist: 'Shaders' });
  });

  it('reads a directory', () => {
    const output = recordsOutput(ITEM_DETAILS, { ServerPath: '/Packages', Status: 'controlled', RevisionChangeset: 2, Owner: 'ana', Hash: 'ka1xDuWk2ZG9rDuhiJ6QxA==', RepSpec: 'game@local' });
    expect(detailsOf(output)).toMatchObject({ serverPath: '/Packages', loadedChangeset: 2, xlinkTarget: '' });
  });

  it('reads an xlink: where it points, in the xlinked repository', () => {
    const output = recordsOutput(ITEM_DETAILS, { ServerPath: '/Packages/Engine', Status: 'controlled', RevisionChangeset: 1, Owner: 'ana', Hash: 'oRKR=', RepSpec: 'engine@local', XlinkTarget: '1@engine@local' });
    expect(detailsOf(output)).toMatchObject({ repository: 'engine@local', xlinkTarget: '1@engine@local', underXlinkTarget: '' });
  });

  it('reads an item under an xlink: its path in the xlinked repository, and the xlink it is under', () => {
    const output = recordsOutput(ITEM_DETAILS, { ServerPath: '/Runtime/Physics.cs', Status: 'controlled', RevisionChangeset: 1, Owner: 'ana', Hash: 'dc6q=', RepSpec: 'engine@local', UnderXlinkTarget: '1@engine@local' });
    expect(detailsOf(output)).toMatchObject({ serverPath: '/Runtime/Physics.cs', repository: 'engine@local', xlinkTarget: '', underXlinkTarget: '1@engine@local' });
  });

  it('reads a private item: no changeset, owner, hash or repository', () => {
    const output = recordsOutput(ITEM_DETAILS, { ServerPath: '/notes.txt', Status: 'private', RevisionChangeset: -1 });
    expect(detailsOf(output)).toMatchObject({ status: 'private', loadedChangeset: -1, owner: '', hash: '', repository: '' });
  });

  it('reads an added item, which has a repository but no changeset yet', () => {
    const output = recordsOutput(ITEM_DETAILS, { ServerPath: '/Ñandú añadido.txt', Status: 'added', RevisionChangeset: -1, Owner: 'ana', RepSpec: 'game@local' });
    expect(detailsOf(output)).toMatchObject({ serverPath: '/Ñandú añadido.txt', status: 'added', loadedChangeset: -1, hash: '', repository: 'game@local' });
  });

  it('keeps names as cm prints them: Unicode, spaces and control characters', () => {
    const output = recordsOutput(ITEM_DETAILS, { ServerPath: '/docs/ñandú 日本\u0010.md', Status: 'controlled', RevisionChangeset: 3, Owner: 'zoë\u0007', RepSpec: 'juego@local' });
    expect(detailsOf(output)).toMatchObject({ serverPath: '/docs/ñandú 日本\u0010.md', owner: 'zoë\u0007', repository: 'juego@local' });
  });

  it('reads the records Windows prints, its lines ended with CRLF', () => {
    const output = recordsOutput(ITEM_DETAILS, { ServerPath: '/src/a.cs', Status: 'controlled', RevisionChangeset: 5, RepSpec: 'game@local' }).replaceAll('\n', '\r\n');
    expect(detailsOf(output)).toMatchObject({ serverPath: '/src/a.cs', loadedChangeset: 5, underXlinkTarget: '' });
  });

  it('refuses a name holding the record separator, which splits its record, instead of showing half of it', () => {
    const output = recordsOutput(ITEM_DETAILS, { ServerPath: '/odd\u001ename.txt', Status: 'controlled', RevisionChangeset: 3, RepSpec: 'game@local' });
    expect(() => detailsOf(output)).toThrow(UNREADABLE_NAME_MESSAGE);
  });

  it('fails when cm told nothing of the item', () => {
    expect(() => detailsOf('')).toThrow('cm fileinfo returned no information for the item.');
  });
});
