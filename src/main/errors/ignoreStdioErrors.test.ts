import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Writable } from 'node:stream';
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

  it("lets a real stream's failed write pass without throwing, and leaves the stream open", async () => {
    const terminal = new Writable({
      autoDestroy: false,
      write: (_chunk, _encoding, done) => done(Object.assign(new Error('write EIO'), { code: 'EIO' })),
    });
    ignoreStdioErrors([terminal]);
    const failures: Error[] = [];
    terminal.on('error', (error) => failures.push(error));

    terminal.write('a line');
    await new Promise((resolve) => setImmediate(resolve));

    expect(failures.map((error) => error.message)).toEqual(['write EIO']);
    expect(terminal.destroyed).toBe(false);
  });
});

describe("main's stdio guard", () => {
  it('is installed before the handler that logs to the console', () => {
    // Comments dropped: the order that counts is the code's.
    const installer = readFileSync(join(__dirname, 'installUnexpectedErrorHandlers.ts'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    const guard = installer.indexOf('ignoreStdioErrors([process.stdout, process.stderr])');
    const handler = installer.indexOf('handleUnexpectedErrors(');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(handler);
  });
});
