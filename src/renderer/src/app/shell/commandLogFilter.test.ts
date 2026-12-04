import { describe, expect, it } from 'vitest';
import { workspacePlace } from '@shared/domain/place';
import type { CommandLogEntry } from '@shared/events';
import { filteredNow } from '../../testing/filteredNow';
import { commandLogFilterTexts, commandLogRows, commandLogRowTexts, failedCommandsFilter, isFiltering, NO_FILTER, type CommandLogFilter } from './commandLogFilter';
import type { CommandLogScope } from './commandLogScope';

const entry = (id: number, commandLine: string, fields: Partial<CommandLogEntry> = {}): CommandLogEntry => ({
  id,
  commandLine,
  cwd: '/work/game',
  startedAt: 0,
  durationMs: 1,
  exitCode: 0,
  viaShell: true,
  output: '',
  ...fields,
});

const log = {
  entries: [
    entry(11, 'cm status --xml'),
    entry(12, 'cm workspace list', { cwd: '/Users/me' }),
    entry(15, 'cm checkin -c=fix', { exitCode: 1, output: 'Error: the item is locked by ana' }),
    entry(16, 'cm find branch --format={name}'),
  ],
  firstNumber: 40,
};

const ids = (rows: readonly { entry: CommandLogEntry }[]) => rows.map((row) => row.entry.id);

/** The rows the log shows: those of the scope, filtered as the panel's `useListFilter` filters them. */
function shownRows(scope: CommandLogScope, { query, failedOnly }: CommandLogFilter) {
  return filteredNow(commandLogRows(log, scope, workspacePlace('/work/game')), commandLogRowTexts, { query, alsoMatches: failedCommandsFilter(failedOnly) });
}

describe('commandLogFilterTexts', () => {
  it('takes the command line and output as shown, their control characters as pictures, and where it ran when shown', () => {
    const logged = entry(1, 'cm find --format={a}\u001f{b}', { output: 'bad\u001e' });
    expect(commandLogFilterTexts(logged)).toEqual(['cm find --format={a}␟{b}', 'bad␞']);
    expect(commandLogFilterTexts(logged, '/Users/me')).toEqual(['cm find --format={a}␟{b}', '/Users/me', 'bad␞']);
  });

  it("takes how a failed command ended, as its row says it: a command with no exit code of its own as stopped", () => {
    expect(commandLogFilterTexts(entry(1, 'cm checkin', { exitCode: 1, output: 'locked' }))).toEqual(['cm checkin', 'Exit code 1', 'locked']);
    expect(commandLogFilterTexts(entry(2, 'cm version', { exitCode: -1, output: 'spawn cm ENOENT' }))).toEqual(['cm version', 'Stopped', 'spawn cm ENOENT']);
  });
});

describe('the rows the log shows', () => {
  it('numbers each row by its place in the whole log, whatever the scope and filter hide', () => {
    const rows = shownRows('place', { query: 'find', failedOnly: false });
    expect(rows).toEqual([{ entry: log.entries[3], number: 43, cwd: undefined }]);
  });

  it('shows the commands of the workspace, or all of them with where the others ran', () => {
    expect(ids(shownRows('place', NO_FILTER))).toEqual([11, 15, 16]);
    const all = shownRows('all', NO_FILTER);
    expect(all.map((row) => row.cwd)).toEqual([undefined, '/Users/me', undefined, undefined]);
  });

  it('keeps rows with every word typed, in any order, in one of the texts it shows', () => {
    expect(ids(shownRows('all', { query: 'LOCKED checkin', failedOnly: false }))).toEqual([15]);
    expect(ids(shownRows('all', { query: 'users', failedOnly: false }))).toEqual([12]);
    expect(ids(shownRows('all', { query: 'status merge', failedOnly: false }))).toEqual([]);
  });

  it('never matches where a command ran when the row does not show it', () => {
    expect(ids(shownRows('all', { query: 'game', failedOnly: false }))).toEqual([]);
  });

  it('keeps failed commands only when asked', () => {
    expect(ids(shownRows('all', { query: '', failedOnly: true }))).toEqual([15]);
    expect(ids(shownRows('all', { query: 'cm', failedOnly: true }))).toEqual([15]);
    expect(failedCommandsFilter(false)).toBeUndefined();
  });
});

describe('isFiltering', () => {
  it('is on with words typed or failed commands only', () => {
    expect(isFiltering(NO_FILTER)).toBe(false);
    expect(isFiltering({ query: '  ', failedOnly: false })).toBe(false);
    expect(isFiltering({ query: 'cm', failedOnly: false })).toBe(true);
    expect(isFiltering({ query: '', failedOnly: true })).toBe(true);
  });
});
