import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filesUnder, isAppSource } from '@shared/testing/filesUnder';

/** What tells whether a row holds a filter's words: a list that calls these filters every row on every keystroke. */
const WORD_MATCHERS = new Set(['matchesWordFilter', 'matchesAllWords', 'holdsEveryWord', 'filterHaystack']);

/**
 * Where matching the words directly is right, and why. Every list filters through `useListFilter` instead
 * (docs/architecture/lists.md "Every list filters through one engine"), so typing never waits for it.
 */
const MATCHING_ALLOWED: Record<string, string> = {
  'lib/listFilter/': 'the engine itself',
  'lib/wordFilterIndex.ts': "the palette's index of branches and labels: it ranks and caps what it finds",
  'lib/candidateRanking.ts': "the comment editor's suggestions: an index that ranks and caps what it finds",
  'app/commands/': 'the palette: a search that ranks and caps its results, never a list shown whole',
};

/** The names a source imports from `lib/matchesAllWords`. */
function wordMatchersImported(source: string): string[] {
  return [...source.matchAll(/import\s*\{([^}]*)\}\s*from\s*'[./]*(?:lib\/)?matchesAllWords'/g)].flatMap(([, names]) =>
    names!
      .split(',')
      .map((name) => name.trim().replace(/^type\s+/, ''))
      .filter((name) => WORD_MATCHERS.has(name)),
  );
}

function isAllowed(file: string): boolean {
  return Object.keys(MATCHING_ALLOWED).some((allowed) => file === allowed || (allowed.endsWith('/') && file.startsWith(allowed)));
}

describe('list filters', () => {
  it('go through the one list filter engine, never matching the words row by row themselves', () => {
    const offenders = filesUnder(__dirname, isAppSource)
      .filter((file) => wordMatchersImported(readFileSync(file, 'utf8')).length > 0)
      .map((file) => relative(__dirname, file).split(sep).join('/'))
      .filter((file) => file !== 'lib/matchesAllWords.ts' && !isAllowed(file));
    expect(offenders).toEqual([]);
  });

  it('read the imports they check', () => {
    expect(wordMatchersImported("import { matchesWordFilter, queryWords } from '../../lib/matchesAllWords';")).toEqual(['matchesWordFilter']);
    expect(wordMatchersImported("import {\n  holdsEveryWord,\n} from './matchesAllWords';")).toEqual(['holdsEveryWord']);
    expect(wordMatchersImported("import { queryWords } from '../matchesAllWords';")).toEqual([]);
  });
});
