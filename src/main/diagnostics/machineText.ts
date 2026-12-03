/**
 * What the start-up record says of the machine, read once the first screen showed (`os`, `app.getGPUFeatureStatus`,
 * the environment): all of it cheap, none of it worth reading before.
 */
export interface MachineFacts {
  platform: NodeJS.Platform;
  /** As `os.cpus()` names it: empty or `unknown` where the OS names none (Arm Linux). */
  cpuModel: string;
  cpuCount: number;
  /** The machine's own architecture (`os.machine()`: `arm64`, `aarch64`, `x86_64`), whatever the app's build is. */
  architecture: string;
  /** In bytes. */
  totalMemory: number;
  freeMemory: number;
  uptimeSeconds: number;
  /** Chromium's graphics features and their status, as `chrome://gpu` shows them (`app.getGPUFeatureStatus`). */
  gpu: Record<string, string>;
  /** An x64 build running translated on an Arm machine (`app.runningUnderARM64Translation`: Rosetta, Windows' emulation). */
  translated: boolean;
  env: NodeJS.ProcessEnv;
}

/**
 * The features that draw the window: drawn in software (a missing or blocked GPU driver, a virtual machine, a remote
 * session), each frame costs the CPU, a usual cause of a slow start on Linux.
 */
const DRAWING_FEATURES = ['gpu_compositing', 'rasterization'];

/**
 * What a Linux session sets that changes how Electron starts: the display server it talks to (Wayland or X11),
 * the desktop, the hint that picks one, and the sandboxes that package the app (Snap, Flatpak, AppImage) or run it
 * (WSL).
 */
const LINUX_SESSION_VARIABLES = [
  'XDG_SESSION_TYPE',
  'WAYLAND_DISPLAY',
  'DISPLAY',
  'XDG_CURRENT_DESKTOP',
  'ELECTRON_OZONE_PLATFORM_HINT',
  'SNAP_NAME',
  'FLATPAK_ID',
  'APPIMAGE',
  'WSL_DISTRO_NAME',
];

const GB = 1024 ** 3;

/** The machine's lines of the start-up record: processor, memory and uptime; the GPU; on Linux, the session. */
export function machineText(facts: MachineFacts): string[] {
  const translated = facts.translated ? ' · x64 app translated on Arm' : '';
  const machine = `Machine: ${processors(facts)}, ${facts.architecture} · ${gigabytes(facts.totalMemory)} memory, ${gigabytes(facts.freeMemory)} free · system up ${uptime(facts.uptimeSeconds)}${translated}`;
  return [machine, gpuText(facts.gpu), ...(facts.platform === 'linux' ? [sessionText(facts.env)] : [])];
}

/** The processor's model and how many there are; only how many when the OS names no model. */
function processors({ cpuModel, cpuCount }: MachineFacts): string {
  const model = cpuModel.trim();
  if (model && model !== 'unknown') return `${model} × ${cpuCount}`;
  return `${cpuCount} ${cpuCount === 1 ? 'processor' : 'processors'}`;
}

function gpuText(gpu: Record<string, string>): string {
  const notAccelerated = DRAWING_FEATURES.filter((feature) => gpu[feature] !== undefined && !gpu[feature].startsWith('enabled'));
  return notAccelerated.length === 0 ? 'GPU: accelerated' : `GPU: ${notAccelerated.map((feature) => `${feature} ${gpu[feature]}`).join(' · ')}`;
}

function sessionText(env: NodeJS.ProcessEnv): string {
  const set = LINUX_SESSION_VARIABLES.filter((name) => env[name]).map((name) => `${name}=${env[name]}`);
  return `Session: ${set.length === 0 ? 'no display variables set' : set.join(' · ')}`;
}

function gigabytes(bytes: number): string {
  const value = bytes / GB;
  return `${value >= 10 ? Math.round(value) : value.toFixed(1)} GB`;
}

function uptime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} days`;
}
