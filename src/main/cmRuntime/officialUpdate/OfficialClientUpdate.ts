import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { meetsCmVersion, type InstalledCm } from '@shared/domain/cmRuntime';
import type { OfficialUpdate, OfficialUpdateFailure, OfficialUpdateMethod } from '@shared/domain/officialUpdate';
import { downloadBundle, type Fetch } from '../downloadBundle';
import type { OfficialEdition } from './officialEdition';
import { installerFileName, lastVersionUrl, parseLastVersion, type OfficialPlatform } from './officialRelease';
import type { SignatureVerdict } from './installerSignature';

/** A downloaded installer, ready to run: the `.exe`, or the `.pkg` unpacked from its zip. */
export interface DownloadedInstaller {
  path: string;
  version: string;
}

/** How an installer run ended: the user didn't allow it, or it ended by itself, its exit code for the details. */
export type InstallerOutcome = { kind: 'declined' } | { kind: 'ended'; exitCode: number };

/** What the OS does for the update: each a process of its own (`officialUpdateTools`), or a fake in development. */
export interface OfficialUpdateTools {
  /** Whether a downloaded installer is signed by Unity (`authenticodeVerdict`, `pkgutilVerdict`). */
  checkSignature(installer: string): Promise<SignatureVerdict>;
  /** Runs the installer and waits for it to end (`windowsInstallerRun`, `macInstallerRun`). */
  run(installer: DownloadedInstaller): Promise<InstallerOutcome>;
  /** Unpacks the macOS installer's zip into an existing folder (`unpackBundle`). */
  unpack(archive: string, destination: string): Promise<void>;
  /** Linux: the command that updates the package holding `cm` (`linuxUpdateCommand`). */
  linuxUpdateCommand(cmPath: string): Promise<string>;
}

export interface OfficialClientUpdateOptions {
  /** The download site's name for this computer; null where it has no installer. */
  platform: OfficialPlatform | null;
  /** The site asked for the latest version (`OFFICIAL_SITE`, or `UVCS_OFFICIAL_UPDATES_URL`). */
  site: string;
  fetch: Fetch;
  /** Where the installer downloads: a folder of the app's own, emptied once it's installed. */
  folder: string;
  /**
   * Whether dropping the update deletes the folder (`discard`): packaged builds. Development builds share it with the
   * packaged app, as they share the `cm` store, and only stop their own download.
   */
  discardDeletes: boolean;
  /** The edition of the installation a `cm` belongs to (`officialEditionOf`, its links resolved). */
  editionOf: (cmPath: string) => OfficialEdition;
  tools: OfficialUpdateTools;
  /**
   * Holds `CmClient` while the installer runs (`CmClient.hold`): settles once the commands running ended and its shells
   * with them, as the installer replaces the files they hold open and on Windows stops while one runs; no command starts
   * until the function it settles with resumes it. Null, holding nothing, while an operation runs in a process of its own.
   */
  holdCm: () => Promise<(() => void) | null>;
  /** The installed `cm` and its version, read again once the installer ended (`CmRuntime.installedCm`). */
  installedAgain: () => Promise<InstalledCm | null>;
  /** Where it stands changed (`state`). */
  changed: () => void;
  now: () => number;
}

/** How often, at most, the download's progress is told. */
const PROGRESS_INTERVAL_MS = 100;

/** A failure whose kind is known: a site with no newer version, a signature that isn't Unity's. */
export class OfficialUpdateError extends Error {
  constructor(
    readonly failure: OfficialUpdateFailure,
    message: string,
  ) {
    super(message);
    this.name = 'OfficialUpdateError';
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What reaching `url` gave, its failure naming the address for the details (`net::ERR_…` names none). */
async function reaching<T>(url: string, request: Promise<T>): Promise<T> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof OfficialUpdateError) throw error;
    const message = messageOf(error);
    throw new OfficialUpdateError('unreachable', message.includes(url) ? message : `${url}: ${message}`);
  }
}

function failureOf(error: unknown): OfficialUpdateError {
  if (error instanceof OfficialUpdateError) return error;
  // Anything else stopped the download: the network's, mostly; the address and the error are in the details.
  return new OfficialUpdateError('unreachable', messageOf(error));
}

/**
 * Updates the official installation of Unity Version Control, as the official client updates itself
 * (docs/features/cm-runtime.md "Updating the installed one"): asks the download site for the latest version of the
 * installed edition, downloads its installer (in the background as soon as the update screen shows: `prepare`), and on
 * the user's click checks it's signed by Unity, holds the app's `cm`, runs it and waits for it, then reads the installed
 * version again (`install`). On Linux it only names the command that updates it.
 */
