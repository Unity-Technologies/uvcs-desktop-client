import type { CommandLogEntry } from '@shared/events';
import { withControlPictures } from '../../lib/controlPictures';
import type { NumberedLog } from './commandLogNumbering';
import { entryEnding } from '@shared/commandEnding';
import type { Place } from '@shared/domain/place';
import { ranInPlace, type CommandLogScope } from './commandLogScope';

export interface CommandLogFilter {
  query: string;
  failedOnly: boolean;
}

export const NO_FILTER: CommandLogFilter = { query: '', failedOnly: false };

export interface CommandLogRow {
  entry: CommandLogEntry;
  number: number;
  /** Where it ran, shown for commands of other workspaces or none. */
  cwd?: string;
}

export function isFiltering(filter: CommandLogFilter): boolean {
  return filter.failedOnly || filter.query.trim() !== '';
}

/**
 * The texts a row shows, as it shows them: the command line, where it ran when shown, and a failure's ending
 * (`entryEnding`) and output.
 */
export function commandLogFilterTexts(entry: CommandLogEntry, cwd?: string): string[] {
  const ending = entry.exitCode === 0 ? [] : [entryEnding(entry)];
  return [withControlPictures(entry.commandLine), ...(cwd ? [cwd] : []), ...ending, withControlPictures(entry.output)];
}

/** What the log's filter looks through in a row: what it shows (`commandLogFilterTexts`). */
export function commandLogRowTexts(row: CommandLogRow): string[] {
  return commandLogFilterTexts(row.entry, row.cwd);
}

/** The rows the log lists for the scope, each with its number in the whole log: what its filter looks through. */
export function commandLogRows(log: NumberedLog, scope: CommandLogScope, place: Place): CommandLogRow[] {
  return log.entries.flatMap((entry, index) => {
    const inPlace = ranInPlace(entry, place);
    if (scope === 'place' && !inPlace) return [];
    return [{ entry, number: log.firstNumber + index, cwd: inPlace ? undefined : entry.cwd }];
  });
}

/** The Failed chip, for `useListFilter`: only the commands that failed while it's on; none while off. */
export function failedCommandsFilter(failedOnly: boolean): ((row: CommandLogRow) => boolean) | undefined {
  return failedOnly ? failed : undefined;
}

const failed = (row: CommandLogRow): boolean => row.entry.exitCode !== 0;
