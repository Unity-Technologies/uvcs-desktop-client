/** A row of a list shown in sections (recent workspaces, then every other one), with the section it's in. */
export interface SectionRow<T> {
  section: number;
  row: T;
}

/** Every section's rows as one list, in order, each with its section: what one filter pass filters. */
export function rowsOfSections<T>(sections: readonly (readonly T[])[]): SectionRow<T>[] {
  return sections.flatMap((rows, section) => rows.map((row) => ({ section, row })));
}

/** The rows a filter pass kept, back in their sections, in order. */
export function splitIntoSections<T>(shown: readonly SectionRow<T>[], sectionCount: number): T[][] {
  const sections = Array.from({ length: sectionCount }, (): T[] => []);
  for (const { section, row } of shown) sections[section]!.push(row);
  return sections;
}
