import type { EventEmitter } from 'node:events';

/**
 * Keeps a failing console from becoming an unexpected error of its own.
 *
 * Launched from a terminal that later closes (an AppImage started from a shell, `npm start`), `process.stdout` and
 * `process.stderr` stay open on a dead terminal, and every write to them fails with `EIO` (on a closed pipe, `EPIPE`).
 * The streams aren't destroyed, so the error is emitted as an `error` event on each failed write, and with no listener
 * it reaches `uncaughtException`. `handleUnexpectedErrors` logs with `console.error`, which fails the same way, which
 * raises `uncaughtException` again: the main process spins at 100% CPU and the app stops answering.
 *
 * A listener on each stream takes the error before it gets that far. Nothing is lost: the log file is the record
 * (`appLog`), the console is only a copy of it. It guards the main process: the watcher process and the match worker
 * (`startWatcherProcess`, `startMatchWorker`) never write to the console and have no `uncaughtException` handler.
 */
export function ignoreStdioErrors(streams: readonly EventEmitter[]): void {
  for (const stream of streams) stream.on('error', () => undefined);
}
