/**
 * The native workspace watcher's binary for the build being packed: electron-builder's `afterExtract` hook
 * (electron-builder.yml). Windows and macOS watch a workspace with `@parcel/watcher` (src/main/watch/native), whose
 * prebuilt binary comes in one package per platform and architecture. npm installs only the one of the machine it runs
 * on, while one run packs several (Windows x64 and arm64, on one Linux runner): this hook stages the binary of the
 * platform and architecture being packed into `out/native/<platform>-<arch>/`, from `node_modules` when installed, or
 * else downloaded as the lockfile pins it and checked against its integrity hash. electron-builder.yml then copies it
 * outside `app.asar` (`extraResources`), where the watcher process loads it (`parcelBindingPath`).
 *
 * One file with no relative imports: electron-builder imports it under Node's own TypeScript support, which needs
 * explicit `.ts` extensions the type checker refuses.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
// The library running this hook, so always there when it runs.
import { Arch, type AfterExtractContext } from 'app-builder-lib';

/** The platforms that watch with `@parcel/watcher`; Linux watches folder by folder (`FolderTreeWatch`). */
export const NATIVE_WATCHER_PLATFORMS = ['darwin', 'win32'];

/** Where the hook stages a build's binary, relative to the repository; electron-builder.yml copies it from there. */
export function stagedBinaryPath(platform: string, arch: string): string {
  return join('out', 'native', `${platform}-${arch}`, 'parcel-watcher.node');
}

export interface LockedPackage {
  name: string;
  version: string;
  resolved: string;
  integrity: string;
}

/** The binary package of a platform and architecture, as package-lock.json pins it. */
export function lockedBinaryPackage(lockfile: string, platform: string, arch: string): LockedPackage {
  const name = `@parcel/watcher-${platform}-${arch}`;
  const lock = JSON.parse(lockfile) as { packages: Record<string, Partial<LockedPackage> | undefined> };
  const entry = lock.packages[`node_modules/${name}`];
  if (!entry?.version || !entry.resolved || !entry.integrity) throw new Error(`package-lock.json doesn't pin ${name}`);
  return { name, version: entry.version, resolved: entry.resolved, integrity: entry.integrity };
}

/** Whether `content` has the hash an npm integrity string (`sha512-<base64>`) names. */
export function matchesIntegrity(content: Buffer, integrity: string): boolean {
  const [algorithm, expected] = integrity.split('-', 2);
  if (algorithm !== 'sha512' || !expected) return false;
  return createHash('sha512').update(content).digest('base64') === expected;
}

/** A file of a tar archive (a `.tgz` already unzipped), by its path inside it; npm packs a package under `package/`. */
export function fileInTar(tar: Buffer, wanted: string): Buffer {
  const BLOCK = 512;
  for (let offset = 0; offset + BLOCK <= tar.length; ) {
    const header = tar.subarray(offset, offset + BLOCK);
    const name = readTarString(header, 0, 100);
    if (name === '') break;
    const prefix = readTarString(header, 345, 155);
    const size = parseInt(readTarString(header, 124, 12) || '0', 8);
    const path = prefix ? `${prefix}/${name}` : name;
    const start = offset + BLOCK;
    if (path === wanted) return Buffer.from(tar.subarray(start, start + size));
    offset = start + Math.ceil(size / BLOCK) * BLOCK;
  }
  throw new Error(`${wanted} isn't in the archive`);
}

function readTarString(header: Buffer, start: number, length: number): string {
  const field = header.subarray(start, start + length);
  const end = field.indexOf(0);
  return field.subarray(0, end < 0 ? field.length : end).toString('utf8').trim();
}

/** The binary from the installed package when it's the locked version, else downloaded and checked. */
async function binaryOf(root: string, locked: LockedPackage): Promise<Buffer> {
  const installed = join(root, 'node_modules', ...locked.name.split('/'));
  if (existsSync(installed)) {
    const { version } = JSON.parse(readFileSync(join(installed, 'package.json'), 'utf8')) as { version: string };
    if (version === locked.version) return readFileSync(join(installed, 'watcher.node'));
  }
  const response = await fetch(locked.resolved);
  if (!response.ok) throw new Error(`Downloading ${locked.resolved} failed: ${response.status}`);
  const archive = Buffer.from(await response.arrayBuffer());
  if (!matchesIntegrity(archive, locked.integrity)) throw new Error(`${locked.resolved} doesn't match package-lock.json's integrity`);
  return fileInTar(gunzipSync(archive), 'package/watcher.node');
}

/** Stages the binary of `platform` and `arch` under `root` (the repository). */
export async function stageWatcherBinary(root: string, platform: string, arch: string): Promise<void> {
  if (!NATIVE_WATCHER_PLATFORMS.includes(platform)) return;
  const locked = lockedBinaryPackage(readFileSync(join(root, 'package-lock.json'), 'utf8'), platform, arch);
  const staged = join(root, stagedBinaryPath(platform, arch));
  mkdirSync(join(staged, '..'), { recursive: true });
  writeFileSync(staged, await binaryOf(root, locked));
}

export default async function afterExtract(context: AfterExtractContext): Promise<void> {
  await stageWatcherBinary(context.packager.projectDir, context.electronPlatformName, Arch[context.arch]);
}
