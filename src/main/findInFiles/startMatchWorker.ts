// The worker thread Find in files matches in, from its own bundle (electron-vite's `?modulePath`). Apart from
// `WorkerLineMatcher`, which tests run with workers of their own: only the app's build knows the bundle.

import { Worker } from 'node:worker_threads';
import matchWorkerPath from './matchWorker?modulePath';
import type { MatchWorker } from './WorkerLineMatcher';

export function startMatchWorker(): MatchWorker {
  return new Worker(matchWorkerPath);
}
