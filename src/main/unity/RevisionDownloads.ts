// Revisions of files the Materials look needs at a version's point (textures, `.mat` and `.meta` files), read as
// cheaply as the server allows (docs/features/model-diff.md, "Materials"): from the workspace's disk when its file
// there has the revision's content (the hash `cm ls` listed), else downloaded with every other read asked at once in
// one `cm cat <spec>;<file> <spec>;<file> …`, which downloads them in one batch. What was downloaded is kept for the
// session in a folder of its own under the OS's temp folder while something needs it: each read names who it reads for
// (`DownloadHolder`: a page, a pending change), and a download goes as its last holder lets go of
// it (`release`). Whatever holds them, the latest `MAX_KEPT_BYTES` are kept at most, and they're all deleted as the app
// quits (`dispose`), or as the next one starts after a crash (`removeLeftOvers`; both `SessionFolder`'s).
// Find in files reads its revisions the same way (docs/features/find-in-files.md), a removed file's named by its spec
// alone (`readSpec`), kept with the others.

import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { placeId, type Place } from '@shared/domain/place';
import type { RevisionRef } from '@shared/domain/revision';
import { spec } from '@shared/domain/specs';
import { cmPlace } from '../cm/cmPlace';
import type { CmClient } from '../cm/CmClient';
import { catArgs, catBatchesOf, type CatRead } from '../cm/catBatches';
import type { CatRevision } from '../files/RevisionCat';
import { MAX_MODEL_BYTES } from '../files/fileContent';
import { SessionFolder } from '../files/SessionFolder';
import { contentHashOf, WorkspaceCopies, type RevisionFile } from '../files/WorkspaceCopies';
import { DownloadClaims, type DownloadHolder } from './DownloadClaims';

/**
 * The session's downloads folders, under the OS's temp folder, named with the process that owns them
 * (`uvcs-revisions-<pid>-…`): one whose process is gone was left over. Two apps may run at once (a development build
 * beside the installed one, each with its profile), so the owner, never "any other", tells.
 */
const FOLDER_PREFIX = 'uvcs-revisions-';
/** The most bytes of downloads kept, however many hold them; the oldest go first. */
export const MAX_KEPT_BYTES = 1024 * 1024 * 1024;
/**
 * The most bytes one `cm cat` downloads (by the sizes listed): bigger batches cost fewer round trips, smaller ones
 * show the first textures sooner.
 */
export const MAX_BATCH_BYTES = 64 * 1024 * 1024;
/** The failed fetches remembered, so their reads fail at once, before starting over. */
const MAX_FAILED_FETCHES = 1000;
/** A revision of unknown size counts as this much in a batch. */
const UNKNOWN_SIZE = 1024 * 1024;

interface RevisionDownloadsOptions {
  cm: Pick<CmClient, 'execute'>;
  /** Reads a revision from the workspace's disk where its file there has the revision's content. */
  copies?: Pick<WorkspaceCopies, 'read' | 'has'>;
  /** The folder the session's downloads folder is made in, the first time something is downloaded: the OS's temp folder. */
  tempFolder?: string;
  maxKeptBytes?: number;
  /** Runs the downloads asked so far: after the reads asked at once are in (IPC calls arriving together). */
  schedule?: (run: () => void) => void;
  /** This process's id, and whether another is running: what tells a folder left over from one in use. */
  pid?: number;
  isRunning?: (pid: number) => boolean;
  /** Deletes the session's folder as the app quits; tests pass one that fails, as Windows may (a file held). */
  removeFolder?: (folder: string) => void;
  /** Deletes a download no one holds; tests pass one that takes its time. */
  deleteFile?: (file: string) => Promise<void>;
}

/** What a download reads: its file's path (for errors), size and hash where known, and its `cm cat` spec. */
type DownloadedFile = Pick<RevisionFile, 'path' | 'hash' | 'size'>;

/**
 * A revision named by its `cm cat` spec alone (a removed file's `serverpath:/a.txt#cs:2@game@local`), which no
 * workspace's disk holds by id: `readSpec`.
 */
export interface SpecRevision extends CatRevision {
  /** Its workspace path, for errors. */
  path: string;
  repository: string;
}

interface Waiting {
  /** Where the revision is read for: its `cm cat` runs where the place runs commands. */
  place: Place;
  file: DownloadedFile;
  /** What `cm cat` reads: its spec, in its repository. */
  cat: CatRevision;
  key: string;
  /** Its file's name in the session's folder: one per download, so one let go and its download again never meet. */
  target: string;
  resolve: (target: string) => void;
  reject: (error: unknown) => void;
}

