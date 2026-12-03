import type { Place } from '@shared/domain/place';
import type { FirstScreen, PageStartupReport, PageStartupStep } from '@shared/domain/startup';

/** The screen a window's page starts on (`FirstScreen`): the setup screen while the app's own `cm` is set up, else its place's. */
export function firstScreenOf({ settingUpCm, place }: { settingUpCm: boolean; place: Place | null }): FirstScreen {
  if (settingUpCm) return 'cmSetup';
  return place?.kind ?? 'home';
}

/** The steps the page marks itself (`markPageStartup`); the browser times the others. */
export type PageMarks = Partial<Record<Extract<PageStartupStep, 'firstRender' | 'themeApplied' | 'firstScreenRead' | 'firstScreenPainted'>, number>>;

interface PageTimings {
  /** `performance.timeOrigin`. */
  timeOrigin: number;
  firstScreen: FirstScreen;
  marks: PageMarks;
  /** The page's navigation entry (`performance.getEntriesByType('navigation')`); its end is 0 while that step runs. */
  navigation: { domContentLoadedEventEnd: number } | undefined;
  /** The page's paint entries (`performance.getEntriesByType('paint')`). */
  paints: readonly { name: string; startTime: number }[];
}

/** What the page reports of its start-up (`system.reportPageStartup`): its marks, and what the browser timed. */
export function pageStartupReport({ timeOrigin, firstScreen, marks, navigation, paints }: PageTimings): PageStartupReport {
  const paintAt = (name: string): number | undefined => paints.find((paint) => paint.name === name)?.startTime;
  const scriptsRun = navigation?.domContentLoadedEventEnd || undefined;
  const timed: Partial<Record<PageStartupStep, number | undefined>> = {
    scriptsRun,
    firstPaint: paintAt('first-paint'),
    firstContentfulPaint: paintAt('first-contentful-paint'),
    ...marks,
  };
  const steps = Object.fromEntries(Object.entries(timed).filter(([, time]) => time !== undefined)) as PageStartupReport['steps'];
  return { timeOrigin, firstScreen, steps };
}
