/**
 * Longer than anything could hold a process before Node starts in it: an antivirus scan or a cold disk can hold it for
 * seconds, so a creation time further back than this was read wrong.
 */
export const MAX_PLAUSIBLE_RUNTIME_START_MS = 10 * 60_000;

/**
 * What the start-up record counts its times from: when the OS created the process; or when Node started in it, on
 * Linux, or where the OS gave no usable creation time.
 */
export interface ProcessStart {
  /** In milliseconds since the Unix epoch. */
  at: number;
  from: 'process' | 'nodeOnLinux' | 'nodeWithoutProcessStart';
}

/**
 * When the start-up record's times count from. The OS's creation time of the process (`process.getCreationTime`)
 * includes all that comes before Node starts (Electron's own start, an antivirus scan), so it's the one to use where
 * it's precise: macOS and Windows tell it to the microsecond. Linux tells it only to the second (Electron adds the
 * process's start, in clock ticks, to the boot time, in whole seconds), which would shift every step by up to a second:
 * there the record counts from Node's start (`performance.timeOrigin`), as it does where the OS gave no time, one after
 * Node's start, or one more than `MAX_PLAUSIBLE_RUNTIME_START_MS` before it. The record says which.
 */
export function processStartOf({ platform, creationTime, nodeStart }: { platform: NodeJS.Platform; creationTime: number | null; nodeStart: number }): ProcessStart {
  if (platform === 'linux') return { at: nodeStart, from: 'nodeOnLinux' };
  const usable = creationTime !== null && creationTime <= nodeStart && nodeStart - creationTime <= MAX_PLAUSIBLE_RUNTIME_START_MS;
  return usable ? { at: creationTime, from: 'process' } : { at: nodeStart, from: 'nodeWithoutProcessStart' };
}