export class RevisionDownloads {
  private readonly cm: Pick<CmClient, 'execute'>;
  private readonly copies: Pick<WorkspaceCopies, 'read' | 'has'>;
  private readonly sessionFolder: SessionFolder;
  private downloads = 0;
  /** The most bytes of downloads kept (`MAX_KEPT_BYTES`, a few in a test). */
  readonly maxKeptBytes: number;
  private readonly schedule: (run: () => void) => void;
  private readonly deleteFile: (file: string) => Promise<void>;
  /** Every deletion asked so far: what a release resolves with. */
  private deleting: Promise<void> = Promise.resolve();
  /** Who needs each download kept: one no one holds is deleted. */
  private readonly claims = new DownloadClaims();
  /** Downloaded files by revision, oldest first, with their sizes. */
  private readonly kept = new Map<string, { target: string; size: number }>();
  private keptBytes = 0;
  /** Why the fetch of a revision failed, until it is fetched again: its read fails at once, never downloading it alone. */
  private readonly failedFetches = new Map<string, unknown>();
  /** Downloads asked for or under way, by revision: a revision is downloaded once however many ask. */
  private readonly downloading = new Map<string, Promise<string>>();
  private waiting: Waiting[] = [];
  /** Reads still checking the disk: the reads asked at once go in one batch, so it waits for them. */
  private checking = 0;
  private scheduled = false;

  constructor({
    cm,
    copies = new WorkspaceCopies(),
    tempFolder,
    maxKeptBytes = MAX_KEPT_BYTES,
    schedule = (run) => void setImmediate(run),
    pid,
    isRunning,
    removeFolder,
    deleteFile = (file) => rm(file, { force: true }),
  }: RevisionDownloadsOptions) {
    this.deleteFile = deleteFile;
    this.sessionFolder = new SessionFolder({ prefix: FOLDER_PREFIX, tempFolder, pid, isRunning, removeFolder });
    this.cm = cm;
    this.copies = copies;
    this.maxKeptBytes = maxKeptBytes;
    this.schedule = schedule;
  }

  /**
   * The revision's bytes: the disk's file where it has them, else downloaded (once), if `mayDownload` says so (a
   * budget), and kept while `holder` holds it. Rejects when it can't be read.
   */
  async read(place: Place, file: RevisionFile, holder: DownloadHolder, mayDownload: () => boolean = () => true): Promise<Buffer> {
    return (await this.readFrom(place, file, holder, mayDownload)).bytes;
  }

  /**
   * The revision's bytes as `read` reads them, and whether the workspace's disk served them (`fromDisk`): what a
   * search counts against what the downloads keep is only what it downloaded (`FindInFilesOutcome.fitsInDownloads`).
   */
  async readFrom(place: Place, file: RevisionFile, holder: DownloadHolder, mayDownload: () => boolean = () => true): Promise<{ bytes: Buffer; fromDisk: boolean }> {
    const key = keyOf(file.revision);
    const fresh = !this.claims.holds(holder, key);
    const claimed = this.claim(holder, key);
    const read = await this.whileChecking(async (doneChecking) => {
      // Only a workspace has a disk holding revisions.
      const onDisk = place.kind === 'workspace' ? await this.copies.read(place.workspacePath, file) : null;
      if (onDisk) return this.unclaimServedByDisk(holder, key, fresh), { bytes: onDisk, fromDisk: true };
      return { bytes: await this.readDownloaded(place, file, catRevisionOf(file), key, mayDownload, doneChecking), fromDisk: false };
    });
    await claimed;
    return read;
  }

  /**
   * A revision named by its spec alone (`SpecRevision`): read from this session's downloads, else downloaded with the
   * others asked at once in one `cm cat`, and kept as any download, in the session's folder. Never from a workspace's
   * disk, which is told by revision ids. Rejects when it can't be read.
   */
  async readSpec(place: Place, revision: SpecRevision, holder: DownloadHolder): Promise<Buffer> {
    const file: DownloadedFile = { path: revision.path, hash: null, size: -1 };
    const cat = { spec: revision.spec, repository: revision.repository };
    const key = `spec\0${revision.spec}`;
    const claimed = this.claim(holder, key);
    const bytes = await this.whileChecking((doneChecking) => this.readDownloaded(place, file, cat, key, () => true, doneChecking));
    await claimed;
    return bytes;
  }

