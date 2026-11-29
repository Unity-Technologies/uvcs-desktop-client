import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('electron', async () => (await import('../window/testing/fakeElectron')).fakeElectron.module);

import { fakeElectron } from '../window/testing/fakeElectron';
import { runForCaller } from '../ipc/caller';
import { memorySettings } from '../settings/testing/memorySettings';
import type { ServiceContext } from './ServiceContext';
import { createWindowsService } from './windowsService';

beforeEach(() => fakeElectron.reset());

describe('pasteClipboard', () => {
  it('pastes into the window that asked, as Edit ▸ Paste does, and into no other', async () => {
    const asking = fakeElectron.newWindow();
    const other = fakeElectron.newWindow();
    const windows = createWindowsService({} as ServiceContext);
    await runForCaller(asking.webContents as never, () => windows.pasteClipboard());
    expect(asking.webContents.pastes).toBe(1);
    expect(other.webContents.pastes).toBe(0);
  });

  it('pastes the clipboard’s text alone when asked to match the style, as Edit ▸ Paste and Match Style does', async () => {
    const asking = fakeElectron.newWindow();
    const windows = createWindowsService({} as ServiceContext);
    await runForCaller(asking.webContents as never, () => windows.pasteClipboard({ plainText: true }));
    expect(asking.webContents.plainPastes).toBe(1);
    expect(asking.webContents.pastes).toBe(0);
  });

  it('pastes nowhere when asked from outside a window', async () => {
    const window = fakeElectron.newWindow();
    await expect(createWindowsService({} as ServiceContext).pasteClipboard()).rejects.toThrow('only be asked from a window');
    expect(window.webContents.pastes).toBe(0);
  });
});

describe('zoom', () => {
  it('zooms every window a step from the zoom of the window that asked, and keeps it for the next launch', async () => {
    const asking = fakeElectron.newWindow();
    const other = fakeElectron.newWindow();
    asking.webContents.zoomLevel = 1;
    const settings = memorySettings();
    const windows = createWindowsService({ settings } as unknown as ServiceContext);

    await runForCaller(asking.webContents as never, () => windows.zoom('in'));

    expect([asking.webContents.zoomLevel, other.webContents.zoomLevel]).toEqual([1.5, 1.5]);
    expect(settings.get().zoomLevel).toBe(1.5);
  });

  it('takes every window back to 100%', async () => {
    const asking = fakeElectron.newWindow();
    const other = fakeElectron.newWindow();
    asking.webContents.zoomLevel = 1;
    other.webContents.zoomLevel = 1;
    const settings = memorySettings({ zoomLevel: 1 });
    const windows = createWindowsService({ settings } as unknown as ServiceContext);

    await runForCaller(asking.webContents as never, () => windows.zoom('reset'));

    expect([asking.webContents.zoomLevel, other.webContents.zoomLevel]).toEqual([0, 0]);
    expect(settings.get().zoomLevel).toBe(0);
  });

  it('zooms nothing when asked from outside a window', async () => {
    const window = fakeElectron.newWindow();
    window.webContents.zoomLevel = 1;
    await expect(createWindowsService({ settings: memorySettings() } as unknown as ServiceContext).zoom('reset')).rejects.toThrow('only be asked from a window');
    expect(window.webContents.zoomLevel).toBe(1);
  });
});
