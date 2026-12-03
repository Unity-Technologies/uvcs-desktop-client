/**
 * The Linux AppImage's image, uncompressed: electron-builder's `afterPack` and `artifactBuildCompleted` hooks
 * (electron-builder.yml). Each launch mounts the AppImage's squashfs image afresh, and its runtime, one FUSE thread,
 * decompresses a whole 128 KB gzip block for each page of Electron's binary and libraries that the app touches: on a
 * Linux laptop the app took 1644 ms to show its window from the gzip AppImage, 547 ms from the same AppImage
 * uncompressed, and 486 ms extracted. The download grows from 132 MB to 335 MB.
 *
 * electron-builder (26.15) has no setting for it: its FUSE2 AppImage passes mksquashfs only `-comp xz` or `-comp gzip`
 * (`buildLegacyFuse2AppImage`), and with xz the same window took 10.8 s. zstd needs its static runtime
 * (`toolsets.appimage` 1.0.x; the FUSE2 runtime refuses it), which builds no uncompressed image either. So `afterPack`
 * hands electron-builder a copy of its own AppImage tools (`APPIMAGE_TOOLS_PATH`, which it reads when it builds the
 * AppImage, after packing) whose `mksquashfs` adds the options that leave the image uncompressed, and
 * `artifactBuildCompleted` fails the build if the AppImage came out compressed anyway. It lives in the config, like
 * windowsInstallerFilter.ts, so the release and a local `npm run dist` build the same image (docs/features/updates.md
 * "Linux AppImage").
 *
 * One file with no relative imports: electron-builder imports it under Node's own TypeScript support, which needs
 * explicit `.ts` extensions the type checker refuses. electron-builder takes the export named after each hook.
 */
