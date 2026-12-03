/**
 * The Linux AppImage's image, uncompressed: electron-builder's `afterPack` hook (electron-builder.yml). Each launch
 * mounts the AppImage's squashfs image afresh, and its runtime, one FUSE thread, decompresses a whole 128 KB gzip block
 * for each page of Electron's binary and libraries that the app touches: on a Linux laptop the app took 1644 ms to show
 * its window from the shipped (gzip) AppImage, 547 ms from the same AppImage uncompressed, and 486 ms extracted. The
 * download grows from about 130 MB to about 330 MB.
 *
 * electron-builder (26.15) has no setting for it: its FUSE2 AppImage passes mksquashfs only `-comp xz` or `-comp gzip`
 * (`buildLegacyFuse2AppImage`), and with xz the same window took 10.8 s. zstd needs its static runtime
 * (`toolsets.appimage` 1.0.x; the FUSE2 runtime refuses it), which builds no uncompressed image either. So this hook hands electron-builder
 * a copy of its own AppImage tools (`APPIMAGE_TOOLS_PATH`, which it reads when it builds the AppImage, after packing)
 * whose `mksquashfs` adds the options that leave every part of the image uncompressed. It lives in the config, like
 * windowsInstallerFilter.ts, so the release and a local `npm run dist` build the same image (docs/features/updates.md
 * "Linux AppImage").
 *
 * One file with no relative imports: electron-builder imports it under Node's own TypeScript support, which needs
 * explicit `.ts` extensions the type checker refuses.
 */
import { chmodSync, cpSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
// The library running this hook, so always there when it runs; the FUSE2 tools ("0.0.0") are what it builds with while
// electron-builder.yml names no `toolsets.appimage`.
import type { AfterPackContext } from 'app-builder-lib';
import { getAppImageTools } from 'app-builder-lib/out/toolsets/linux.js';

/** mksquashfs's options (squashfs-tools 4.3) that leave the inodes, data, fragments and extended attributes uncompressed. */
export const UNCOMPRESSED_SQUASHFS_OPTIONS = ['-noI', '-noD', '-noF', '-noX'];

/** The name the staged tools give electron-builder's own mksquashfs, beside the script that runs it. */
export const COMPRESSING_MKSQUASHFS = 'mksquashfs-compressing';

/** Where in the build's output folder the tools are staged. */
export const STAGED_TOOLS_FOLDER = 'appimage-tools-uncompressed';

/** The `mksquashfs` electron-builder runs: its own, beside it, with the uncompressed options after its arguments. */
export function mksquashfsScript(): string {
  return `#!/bin/sh\nexec "$(dirname "$0")/${COMPRESSING_MKSQUASHFS}" "$@" ${UNCOMPRESSED_SQUASHFS_OPTIONS.join(' ')}\n`;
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
export async function useUncompressedAppImage(platformName: string, arch: AfterPackContext['arch'], outDir: string,
  env: NodeJS.ProcessEnv): Promise<void> {
  if (platformName !== 'linux') return;
  const stageDir = join(outDir, STAGED_TOOLS_FOLDER);
  // A second architecture's pack would otherwise find the staged tools and copy them onto themselves.
  if (env.APPIMAGE_TOOLS_PATH === stageDir) return;
  stageUncompressedTools(await getAppImageTools('0.0.0', arch), stageDir);
  env.APPIMAGE_TOOLS_PATH = stageDir;
}

export default async function afterPack(context: AfterPackContext): Promise<void> {
  await useUncompressedAppImage(context.electronPlatformName, context.arch, context.outDir, process.env);
}
