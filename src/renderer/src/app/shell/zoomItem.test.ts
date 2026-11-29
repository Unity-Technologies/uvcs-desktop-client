import { describe, expect, it } from 'vitest';
import { zoomItem } from './zoomItem';

describe('zoomItem', () => {
  it('stays hidden at 100%, even when the factor is a hair off', () => {
    expect(zoomItem(1)).toBeUndefined();
    expect(zoomItem(1.001)).toBeUndefined();
  });

  it('shows the zoom as a rounded percentage', () => {
    expect(zoomItem(1.2)?.label).toBe('120%');
    expect(zoomItem(1.2 ** -0.5)?.label).toBe('91%');
  });

  it('offers the way back to 100%', () => {
    expect(zoomItem(1.2)).toEqual({ label: '120%', tip: 'Zoom back to 100%' });
  });
});