import { chmodSync, closeSync, cpSync, openSync, readSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
// The library running this hook, so always there when it runs; the FUSE2 tools ("0.0.0") are what it builds with while
// electron-builder.yml names no `toolsets.appimage`.
import type { AfterPackContext, ArtifactCreated } from 'app-builder-lib';
import { getAppImageTools } from 'app-builder-lib/out/toolsets/linux.js';

/**
 * mksquashfs's options (squashfs-tools 4.3) that leave the inodes, data, fragments and extended attributes
 * uncompressed. electron-builder already passes `-no-fragments -no-xattrs`, so `-noF -noX` change nothing today; they
 * keep the image uncompressed if it ever stores either.
 */
export const UNCOMPRESSED_SQUASHFS_OPTIONS = ['-noI', '-noD', '-noF', '-noX'];

/** The name the staged tools give electron-builder's own mksquashfs, beside the script that runs it. */
export const COMPRESSING_MKSQUASHFS = 'mksquashfs-compressing';

/** Where in the build's output folder the tools are staged. */
export const STAGED_TOOLS_FOLDER = 'appimage-tools-uncompressed';

/** The `mksquashfs` electron-builder runs: its own, beside it, with the uncompressed options after its arguments. */
export function mksquashfsScript(): string {
  const options = UNCOMPRESSED_SQUASHFS_OPTIONS.join(' ');
  return `#!/bin/sh\nexec "$(dirname "$0")/${COMPRESSING_MKSQUASHFS}" "$@" ${options}\n`;
}

/**
 * Copies electron-builder's AppImage tools (`tools`, as `getAppImageTools` finds them) into `stageDir`, laid out the
 * same, with `mksquashfsScript` in place of the host's mksquashfs. The tools' folder is the runtimes' folder.
 */
export function stageUncompressedTools(tools: { mksquashfs: string; runtime: string }, stageDir: string): void {
  const toolsDir = dirname(tools.runtime);
  rmSync(stageDir, { recursive: true, force: true });
  cpSync(toolsDir, stageDir, { recursive: true });
  const stagedMksquashfs = join(stageDir, relative(toolsDir, tools.mksquashfs));
  renameSync(stagedMksquashfs, join(dirname(stagedMksquashfs), COMPRESSING_MKSQUASHFS));
  writeFileSync(stagedMksquashfs, mksquashfsScript());
  chmodSync(stagedMksquashfs, 0o755);
}

/** Points electron-builder at the staged tools when packing for Linux, once per run; no other OS's build changes. */
export async function useUncompressedAppImage(
  platformName: string,
  arch: AfterPackContext['arch'],
  outDir: string,
  env: NodeJS.ProcessEnv,
): Promise<void> {
  if (platformName !== 'linux') return;
  const stageDir = join(outDir, STAGED_TOOLS_FOLDER);
  // A second architecture's pack would otherwise find the staged tools and copy them onto themselves.
  if (env.APPIMAGE_TOOLS_PATH === stageDir) return;
  stageUncompressedTools(await getAppImageTools('0.0.0', arch), stageDir);
  env.APPIMAGE_TOOLS_PATH = stageDir;
}

/** The bytes of an ELF header that locate its section headers. */
const ELF_HEADER_SIZE = 64;

/**
 * Where an AppImage's squashfs image starts: right after its runtime, an ELF file whose section headers come last (as
 * `--appimage-offset` computes it). `header` is the file's first `ELF_HEADER_SIZE` bytes.
 */
export function squashfsOffset(header: Buffer): number {
  if (header.toString('latin1', 0, 4) !== '\x7fELF') throw new Error("The AppImage doesn't start with its runtime");
  if (header[4] === 2) {
    return Number(header.readBigUInt64LE(0x28)) + header.readUInt16LE(0x3a) * header.readUInt16LE(0x3c);
  }
  return header.readUInt32LE(0x20) + header.readUInt16LE(0x2e) * header.readUInt16LE(0x30);
}

/** squashfs 4.0's superblock: its magic, and the flags that say what mksquashfs left uncompressed. */
const SUPERBLOCK_SIZE = 96;
const SQUASHFS_MAGIC = 'hsqs';
const SUPERBLOCK_FLAGS_OFFSET = 24;
const UNCOMPRESSED_INODES = 0x1;
const UNCOMPRESSED_DATA = 0x2;

/**
 * What's wrong with an AppImage whose image starts with `superblock`, or nothing when its inodes and data are
 * uncompressed.
 */
export function appImageCompressionProblem(superblock: Buffer): string | undefined {
  if (superblock.toString('latin1', 0, 4) !== SQUASHFS_MAGIC) {
    return 'The AppImage holds no squashfs image after its runtime';
  }
  const flags = superblock.readUInt16LE(SUPERBLOCK_FLAGS_OFFSET);
  const compressed = [
    ...(flags & UNCOMPRESSED_INODES ? [] : ['inodes']),
    ...(flags & UNCOMPRESSED_DATA ? [] : ['data']),
  ];
  if (compressed.length === 0) return undefined;
  return `The AppImage's ${compressed.join(' and ')} are compressed`;
}

/** Reads `length` bytes of `file` from `position`. */
function readBytes(file: string, position: number, length: number): Buffer {
  const fd = openSync(file, 'r');
  try {
    const bytes = Buffer.alloc(length);
    readSync(fd, bytes, 0, length, position);
    return bytes;
  } finally {
    closeSync(fd);
  }
}

/** Throws when the AppImage at `file` holds a compressed image. */
export function checkUncompressedAppImage(file: string): void {
  const imageOffset = squashfsOffset(readBytes(file, 0, ELF_HEADER_SIZE));
  const problem = appImageCompressionProblem(readBytes(file, imageOffset, SUPERBLOCK_SIZE));
  if (problem) {
    throw new Error(
      `${problem} (${file}): electron-builder didn't build it with the tools afterPack staged ` +
        '(scripts/build/uncompressedAppImage.ts)',
    );
  }
}

export async function afterPack(context: AfterPackContext): Promise<void> {
  await useUncompressedAppImage(context.electronPlatformName, context.arch, context.outDir, process.env);
}

/**
 * Fails the build on a compressed AppImage: a change to electron-builder's AppImage tools or its arguments would
 * otherwise fall back to its own mksquashfs without a word. It runs after electron-builder's own handlers, so a
 * release has already queued the file's upload to its draft; the failed build keeps that draft from being published.
 */
export function artifactBuildCompleted(event: ArtifactCreated): void {
  if (event.file.endsWith('.AppImage')) checkUncompressedAppImage(event.file);
}
