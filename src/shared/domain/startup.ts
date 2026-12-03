/**
 * The screen a window's page starts on, as it tells the start-up record (`system.reportPageStartup`): a workspace, a
 * repository explored without one, the home screen, or the screen that sets the app's own `cm` up.
 */
export type FirstScreen = 'workspace' | 'repository' | 'home' | 'cmSetup';

/**
 * The page's start-up steps, in the order they usually come. `codeStarted` is when the page's own code began to run, its
 * bundle loaded and parsed; `firstRender` when it rendered its first screen, the theme applied with it (`useTheme`).
 * `firstScreenRead` is when the first screen's data arrived (`prefetchStartupQueries` settled), `firstScreenPainted`
 * the frame after it, the first one showing that data. The setup screen reads nothing, so it has neither.
 */
export const PAGE_STARTUP_STEPS = [
  'codeStarted',
  'firstRender',
  'firstPaint',
  'firstContentfulPaint',
  'firstScreenRead',
  'firstScreenPainted',
] as const;

export type PageStartupStep = (typeof PAGE_STARTUP_STEPS)[number];

/** What the first window's page tells the main process of its start-up, once, after its first screen showed its data. */
export interface PageStartupReport {
  /** The page's `performance.timeOrigin`: when its navigation started, in milliseconds since the Unix epoch. */
  timeOrigin: number;
  firstScreen: FirstScreen;
  /** When each step the page reached came, in milliseconds after `timeOrigin` (the page's `performance.now()`). */
  steps: Partial<Record<PageStartupStep, number>>;
}