export class OfficialClientUpdate {
  private current: OfficialUpdate | null = null;
  private ready: DownloadedInstaller | null = null;
  private preparing: Promise<DownloadedInstaller> | null = null;
  private installing: Promise<boolean> | null = null;
  /** The user asked to install it: a failure from here on is shown, and the download says it's for that. */
  private installRequested = false;
  private lastProgressAt = Number.NEGATIVE_INFINITY;
  /** Told how far the download is, 0 to 1, while an app update waits for it (`downloadAhead`). */
  private progressListener: ((fraction: number) => void) | null = null;
  /** An app update asked for the installer (`downloadAhead`), to run on Restart & Install: `discard` keeps it. */
  private keptForAppUpdate = false;
  /** Stops the download running (`download`), when nothing needs it any more (`discard`). */
  private stopDownload: AbortController | null = null;
  /** A drop deleting the folder (`discard`): a download asked meanwhile starts once it's done. */
  private discarding: Promise<void> | null = null;

  constructor(private readonly options: OfficialClientUpdateOptions) {}

  /** How the installed one is updated here: its installer, a command the user runs (Linux), or neither (no installer for this computer). */
  updatesBy(): OfficialUpdateMethod | null {
    const { platform } = this.options;
    if (platform === null) return null;
    return platform === 'linux' ? 'command' : 'installer';
  }

  /**
   * Downloads the installer of `floor` or newer along with an app update that needs it (docs/features/cm-runtime.md
   * "Updates bring their cm"), telling how far it is, 0 to 1; `install` with the same floor runs it. A failure is
   * thrown, and shows nothing: nobody asked for it yet.
   */
  async downloadAhead(installed: InstalledCm, floor: string, onProgress: (fraction: number) => void): Promise<void> {
    if (this.updatesBy() !== 'installer') throw new OfficialUpdateError('noUpdate', 'This computer has no installer to download.');
    this.progressListener = onProgress;
    this.keptForAppUpdate = true;
    try {
      await this.downloaded(installed, floor);
      onProgress(1);
    } catch (error) {
      this.keptForAppUpdate = false;
      if (!this.installRequested) this.set(null);
      throw error;
    } finally {
      this.progressListener = null;
    }
  }

  /** Where it stands; null when nothing is under way. */
  state(): OfficialUpdate | null {
    return this.current;
  }

  /**
   * Gets the update ready while the user reads the update screen: the installer downloads in the background, or, on
   * Linux, the command is found. A failure here shows nothing: the user's click tries it all again, and says why then.
   */
  async prepare(installed: InstalledCm, floor: string): Promise<void> {
    const { platform } = this.options;
    if (platform === 'linux') {
      if (this.current?.kind !== 'byCommand') this.set({ kind: 'byCommand', command: await this.options.tools.linuxUpdateCommand(installed.path) });
      return;
    }
    if (platform === null || this.installing || this.current?.kind === 'failed') return;
    await this.downloaded(installed, floor).catch(() => {
      if (!this.installRequested) this.set(null);
    });
  }

  /**
   * Nothing needs the update any more: the user runs the included version for now, or a launch found none needed. A
   * download in the background stops, and the folder it downloads into is deleted, along with what an earlier launch
   * left there (packaged builds only: `discardDeletes`). An update the user asked to install, or one an app update downloaded for Restart & Install, stays.
   */
  async discard(): Promise<void> {
    if (this.isWanted()) return;
    const stopping = this.preparing;
    this.stopDownload?.abort();
    // A download asked from now on is a new one, which waits for the drop (`download`).
    this.preparing = null;
    this.discarding ??= this.dropAfter(stopping).finally(() => (this.discarding = null));
    await this.discarding;
  }

  /** The update is wanted: the user asked to install it, it installs, or an app update keeps it for Restart & Install. */
  private isWanted(): boolean {
    return this.installRequested || this.installing !== null || this.keptForAppUpdate;
  }

  /** Deletes the folder once `stopping` stopped, unless the update was asked for again meanwhile. */
  private async dropAfter(stopping: Promise<DownloadedInstaller> | null): Promise<void> {
    await stopping?.catch(() => undefined);
    // Asked for again while it stopped: a download started since (`preparing`) waits for this drop, then keeps its file.
    if (this.isWanted() || this.preparing !== null) return;
    this.ready = null;
    if (this.options.discardDeletes) await rm(this.options.folder, { recursive: true, force: true }).catch(() => undefined);
    if (this.current && this.current.kind !== 'byCommand') this.set(null);
  }