  /**
   * A revision's bytes from this session's downloads, else downloaded (once), if `mayDownload` says so. Its read
   * claimed it as it was asked, before anything was awaited: a holder that lets go later finds it among its claims, and
   * a download in flight that every holder let go of meanwhile is deleted once read.
   */
  private async readDownloaded(place: Place, file: DownloadedFile, cat: CatRevision, key: string, mayDownload: () => boolean, doneChecking: () => void): Promise<Buffer> {
    const bytes = await this.readKeptOrDownloaded(place, file, cat, key, mayDownload, doneChecking);
    await this.deleteUnclaimed([key]);
    return bytes;
  }

  private async readKeptOrDownloaded(place: Place, file: DownloadedFile, cat: CatRevision, key: string, mayDownload: () => boolean, doneChecking: () => void): Promise<Buffer> {
    const kept = this.kept.get(key);
    if (kept) {
      const bytes = await readFile(kept.target).catch(() => null);
      if (bytes) return this.touch(key, kept), bytes;
      void this.forget(key);
    }
    if (this.failedFetches.has(key)) throw this.failedFetches.get(key);
    if (!this.downloading.has(key) && !mayDownload()) throw new Error(`${file.path} is past what is downloaded for one lookup`);
    // Past what is read, known by its size: refused before downloading it for nothing.
    if (file.size > MAX_MODEL_BYTES) throw new Error(`${file.path} is too large to read`);
    const downloaded = this.download(place, file, cat, key);
    doneChecking();
    // A batch bigger than what is kept may let go of a download before its read reads it: it's downloaded again, while
    // someone holds it (one let go by all was deleted for that).
    return await readCapped(await downloaded).catch(async (error: unknown) => {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || !this.claims.isClaimed(key)) throw error;
      void this.forget(key);
      return readCapped(await this.download(place, file, cat, key));
    });
  }

  /**
   * Has the revision ready for a read to come, reading none of it: on the disk (checked as a read checks it), kept, or
   * downloaded now in one batch with the others asked at once. A reader that reads a few files at a time, to hold few
   * in memory (the Materials look's textures), asks for them all here first, so its reads never split the batch.
   * Fails as the read would, and its read then fails at once (until it is fetched again). Kept as any download: a
   * reader fetches at most half what is kept at a time (`MAX_DOWNLOADED_AHEAD_BYTES`), so one reader's is still there
   * when read; one let go of meanwhile (other downloads past the budget) is downloaded again by its read, alone. A
   * revision past what is read is left for the read to refuse.
   */
  async fetch(place: Place, file: RevisionFile, holder: DownloadHolder): Promise<void> {
    const key = keyOf(file.revision);
    this.failedFetches.delete(key);
    const fresh = !this.claims.holds(holder, key);
    const claimed = this.claim(holder, key);
    await this.whileChecking(async (doneChecking) => {
      if (place.kind === 'workspace' && (await this.copies.has(place.workspacePath, file))) return this.unclaimServedByDisk(holder, key, fresh);
      const kept = this.kept.get(key);
      if (kept) return this.touch(key, kept);
      if (file.size > MAX_MODEL_BYTES) return;
      const downloaded = this.download(place, file, catRevisionOf(file), key);
      doneChecking();
      await downloaded.then(
        () => this.deleteUnclaimed([key]),
        (error: unknown) => {
          if (this.failedFetches.size >= MAX_FAILED_FETCHES) this.failedFetches.clear();
          this.failedFetches.set(key, error);
          throw error;
        },
      );
    });
    await claimed;
  }

  /**
   * Lets go of every claim of the holders `test` picks (a page closed, a window gone, changes no longer pending), and
   * deletes the downloads no one holds any more. One still downloading is deleted once it lands and its reads read it.
   * Resolves once every file asked to be deleted so far is.
   */
  release(test: (holder: DownloadHolder) => boolean): Promise<void> {
    return this.letGoOf(this.claims.release(test));
  }

  /**
   * A read claims its revision as it's asked, before the disk is checked, so a release that comes meanwhile finds the
   * claim. One the disk served needs nothing kept: the claim it took goes (never one it held before).
   */
  private unclaimServedByDisk(holder: DownloadHolder, key: string, fresh: boolean): void {
    if (fresh) void this.deleteUnclaimed(this.claims.unclaim(holder, key));
  }

  /** A window's page or view `scope` ended: what it held goes, and nothing it asks for from now on is kept. */
  endScope(windowId: number, generation: number, scope: string): Promise<void> {
    return this.letGoOf(this.claims.endScope(windowId, generation, scope));
  }

  /** A window's page loaded again (Reload): what its earlier generations held goes, and nothing they ask for is kept. */
  startGeneration(windowId: number, generation: number): Promise<void> {
    return this.letGoOf(this.claims.startGeneration(windowId, generation));
  }

  /** A window closed: what it held goes, and nothing it asks for from now on is kept. */
  closeWindow(windowId: number): Promise<void> {
    return this.letGoOf(this.claims.closeWindow(windowId));
  }

  private claim(holder: DownloadHolder, key: string): Promise<void> {
    return this.deleteUnclaimed(this.claims.claim(holder, key));
  }

  /** Deletes the kept downloads among `keys` that no one holds; those still downloading are checked as they land. */
  private deleteUnclaimed(keys: readonly string[]): Promise<void> {
    const unclaimed = keys.filter((key) => !this.claims.isClaimed(key) && !this.downloading.has(key));
    // Forgotten at once, deleted in a while: what's resolved is these deletions alone; `deleting` keeps every one.
    const deleted = Promise.all(unclaimed.map((key) => this.forget(key, true))).then(() => undefined);
    this.deleting = Promise.all([this.deleting, deleted]).then(() => undefined);
    return deleted;
  }

  /** Lets go of what `unclaimed` names, resolving once every deletion asked so far is done: what a release answers. */
  private letGoOf(unclaimed: readonly string[]): Promise<void> {
    void this.deleteUnclaimed(unclaimed);
    return this.deleting;
  }

  /**
   * Runs a read's work as one still checking the disk (`checking`) until it says it's done (or ends): the downloads
   * asked meanwhile wait for it, so the reads asked at once go in one batch.
   */
  private async whileChecking<T>(work: (doneChecking: () => void) => Promise<T>): Promise<T> {
    this.checking++;
    let checked = false;
    const doneChecking = () => {
      if (checked) return;
      checked = true;
      this.checking--;
      this.downloadWhenAllChecked();
    };
    try {
      return await work(doneChecking);
    } finally {
      doneChecking();
    }
  }

  /**
   * Deletes the downloads folders a session left as it crashed or was killed: those whose process is gone. Another
   * app's running now (a development build beside the installed one) stays. This session's own is made once they're gone.
   */
  removeLeftOvers(): Promise<void> {
    return this.sessionFolder.removeLeftOvers();
  }

  /**
   * Deletes the session's downloads, at once: the app is quitting. A file Windows still holds (an antivirus, a `cm cat`
   * not done) leaves the folder for the next session (`removeLeftOvers`): quitting never fails for it.
   */
  dispose(): void {
    this.sessionFolder.dispose();
  }

  private download(place: Place, file: DownloadedFile, cat: CatRevision, key: string): Promise<string> {
    const under = this.downloading.get(key);
    if (under) return under;
    const target = `${fileNameOf(key)}-${++this.downloads}`;
    const started = new Promise<string>((resolve, reject) => this.waiting.push({ place, file, cat, key, target, resolve, reject })).finally(() => this.downloading.delete(key));
    this.downloading.set(key, started);
    this.downloadWhenAllChecked();
    return started;
  }

  /** Starts the downloads waiting once no read asked with them is still checking the disk. */
  private downloadWhenAllChecked(): void {
    if (this.scheduled || this.checking > 0 || this.waiting.length === 0) return;
    this.scheduled = true;
    this.schedule(() => {
      this.scheduled = false;
      if (this.checking === 0) void this.downloadWaiting();
    });
  }

  /** Downloads what is waiting, in batches of one `cm cat` each. */
  private async downloadWaiting(): Promise<void> {
    const waiting = this.waiting;
    this.waiting = [];
    let folder: string;
    try {
      folder = await this.sessionFolder.path();
    } catch (error) {
      return waiting.forEach((one) => one.reject(error));
    }
    await Promise.all(batchesOf(waiting, folder).map((batch) => this.downloadBatch(batch, folder)));
  }

  /**
   * One `cm cat` of the batch. `cm cat` writes every revision it found even when another failed: each is told on its
   * own. After a failure, a file is kept only when it is whole as far as the listing tells (its size, its hash): one
   * cut short by a dropped connection would serve a broken texture for the session. Those that can't be told (a diff's
   * side before, size and hash unknown) are downloaded again once, together (`retried`); failing again, they fail.
   */
  private async downloadBatch(batch: Waiting[], folder: string, retried = false): Promise<void> {
    const targets = batch.map((one) => join(folder, one.target));
    // The OS's cleaning (macOS's of folders idle for days, systemd-tmpfiles) may have taken the folder meanwhile.
    const failure = await mkdir(folder, { recursive: true })
      .then(() => this.cm.execute(catArgs(batch.map((one) => catReadOf(one, folder))), cmPlace(batch[0]!.place).options))
      .then(
        () => null,
        (error: unknown) => error,
      );
    const again: Waiting[] = [];
    await Promise.all(
      batch.map(async (one, i) => {
        const size = await stat(targets[i]!).then((stats) => stats.size, () => null);
        if (size === null) return one.reject(failure ?? new Error(`${one.file.path} wasn't downloaded`));
        const whole = failure === null || (await isWhole(one.file, targets[i]!, size));
        if (whole) return this.keep(one.key, { target: targets[i]!, size }), one.resolve(targets[i]!);
        await rm(targets[i]!, { force: true }).catch(() => undefined);
        if (!retried && !canTellWhole(one.file)) again.push({ ...one, target: `${one.target}-again` });
        else one.reject(failure);
      }),
    );
    if (again.length > 0) await this.downloadBatch(again, folder, true);
  }

  private keep(key: string, file: { target: string; size: number }): void {
    void this.forget(key);
    this.kept.set(key, file);
    this.keptBytes += file.size;
    for (const oldest of this.kept.keys()) {
      if (this.keptBytes <= this.maxKeptBytes || oldest === key) break;
      void this.forget(oldest, true);
    }
  }

  private touch(key: string, file: { target: string; size: number }): void {
    this.kept.delete(key);
    this.kept.set(key, file);
  }

  /** Forgets a download, deleting its file if asked: resolves once it's deleted. */
  private async forget(key: string, deleteFile = false): Promise<void> {
    const kept = this.kept.get(key);
    if (!kept) return;
    this.kept.delete(key);
    this.keptBytes -= kept.size;
    if (deleteFile) await this.deleteFile(kept.target).catch(() => undefined);
  }
}

