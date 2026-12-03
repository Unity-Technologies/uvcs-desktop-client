import { describe, expect, it } from 'vitest';
import { pathMatchesWords, pathQueryWords } from './pathWords';

const matches = (path: string, query: string) => pathMatchesWords(path, pathQueryWords(query));

describe('pathMatchesWords', () => {
  it('never matches letters scattered along the path', () => {
    expect(matches('UNIX.Network.Programming.Nov.pdf', 'nuths')).toBe(false);
    expect(matches('books/UNIX.Network.Programming.Nov.pdf', 'unx')).toBe(false);
  });

  it('keeps only the names that hold "Nutsh", never names with its letters scattered', () => {
    const books = [
      'algorithms/Algorithms in a Nutshell.pdf',
      'cloud/DevelopingCloudApplicationswithWindowsAzureStorage.pdf',
      'dotnet/c#_in_depth_fourth_edition_MEAP/CSharp_in_Depth_Fourth_Edition.epub',
      'dotnet/functional_programming_in_c#',
    ];
    expect(books.filter((path) => matches(path, 'Nutsh'))).toEqual(['algorithms/Algorithms in a Nutshell.pdf']);
  });

  it('matches each word as a substring, in any order and case', () => {
    expect(matches('books/UNIX.Network.Programming.pdf', 'network unix')).toBe(true);
    expect(matches('books/UNIX.Network.Programming.pdf', 'PROGRAM')).toBe(true);
    expect(matches('books/UNIX.Network.Programming.pdf', 'unix windows')).toBe(false);
  });

  it('takes a word from the folders above when another is in the name', () => {
    expect(matches('network/UNIX tools.pdf', 'network unix')).toBe(true);
  });

  it('matches only items with a word in their own name: a folder, not all it holds', () => {
    expect(matches('network', 'network')).toBe(true);
    expect(matches('network/UNIX tools.pdf', 'network')).toBe(false);
  });

  it('matches a word that holds a slash when it ends in the name', () => {
    expect(matches('Assets/Scripts/Player.cs', 'scripts/player')).toBe(true);
    expect(matches('Assets/Scripts/Player.cs', 'assets/scripts')).toBe(false);
    expect(matches('Assets/Scripts', 'assets/scripts')).toBe(true);
  });

  it('reads a backslash typed as a slash, as Windows writes paths', () => {
    expect(matches('Assets/Scripts/Player.cs', 'scripts\\player')).toBe(true);
    expect(pathQueryWords('Assets\\Scripts')).toEqual(['assets/scripts']);
  });

  it('matches names with accents and other scripts as typed', () => {
    expect(matches('Docs/Résumé.txt', 'résumé')).toBe(true);
    expect(matches('Docs/Résumé.txt', 'RÉSUMÉ')).toBe(true);
    expect(matches('Ñandú/Μουσική.wav', 'ñandú μουσ')).toBe(true);
  });

  it('matches nothing for a blank query', () => {
    expect(matches('README.md', '   ')).toBe(false);
  });
});

describe('pathQueryWords', () => {
  it('splits on any spaces, lower case', () => {
    expect(pathQueryWords('  Continuous   DELIVERY ')).toEqual(['continuous', 'delivery']);
  });
});