  /**
   * Installs the update the user asked for: downloads it when it isn't yet, checks it's signed by Unity, stops the app's
   * `cm` and runs it, then reads the installed version. True once the installed one meets the floor; otherwise the state
   * says why not. A second ask while it runs joins it.
   */
  install(installed: InstalledCm, floor: string): Promise<boolean> {
    if (this.options.platform === null || this.options.platform === 'linux') return Promise.resolve(false);
    this.installing ??= this.runInstaller(installed, floor).finally(() => (this.installing = null));
    return this.installing;
  }

  private async runInstaller(installed: InstalledCm, floor: string): Promise<boolean> {
    this.installRequested = true;
    const current = this.current;
    if (current?.kind === 'downloading') this.set({ ...current, installRequested: true });
    else if (!this.ready) this.set({ kind: 'lookingUp', installRequested: true });
    let version: string | null = null;
    try {
      const installer = await this.downloaded(installed, floor);
      version = installer.version;
      this.set({ kind: 'installing', version });
      await this.checkSignature(installer);
      await this.runHoldingCm(installer, floor);
      this.ready = null;
      this.keptForAppUpdate = false;
      await rm(this.options.folder, { recursive: true, force: true }).catch(() => undefined);
      this.set(null);
      return true;
    } catch (error) {
      const { failure, message } = failureOf(error);
      this.set({ kind: 'failed', failure, version, detail: message });
      return false;
    } finally {
      this.installRequested = false;
    }
  }

  /**
   * Runs the installer with `CmClient` held, and reads the installed version again before commands start again: they
   * run on the `cm` it left. Fails unless that version meets the floor.
   */
  private async runHoldingCm(installer: DownloadedInstaller, floor: string): Promise<void> {
    const resumeCm = await this.options.holdCm();
    if (!resumeCm) throw new OfficialUpdateError('operationRunning', 'An operation of Unity Version Control was running: the installer was not started.');
    try {
      const outcome = await this.options.tools.run(installer);
      if (outcome.kind === 'declined') throw new OfficialUpdateError('declined', 'The permission to install was not given.');
      const after = await this.options.installedAgain();
      if (!after || !meetsCmVersion(after.version, floor)) {
        // Installer.app ends `open -W` the same whether it was cancelled or finished: most likely closed unfinished.
        const failure = this.options.platform === 'windows' ? 'notUpdated' : 'notFinished';
        throw new OfficialUpdateError(failure, `The installer of ${installer.version} ended with exit code ${outcome.exitCode}; the installed version is ${after?.version ?? 'not found'}.`);
      }
    } finally {
      resumeCm();
    }
  }

  /** A signature that isn't Unity's: the installer is deleted, so the next try downloads it again. */
  private async checkSignature(installer: DownloadedInstaller): Promise<void> {
    const verdict = await this.options.tools.checkSignature(installer.path);
    if (verdict.trusted) return;
    this.ready = null;
    await rm(this.options.folder, { recursive: true, force: true }).catch(() => undefined);
    throw new OfficialUpdateError('notSigned', `${verdict.why}: ${installer.path}`);
  }

  /**
   * The installer, downloaded once: asks while it downloads join that download. One downloaded for an older floor (the
   * update screen's, before an app update raised it) is passed over.
   */
  private downloaded(installed: InstalledCm, floor: string): Promise<DownloadedInstaller> {
    if (this.ready && meetsCmVersion(this.ready.version, floor)) return Promise.resolve(this.ready);
    if (!this.preparing) {
      const stop = new AbortController();
      this.stopDownload = stop;
      const preparing: Promise<DownloadedInstaller> = this.download(installed, floor, stop.signal).finally(() => {
        // A drop may have let this one go and another started since (`discard`).
        if (this.preparing === preparing) this.preparing = null;
        if (this.stopDownload === stop) this.stopDownload = null;
      });
      this.preparing = preparing;
    }
    return this.preparing;
  }

