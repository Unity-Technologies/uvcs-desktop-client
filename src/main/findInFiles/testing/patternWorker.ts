import { Worker } from 'node:worker_threads';

/**
 * A real worker thread answering as the matching worker does (`matchWorker`), but matching the first version with the
 * pattern alone: the app's worker is a bundle only its build makes. It says it started each file first (`started`,
 * which the matcher ignores), so a test stops a search once its pattern is running, never by waiting a while.
 */
export function startPatternWorker(): Worker {
  return new Worker(
    `
    const { parentPort } = require('node:worker_threads');
    parentPort.on('message', ({ id, query, versions }) => {
      parentPort.postMessage({ started: id });
      new RegExp(query).test(versions[0].text);
      parentPort.postMessage({ id, lines: [], capped: false });
    });`,
    { eval: true },
  );
}
