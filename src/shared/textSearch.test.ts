import { describe, expect, it } from 'vitest';
import { findInText, type FindOptions } from './textSearch';

const ANY_CASE: FindOptions = { matchCase: false, wholeWord: false, regex: false };

describe('findInText', () => {
  it('finds nothing before a query', () => {
    expect(findInText('player', '', ANY_CASE)).toEqual({ matches: [], capped: false });
  });

  it('finds every match in the order of the text, by line and characters', () => {
    expect(findInText('let speed = 1;\nspeed += speed;', 'speed', ANY_CASE).matches).toEqual([
      { line: 1, start: 4, end: 9 },
      { line: 2, start: 0, end: 5 },
      { line: 2, start: 9, end: 14 },
    ]);
  });

  it('breaks lines on LF, CRLF and lone CRs, as Pierre shows them', () => {
    expect(findInText('a\r\nb a\ra', 'a', ANY_CASE).matches.map((match) => match.line)).toEqual([1, 2, 3]);
  });

  it('ignores case unless asked to match it', () => {
    const text = 'Player player PLAYER';
    expect(findInText(text, 'player', ANY_CASE).matches).toHaveLength(3);
    expect(findInText(text, 'player', { matchCase: true, wholeWord: false, regex: false }).matches).toEqual([{ line: 1, start: 7, end: 13 }]);
  });

  it('folds letters beyond ASCII one for one, keeping each match its length', () => {
    expect(findInText('ΣΟΦΙΑ σοφια', 'σοφια', ANY_CASE).matches).toEqual([
      { line: 1, start: 0, end: 5 },
      { line: 1, start: 6, end: 11 },
    ]);
  });

  it('takes the query as text, never a pattern', () => {
    expect(findInText('a.b axb (x)', 'a.b', ANY_CASE).matches).toEqual([{ line: 1, start: 0, end: 3 }]);
    expect(findInText('a.b axb (x)', '(x)', ANY_CASE).matches).toEqual([{ line: 1, start: 8, end: 11 }]);
  });

  it('finds whole words only when asked, letters, digits and underscores making a word', () => {
    const wholeWord = { matchCase: false, wholeWord: true, regex: false };
    expect(findInText('id ids _id id2 (id) día', 'id', wholeWord).matches).toEqual([
      { line: 1, start: 0, end: 2 },
      { line: 1, start: 16, end: 18 },
    ]);
    expect(findInText('ñame', 'ame', wholeWord).matches).toEqual([]);
  });

  it('takes the query as a regular expression when asked, whole words and case as for text', () => {
    const regex = { matchCase: false, wholeWord: false, regex: true };
    expect(findInText('speed = 12f; turn = 200f;', '\\d+f', regex).matches).toEqual([
      { line: 1, start: 8, end: 11 },
      { line: 1, start: 20, end: 24 },
    ]);
    expect(findInText('a|b ab', 'a|b', { ...regex, wholeWord: true }).matches).toEqual([
      { line: 1, start: 0, end: 1 },
      { line: 1, start: 2, end: 3 },
    ]);
  });

  it('finds nothing for a regular expression that does not compile yet, and skips empty matches', () => {
    const regex = { matchCase: false, wholeWord: false, regex: true };
    expect(findInText('(a|b)', '(a|', regex)).toEqual({ matches: [], capped: false });
    expect(findInText('baab', 'a*', regex).matches).toEqual([{ line: 1, start: 1, end: 3 }]);
    expect(findInText('one\ntwo', '^', regex).matches).toEqual([]);
  });

  it('counts characters as the page does: an emoji is two', () => {
    expect(findInText('😀 hit', 'hit', ANY_CASE).matches).toEqual([{ line: 1, start: 3, end: 6 }]);
  });

  it('keeps no more matches than its limit, and says there were more', () => {
    expect(findInText('aaaa', 'a', ANY_CASE, 3)).toEqual({ matches: [{ line: 1, start: 0, end: 1 }, { line: 1, start: 1, end: 2 }, { line: 1, start: 2, end: 3 }], capped: true });
    expect(findInText('aaa', 'a', ANY_CASE, 3).capped).toBe(false);
  });

  it('keeps, past its limit, the matches from the line searched from, going round from the top', () => {
    const text = ['hit', 'hit', 'hit', 'hit', 'hit'].join('\n');
    expect(findInText(text, 'hit', ANY_CASE, 3, 4).matches.map((match) => match.line)).toEqual([1, 4, 5]);
    expect(findInText(text, 'hit', ANY_CASE, 10, 4).matches.map((match) => match.line)).toEqual([1, 2, 3, 4, 5]);
  });
});
