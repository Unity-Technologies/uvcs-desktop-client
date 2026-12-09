import { describe, expect, it } from 'vitest';
import { automaticShelveComment, parseCreatedShelves } from './automaticShelve';

describe('automaticShelveComment', () => {
  it("uses the official client's comment, so it finds and offers these shelves too", () => {
    expect(automaticShelveComment('br:29')).toBe('Automatic shelve created during switch operation (from br:29)');
    expect(automaticShelveComment('cs:12')).toBe('Automatic shelve created during switch operation (from cs:12)');
  });
});

describe('parseCreatedShelves', () => {
  // Real output of `cm shelveset create --all` with changes inside a writable xlink: the sentence holds every shelve,
  // the xlink's first, each on its own line.
  it('reads every created shelve, one per repository with changes', () => {
    const output = [
      'Uploading file data',
      'Uploading file data',
      'Confirming checkin operation',
      'Confirming checkin operation',
      'Modified c:\\Temp\\xl\\README.md',
      'Modified c:\\Temp\\xl\\Packages\\Engine',
      "Created shelve sh:2@xl-lib@local (mount:'/Packages/Engine')",
      "sh:3@xl@local (mount:'/')",
      '',
    ].join('\r\n');
    expect(parseCreatedShelves(output)).toEqual([
      { id: 2, repository: 'xl-lib@local' },
      { id: 3, repository: 'xl@local' },
    ]);
  });

  // `cm` words the sentence in the language it is set to (CreatedShelveNumber).
  it('reads the shelves in any language', () => {
    expect(parseCreatedShelves("Modified /w/a.txt\nCreado shelve sh:2@swx@local (mount:'/')\n")).toEqual([{ id: 2, repository: 'swx@local' }]);
    expect(parseCreatedShelves("シェルブ sh:2@swx@local (mount:'/')\nsh:7@lib@acme@cloud (mount:'/lib') を作成しました\n")).toEqual([
      { id: 2, repository: 'swx@local' },
      { id: 7, repository: 'lib@acme@cloud' },
    ]);
  });

  // Real output of `cm partial shelveset create --applychanged --machinereadable` on Windows, a second shelve added.
  it('reads the shelves a partial workspace prints on one line', () => {
    const output = [
      'SHELVE_START',
      'CO c:\\Temp\\psp\\Code\\a.cs',
      'AD c:\\Temp\\psp\\Code\\sh:3.cs',
      "SHELVE sh:5@psp@local (mount:'/'),sh:8@lib@acme@cloud (mount:'/lib'),",
      '',
    ].join('\r\n');
    expect(parseCreatedShelves(output)).toEqual([
      { id: 5, repository: 'psp@local' },
      { id: 8, repository: 'lib@acme@cloud' },
    ]);
  });

  it('reads a repository whose name has spaces', () => {
    expect(parseCreatedShelves("Created shelve sh:2@my game@local (mount:'/')\n")).toEqual([{ id: 2, repository: 'my game@local' }]);
    expect(parseCreatedShelves("SHELVE sh:5@my game@local (mount:'/'),sh:8@my lib@local (mount:'/lib'),\n")).toEqual([
      { id: 5, repository: 'my game@local' },
      { id: 8, repository: 'my lib@local' },
    ]);
  });

  it('finds nothing in other output', () => {
    expect(parseCreatedShelves('Added /tmp/sh:3.txt\nAdded /tmp/sh:4@x\n')).toEqual([]);
  });
});
