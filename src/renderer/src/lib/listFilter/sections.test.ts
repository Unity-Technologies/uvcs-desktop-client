import { describe, expect, it } from 'vitest';
import { filteredNow } from '../../testing/filteredNow';
import { rowsOfSections, splitIntoSections, type SectionRow } from './sections';

const textsOf = ({ row }: SectionRow<string>) => [row];

describe('a list in sections', () => {
  it('is filtered in one pass and comes back in its sections, in order', () => {
    const sections = [['game', 'tools'], ['game', 'engine', 'docs']];
    const shown = filteredNow(rowsOfSections(sections), textsOf, { query: 'g' });
    expect(splitIntoSections(shown, sections.length)).toEqual([['game'], ['game', 'engine']]);
  });

  it('keeps a section that nothing matches, empty', () => {
    const sections = [['game'], ['docs']];
    const shown = filteredNow(rowsOfSections(sections), textsOf, { query: 'docs' });
    expect(splitIntoSections(shown, sections.length)).toEqual([[], ['docs']]);
  });
});
