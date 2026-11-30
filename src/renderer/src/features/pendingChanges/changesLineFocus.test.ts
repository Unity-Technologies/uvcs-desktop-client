import { describe, expect, it } from 'vitest';
import { changeLineLinks, lineFocusRequestFor, linesTakenFor } from './changesLineFocus';

const LINES = { side: 'new', first: 42, last: 42 } as const;
const request = { workspacePath: '/wk/game', path: 'Assets/Player.cs', lines: LINES };

describe('lineFocusRequestFor', () => {
  it("is the request's lines for its change of its workspace", () => {
    expect(lineFocusRequestFor(request, '/wk/game', 'Assets/Player.cs')).toEqual(LINES);
  });

  it("is nothing for another change, another workspace's same path, or no request", () => {
    expect(lineFocusRequestFor(request, '/wk/game', 'Assets/Enemy.cs')).toBeUndefined();
    expect(lineFocusRequestFor(request, '/wk/tools', 'Assets/Player.cs')).toBeUndefined();
    expect(lineFocusRequestFor(null, '/wk/game', 'Assets/Player.cs')).toBeUndefined();
  });
});

describe('linesTakenFor', () => {
  it('keeps the lines taken while the diff shows their change, and none for another', () => {
    const taken = { path: 'Assets/Player.cs', lines: LINES };
    expect(linesTakenFor(taken, 'Assets/Player.cs')).toEqual(LINES);
    expect(linesTakenFor(taken, 'Assets/Enemy.cs')).toBeUndefined();
    expect(linesTakenFor(null, 'Assets/Player.cs')).toBeUndefined();
  });
});

describe('changeLineLinks', () => {
  const found = { lines: { path: 'Assets/Player.cs', lines: { side: 'old', first: 7, last: 7 } as const }, text: { query: 'speed', options: { matchCase: false, wholeWord: false, regex: false }, beforeLine: undefined } };

  it('opens the change on the line Find in files found, its matches marked, ahead of a link\'s lines', () => {
    expect(changeLineLinks('Assets/Player.cs', LINES, found)).toEqual({ focus: found.lines, focusFind: found.text, publishes: false });
  });

  it("opens another change on a link's lines, or none: what was found is another file's", () => {
    expect(changeLineLinks('Assets/Enemy.cs', LINES, found)).toEqual({ focus: { path: 'Assets/Enemy.cs', lines: LINES }, publishes: false });
    expect(changeLineLinks('Assets/Enemy.cs', undefined, found)).toEqual({ focus: null, publishes: false });
  });
});
