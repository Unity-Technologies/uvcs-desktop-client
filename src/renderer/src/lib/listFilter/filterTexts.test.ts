import { describe, expect, it } from 'vitest';
import { FilterTexts } from './filterTexts';

describe('FilterTexts', () => {
  it("lower-cases a row's texts, joined, once", () => {
    let made = 0;
    const texts = new FilterTexts([['Fix', 'Crash'], ['Other']], (row: string[]) => (made++, row));
    expect(texts.textAt(0)).toBe('fix\ncrash');
    expect(texts.textAt(0)).toBe('fix\ncrash');
    expect(made).toBe(1);
  });

  it('builds ahead a slice at a time, never a row twice, until every row is built', () => {
    let made = 0;
    const rows = Array.from({ length: 10 }, (_, i) => [`Row ${i}`]);
    const texts = new FilterTexts(rows, (row: string[]) => (made++, row));
    texts.textAt(3);
    let asked = 0;
    expect(texts.buildSome(() => ++asked > 5)).toBe(false);
    expect(texts.buildSome(() => false)).toBe(true);
    expect(made).toBe(10);
  });
});
