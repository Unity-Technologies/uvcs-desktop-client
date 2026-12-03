import { useMemo } from 'react';
import type { TextsOf } from './filterTexts';
import { rowsOfSections, splitIntoSections, type SectionRow } from './sections';
import { useListFilter } from './useListFilter';

/**
 * `useListFilter` for a list shown in sections that one field filters (the home screen's recent workspaces and every
 * other one): one pass over every section, so all of them show the rows of the same query, the one `shownQuery` marks.
 * `sections` and `textsOf` stay the same between renders, as `useListFilter`'s rows and `textsOf` do.
 */
export function useSectionedListFilter<T>(sections: readonly (readonly T[])[], textsOf: TextsOf<T>, query: string): { shown: T[][]; shownQuery: string } {
  const rows = useMemo(() => rowsOfSections(sections), [sections]);
  const sectionTextsOf = useMemo(() => (sectionRow: SectionRow<T>) => textsOf(sectionRow.row), [textsOf]);
  const { shown, shownQuery } = useListFilter(rows, sectionTextsOf, query);
  const shownSections = useMemo(() => splitIntoSections(shown, sections.length), [shown, sections.length]);
  return { shown: shownSections, shownQuery };
}
