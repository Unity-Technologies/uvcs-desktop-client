import type { Place } from '@shared/domain/place';
import type { FirstScreen, PageStartupReport, PageStartupStep } from '@shared/domain/startup';

/** The screen a window's page starts on (`FirstScreen`): the setup screen while the app's own `cm` is set up, else its place's. */
export function firstScreenOf({ settingUpCm, place }: { settingUpCm: boolean; place: Place | null }): FirstScreen {
  if (settingUpCm) return 'cmSetup';
  return place?.kind ?? 'home';
}

/** The steps the page marks itself (`markPageStartup`); the browser times its paints. */
export type PageMarks = Partial<Record<Exclude<PageStartupStep, 'firstPaint' | 'firstContentfulPaint'>, number>>;

interface PageTimings {
  /** `performance.timeOrigin`. */
  timeOrigin: number;
  firstScreen: FirstScreen;
  marks: PageMarks;
  /** The page's paint entries (`performance.getEntriesByType('paint')`). */
  paints: readonly { name: string; startTime: number }[];
}

/** What the page reports of its start-up (`system.reportPageStartup`): its marks, and its first paints. */
export function pageStartupReport({ timeOrigin, firstScreen, marks, paints }: PageTimings): PageStartupReport {
  const paintAt = (name: string): number | undefined => paints.find((paint) => paint.name === name)?.startTime;
  const timed: Partial<Record<PageStartupStep, number | undefined>> = {
    ...marks,
    firstPaint: paintAt('first-paint'),
    firstContentfulPaint: paintAt('first-contentful-paint'),
  };
  const steps = Object.fromEntries(Object.entries(timed).filter(([, time]) => time !== undefined)) as PageStartupReport['steps'];
  return { timeOrigin, firstScreen, steps };
}
