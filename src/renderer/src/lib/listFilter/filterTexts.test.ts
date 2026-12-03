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

});
