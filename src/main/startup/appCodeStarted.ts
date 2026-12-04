// Imported first by the main module (`index.ts`), and importing nothing, so it runs before any of the app's own code:
// when it runs is when that code started (the start-up record's `appCodeStarted`, which `launchTimeline` marks).

/** When the app's own code started, in milliseconds since the Unix epoch. */
export const APP_CODE_STARTED = performance.timeOrigin + performance.now();
