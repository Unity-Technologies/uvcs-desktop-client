import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parcelBindingPath } from './parcelBindingPath';

const resourcesPath = join('/', 'Applications', 'App.app', 'Contents', 'Resources');
const resolvePackageFile = (request: string) => join('/', 'repo', 'node_modules', ...request.split('/'));

describe('parcelBindingPath', () => {
  it("is beside the packaged app's resources, outside app.asar", () => {
    expect(parcelBindingPath({ packaged: true, resourcesPath, platform: 'darwin', arch: 'arm64', resolvePackageFile })).toBe(join(resourcesPath, 'native', 'parcel-watcher.node'));
  });

  it("is the platform and architecture's own package while developing", () => {
    expect(parcelBindingPath({ packaged: false, resourcesPath, platform: 'win32', arch: 'arm64', resolvePackageFile })).toBe(
      join('/', 'repo', 'node_modules', '@parcel', 'watcher-win32-arm64', 'watcher.node'),
    );
  });
});
