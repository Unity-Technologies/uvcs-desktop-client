import { describe, expect, it } from 'vitest';
import { MAX_PLAUSIBLE_RUNTIME_START_MS, processStartOf } from './processStart';

const NODE_START = 1_780_000_000_040;

describe('processStartOf', () => {
  it('counts from when the OS created the process on macOS and Windows, which tell it to the microsecond', () => {
    expect(processStartOf({ platform: 'darwin', creationTime: NODE_START - 37.5, nodeStart: NODE_START })).toEqual({ at: NODE_START - 37.5, from: 'process' });
    expect(processStartOf({ platform: 'win32', creationTime: NODE_START - 120, nodeStart: NODE_START })).toEqual({ at: NODE_START - 120, from: 'process' });
  });

  it('keeps a slow start before Node on macOS and Windows, as an antivirus scan or a cold disk can hold the process for seconds', () => {
    expect(processStartOf({ platform: 'win32', creationTime: NODE_START - 15_000, nodeStart: NODE_START })).toEqual({ at: NODE_START - 15_000, from: 'process' });
    expect(processStartOf({ platform: 'darwin', creationTime: NODE_START - MAX_PLAUSIBLE_RUNTIME_START_MS, nodeStart: NODE_START })).toEqual({
      at: NODE_START - MAX_PLAUSIBLE_RUNTIME_START_MS,
      from: 'process',
    });
  });

  it("counts from Node's start on Linux, which tells the process's start only to the second", () => {
    // What Electron reads there: the boot time in whole seconds, plus the process's start in clock ticks.
    expect(processStartOf({ platform: 'linux', creationTime: NODE_START - 450, nodeStart: NODE_START })).toEqual({ at: NODE_START, from: 'nodeOnLinux' });
  });

  it("counts from Node's start when the OS gave no time, a time after Node started, or one too far back to be right", () => {
    const unusable = { at: NODE_START, from: 'nodeWithoutProcessStart' };
    expect(processStartOf({ platform: 'darwin', creationTime: null, nodeStart: NODE_START })).toEqual(unusable);
    expect(processStartOf({ platform: 'win32', creationTime: NODE_START + 5, nodeStart: NODE_START })).toEqual(unusable);
    expect(processStartOf({ platform: 'win32', creationTime: NODE_START - MAX_PLAUSIBLE_RUNTIME_START_MS - 1, nodeStart: NODE_START })).toEqual(unusable);
  });
});
