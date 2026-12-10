import { appLog } from '../diagnostics/appLog';
import { sendEvent } from '../ipc/sendEvent';
import { ignoreStdioErrors } from './ignoreStdioErrors';
import { handleUnexpectedErrors } from './unexpectedErrors';

// Imported first by the main entry (`main/index.ts`), so the handlers are in place before any other module runs.
// Each one is written to the console (development, the smoke test) every time, and to the log file a user sends with a
// bug report once per message.

// First, because the handler logs to the console, and a console on a closed terminal must not report its own failure.
ignoreStdioErrors([process.stdout, process.stderr]);
handleUnexpectedErrors(
  process,
  (error) => sendEvent('unexpectedError', error),
  console.error,
  (text) => appLog.write(text),
);
