/**
 * Longer than Electron could take to start Node, however slow the machine: a creation time further back than this was
 * read wrong.
 */
export const MAX_PLAUSIBLE_RUNTIME_START_MS = 10_000;

/** What the start-up record counts its times from: when the OS created the process, or when Node started in it. */
export interface ProcessStart {
  /** In milliseconds since the Unix epoch. */
  at: number;
  from: 'process' | 'node';
}

/**
 * When the start-up record's times count from. The OS's creation time of the process (`process.getCreationTime`)
 * includes Electron's own start before Node's, so it's the one to use where it's precise: macOS and Windows tell it to
 * the microsecond. Linux tells it only to the second (Electron adds the process's start, in clock ticks, to the boot
 * time, in whole seconds), which would shift every step by up to a second: there, and whenever the OS gave no time or
 * one that can't be right, the record counts from Node's start (`performance.timeOrigin`) and says so.
 */
export function processStartOf({ platform, creationTime, nodeStart }: { platform: NodeJS.Platform; creationTime: number | null; nodeStart: number }): ProcessStart {
  const plausible = creationTime !== null && creationTime <= nodeStart && nodeStart - creationTime <= MAX_PLAUSIBLE_RUNTIME_START_MS;
  return platform !== 'linux' && plausible ? { at: creationTime, from: 'process' } : { at: nodeStart, from: 'node' };
}
