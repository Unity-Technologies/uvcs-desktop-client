import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { handleUnexpectedErrors } from './unexpectedErrors';
import { ignoreStdioErrors } from './ignoreStdioErrors';

/**
 * A console on a closed terminal: every write fails with `EIO`, and the failure is an `error` event of the stream that,
 * with no listener, becomes `uncaughtException` (what Node does with an `EventEmitter`'s unhandled `error`).
 */
function deadTerminal(process: EventEmitter) {
  const stream = new EventEmitter();
  let writes = 0;
  const write = () => {
    writes++;
    // Stands in for the endless loop: a test that would never end fails instead.
    if (writes > 100) throw new Error('the handler keeps logging to a dead terminal');
    const error = Object.assign(new Error('write EIO'), { code: 'EIO' });
    if (stream.listenerCount('error') > 0) stream.emit('error', error);
    else process.emit('uncaughtException', error);
  };
  return { stream, write, writes: () => writes };
}

describe('ignoreStdioErrors', () => {
  it('takes the error of a write to a closed terminal, so it never reaches uncaughtException', () => {
    const process = new EventEmitter();
    const terminal = deadTerminal(process);
    const uncaught: Error[] = [];
    process.on('uncaughtException', (error) => uncaught.push(error));
    ignoreStdioErrors([terminal.stream]);

    terminal.write();

    expect(uncaught).toEqual([]);
  });

  it('keeps the handler from logging to a dead console again and again', () => {
    const process = new EventEmitter();
    const terminal = deadTerminal(process);
    ignoreStdioErrors([terminal.stream]);
    handleUnexpectedErrors(process, () => undefined, terminal.write);

    process.emit('uncaughtException', new Error('something broke'));

    expect(terminal.writes()).toBe(1);
  });
});
