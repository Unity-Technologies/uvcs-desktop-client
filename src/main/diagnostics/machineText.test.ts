import { describe, expect, it } from 'vitest';
import { machineText, type MachineFacts } from './machineText';

const GB = 1024 ** 3;

function facts(parts: Partial<MachineFacts> = {}): MachineFacts {
  return {
    platform: 'darwin',
    cpuModel: 'Apple M4 Max',
    cpuCount: 16,
    architecture: 'arm64',
    totalMemory: 64 * GB,
    freeMemory: 20.4 * GB,
    uptimeSeconds: 2 * 3600 + 50,
    gpu: { gpu_compositing: 'enabled', rasterization: 'enabled', webgl: 'enabled', video_decode: 'enabled' },
    translated: false,
    env: {},
    ...parts,
  };
}

describe('machineText', () => {
  it('names the processor, the memory, how long the system has been up and that the GPU draws', () => {
    expect(machineText(facts())).toEqual(['Machine: Apple M4 Max × 16, arm64 · 64 GB memory, 20 GB free · system up 2 h', 'GPU: accelerated']);
  });

  it('says the system just started, when files the launch reads are rarely in memory yet', () => {
    expect(machineText(facts({ uptimeSeconds: 125, freeMemory: 1.26 * GB }))[0]).toBe('Machine: Apple M4 Max × 16, arm64 · 64 GB memory, 1.3 GB free · system up 2 min');
    expect(machineText(facts({ uptimeSeconds: 3 * 86_400 }))[0]).toContain('system up 3 days');
  });

  it('names each graphics feature drawn in software or off, a usual cause of a slow window', () => {
    const gpu = { gpu_compositing: 'disabled_software', rasterization: 'disabled_software', webgl: 'enabled_readback', video_decode: 'disabled_software' };
    expect(machineText(facts({ gpu }))[1]).toBe('GPU: gpu_compositing disabled_software · rasterization disabled_software');
  });

  it('counts the processors when the OS names no model, as on Arm Linux', () => {
    expect(machineText(facts({ platform: 'linux', cpuModel: 'unknown', cpuCount: 8, architecture: 'aarch64' }))[0]).toMatch(/^Machine: 8 processors, aarch64 · /);
    expect(machineText(facts({ cpuModel: ' ', cpuCount: 1, architecture: 'x86_64' }))[0]).toMatch(/^Machine: 1 processor, x86_64 · /);
  });

  it('says an x64 app runs translated on an Arm machine', () => {
    expect(machineText(facts({ platform: 'win32', translated: true }))[0]).toContain(' · x64 app translated on Arm');
  });

  it("on Linux, names the session's display server and desktop, and how the app was packaged, from what is set", () => {
    const env = { XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0', DISPLAY: ':0', XDG_CURRENT_DESKTOP: 'ubuntu:GNOME', SNAP_NAME: 'uvcs-desktop', HOME: '/home/ana' };
    expect(machineText(facts({ platform: 'linux', env }))[2]).toBe(
      'Session: XDG_SESSION_TYPE=wayland · WAYLAND_DISPLAY=wayland-0 · DISPLAY=:0 · XDG_CURRENT_DESKTOP=ubuntu:GNOME · SNAP_NAME=uvcs-desktop',
    );
    expect(machineText(facts({ platform: 'linux', env: {} }))[2]).toBe('Session: no display variables set');
    expect(machineText(facts({ platform: 'darwin', env }))).toHaveLength(2);
  });
});
