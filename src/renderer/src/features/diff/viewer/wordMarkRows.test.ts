import { describe, expect, it } from 'vitest';
import { lineWordMarks } from './wordMarkRows';

describe('lineWordMarks', () => {
  it('marks the words each side changes, as Pierre does', () => {
    expect(lineWordMarks('using Codice.CM.Common;\n', 'Codice.CM.Commons;\n', 'word', 1_000)).toEqual({
      deletion: [
        { start: 0, end: 6 },
        { start: 16, end: 22 },
      ],
      addition: [{ start: 10, end: 17 }],
    });
  });

  it('marks nothing on lines longer than Pierre diffs', () => {
    expect(lineWordMarks('a b', 'a c', 'word', 2)).toEqual({ deletion: [], addition: [] });
  });
});