/**
 * The waiting reads in batches of one `cm cat` each (`catBatchesOf`): one place each (`cm` runs where it runs
 * commands), within `MAX_BATCH_BYTES`, a revision of unknown size counting as `UNKNOWN_SIZE`.
 */
export function batchesOf<T extends { place: Place; cat: CatRevision; file: Pick<RevisionFile, 'size'>; target: string }>(waiting: readonly T[], folder: string): T[][] {
  const byPlace = new Map<string, T[]>();
  for (const one of waiting) {
    const reads = byPlace.get(placeId(one.place));
    if (reads) reads.push(one);
    else byPlace.set(placeId(one.place), [one]);
  }
  return [...byPlace.values()].flatMap((reads) => catBatchesOf(reads, (one) => catReadOf(one, folder), { maxBytes: MAX_BATCH_BYTES, unknownSize: UNKNOWN_SIZE }));
}

/** A waiting read as `cm cat` takes it: its revision, into its file in the session's folder. */
function catReadOf({ cat, file, target }: { cat: CatRevision; file: Pick<RevisionFile, 'size'>; target: string }, folder: string): CatRead {
  return { spec: cat.spec, repository: cat.repository, target: join(folder, target), size: file.size };
}

/** A revision by its id, as `cm cat` reads it: `revid:45@game@local`, in its repository. */
function catRevisionOf({ revision }: Pick<RevisionFile, 'revision'>): CatRevision {
  return { spec: spec.revision(revision), repository: revision.repository };
}

/** Whether a file written by a `cm cat` that failed is whole: its size and hash as listed, where known; else not. */
async function isWhole(file: DownloadedFile, target: string, size: number): Promise<boolean> {
  if (!canTellWhole(file) || (file.size >= 0 && size !== file.size)) return false;
  return file.hash === null || contentHashOf(await readFile(target)) === file.hash;
}

function canTellWhole(file: DownloadedFile): boolean {
  return file.size >= 0 || file.hash !== null;
}

function keyOf(revision: RevisionRef): string {
  return `${revision.revisionId}@${revision.repository}`;
}

/** A file name for a revision's download, from its id and repository: no separator, no `;`, one per revision. */
function fileNameOf(key: string): string {
  return createHash('sha1').update(key).digest('hex');
}

async function readCapped(target: string): Promise<Buffer> {
  const { size } = await stat(target);
  if (size > MAX_MODEL_BYTES) throw new Error(`${target} is too large to read`);
  return readFile(target);
}