  private async download(installed: InstalledCm, floor: string, signal: AbortSignal): Promise<DownloadedInstaller> {
    // A drop deleting the folder finishes first: it would delete what this downloads.
    await this.discarding;
    if (!this.installRequested) this.set({ kind: 'lookingUp', installRequested: false });
    const { fetch, folder, platform } = this.options;
    const edition = this.options.editionOf(installed.path);
    const release = await this.latestRelease(installed, edition, floor, signal);
    const name = installerFileName(release.version, edition, platform!);
    const file = join(folder, name);
    await this.keepOnly(name);
    if (!existsSync(file)) {
      this.reportProgress(release.version, 0, null);
      const partialPath = `${file}.partial`;
      // The installer's page redirects to the file; a resumed download's range goes along.
      const download = downloadBundle({ fetch, url: release.installerUrl, partialPath, sha256: null, signal, onProgress: (received, total) => this.reportProgress(release.version, received, total) });
      await reaching(release.installerUrl, download);
      await rename(partialPath, file);
    }
    const installer = { path: name.endsWith('.zip') ? await this.unpackedPackage(file) : file, version: release.version };
    this.ready = installer;
    this.set({ kind: 'downloaded', version: release.version });
    return installer;
  }

  /** The latest version of the installed edition, failing as `noUpdate` when it isn't newer or not as new as the floor. */
  private async latestRelease(installed: InstalledCm, edition: OfficialEdition, floor: string, signal: AbortSignal) {
    const { platform, site, fetch } = this.options;
    const url = lastVersionUrl(site, installed.version, edition, platform!);
    const response = await reaching(url, fetch(url, { headers: { Accept: 'application/json' }, signal }));
    const body = await reaching(url, response.text());
    if (!response.ok) throw new OfficialUpdateError('unreachable', `HTTP ${response.status} from ${url}: ${body.slice(0, 200)}`);
    const release = parseLastVersion(body, site);
    if (!release) throw new OfficialUpdateError('noUpdate', `${url} has no newer version: ${body.slice(0, 200) || 'an empty answer'}`);
    if (!meetsCmVersion(release.version, floor)) throw new OfficialUpdateError('noUpdate', `${url} has ${release.version}, older than ${floor}`);
    return release;
  }

  /**
   * Empties the folder of anything but this installer, its partial download and its unpacked package: an older
   * version's, left behind, or an unpack cut short.
   */
  private async keepOnly(name: string): Promise<void> {
    const { folder } = this.options;
    await mkdir(folder, { recursive: true });
    const kept = new Set([name, `${name}.partial`, `${name}.unpacked`]);
    for (const entry of await readdir(folder)) {
      if (!kept.has(entry)) await rm(join(folder, entry), { recursive: true, force: true });
    }
  }

  /**
   * The `.pkg` the macOS installer's zip holds, unpacked next to it: exactly one, or it isn't the installer. One an
   * earlier try unpacked is kept as it is: Installer.app, which outlives the app, may still have it open, and a package
   * replaced under it ends the install with "there was no software found to install". It's unpacked into a folder of
   * its own first and the package moved once whole, so a kept one is never an unpack cut short. The package moves, not
   * its folder: Windows refuses to rename a folder while a virus scanner reads a file in it.
   */
  private async unpackedPackage(zip: string): Promise<string> {
    const destination = `${zip}.unpacked`;
    const kept = await this.packagesIn(destination);
    if (kept.length === 1) return kept[0]!;
    const unpacking = `${zip}.unpacking`;
    await rm(destination, { recursive: true, force: true });
    await rm(unpacking, { recursive: true, force: true });
    await mkdir(unpacking);
    await this.options.tools.unpack(zip, unpacking);
    const unpacked = await this.packagesIn(unpacking);
    if (unpacked.length !== 1) throw new OfficialUpdateError('notSigned', `${zip} holds ${unpacked.length} installer packages, not one`);
    const unpackedPackage = join(destination, basename(unpacked[0]!));
    await mkdir(destination);
    await rename(unpacked[0]!, unpackedPackage);
    // What's left there (the zip's other entries) goes now, or with the next download's `keepOnly`.
    await rm(unpacking, { recursive: true, force: true }).catch(() => undefined);
    return unpackedPackage;
  }

  /** The `.pkg`s in `folder`; none when there's no folder. */
  private async packagesIn(folder: string): Promise<string[]> {
    const entries = await readdir(folder).catch(() => []);
    return entries.filter((entry) => entry.endsWith('.pkg')).map((entry) => join(folder, entry));
  }

  private reportProgress(version: string, receivedBytes: number, totalBytes: number | null): void {
    const now = this.options.now();
    if (this.current?.kind === 'downloading' && now - this.lastProgressAt < PROGRESS_INTERVAL_MS) return;
    this.lastProgressAt = now;
    this.set({ kind: 'downloading', version, receivedBytes, totalBytes, installRequested: this.installRequested });
    this.progressListener?.(totalBytes ? Math.min(1, receivedBytes / totalBytes) : 0);
  }

  private set(state: OfficialUpdate | null): void {
    this.current = state;
    this.options.changed();
  }
}
