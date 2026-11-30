// The worker thread Find in files matches in (`WorkerLineMatcher`), bundled on its own (`matchWorker?modulePath`).

import { parentPort } from 'node:worker_threads';
import { answerMatch, type MatchMessage } from './matchWorkerProtocol';

parentPort!.on('message', (message: MatchMessage) => parentPort!.postMessage(answerMatch(message)));
