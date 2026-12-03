import type { FirstScreen } from '@shared/domain/startup';
import { api } from '../../api/client';
import { pageStartupReport, type PageMarks } from './pageStartupReport';

/**
 * How long the page waits for a frame after its first screen's data arrived: a window hidden or covered paints none
 * (Chromium stops its frames), and the report then goes without that step rather than never.
 */
const PAINT_WAIT_MS = 500;
/** How long the report waits for the page to be idle before it goes anyway. */
const IDLE_WAIT_MS = 1000;

const marks: PageMarks = {};

/** The page reached `step` now; only its first time counts. Reading the clock is all it costs. */
export function markPageStartup(step: keyof PageMarks): void {
  marks[step] ??= performance.now();
}

/**
 * Marks when the theme first applies (`useTheme` sets `data-theme` on the document as it renders): from the page's
 * first lines, so the first render's is caught.
 */
export function followPageStartup(): void {
  const root = document.documentElement;
  const themed = new MutationObserver(() => {
    if (!root.dataset.theme) return;
    markPageStartup('themeApplied');
    themed.disconnect();
  });
  themed.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
}

/**
 * Once the first screen showed its data (`firstScreenRead`, the page's `prefetchStartupQueries`; the setup screen reads
 * none), and the page is idle, tells the main process how its start-up went, in one call that nothing waits for
 * (`system.reportPageStartup`): it writes the launch's start-up record with it. Never before the first paint.
 */
export function reportPageStartupOnceShown(firstScreen: FirstScreen, firstScreenRead: Promise<void> | null): void {
  void (async () => {
    if (firstScreenRead) {
      await firstScreenRead;
      markPageStartup('firstScreenRead');
      // The query cache tells the views on a later task, and React renders them then.
      await nextTask();
      if (await paintedWithin(PAINT_WAIT_MS)) markPageStartup('firstScreenPainted');
    } else {
      await paintedWithin(PAINT_WAIT_MS);
    }
    await idle();
    const report = pageStartupReport({
      timeOrigin: performance.timeOrigin,
      firstScreen,
      marks,
      navigation: performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined,
      paints: performance.getEntriesByType('paint'),
    });
    await api.system.reportPageStartup(report);
    // The record only helps a bug report: a page that can't send it has nothing better to do with the failure.
  })().catch(() => undefined);
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Whether the next frame painted within `ms`: a task after its animation frame callbacks runs once it has. */
function paintedWithin(ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const gaveUp = setTimeout(() => resolve(false), ms);
    requestAnimationFrame(() =>
      setTimeout(() => {
        clearTimeout(gaveUp);
        resolve(true);
      }, 0),
    );
  });
}

function idle(): Promise<void> {
  return new Promise((resolve) => requestIdleCallback(() => resolve(), { timeout: IDLE_WAIT_MS }));
}
