import '../../testing/fakeWindow';
import { describe, expect, it } from 'vitest';
import { zoomItem } from './zoomItem';

describe('zoomItem', () => {
  it('stays hidden at 100%, even when the factor is a hair off', () => {
    expect(zoomItem(1, true)).toBeUndefined();
    expect(zoomItem(1.001, true)).toBeUndefined();
  });

  it('shows the zoom as a rounded percentage', () => {
    expect(zoomItem(1.2, true)?.label).toBe('120%');
    expect(zoomItem(1.2 ** -0.5, true)?.label).toBe('91%');
  });

  it('offers the way back to 100% and names Actual Size’s shortcut on macOS', () => {
    expect(zoomItem(1.2, true)).toEqual({ label: '120%', tip: 'Zoom back to 100%', sub: 'Actual Size, ⌘0' });
  });

  it('names Ctrl+0 on Windows and Linux', () => {
    expect(zoomItem(1.2, false)).toEqual({ label: '120%', tip: 'Zoom back to 100%', sub: 'Actual Size, Ctrl+0' });
  });
});
