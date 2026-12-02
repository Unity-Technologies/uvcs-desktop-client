import { describe, expect, it } from 'vitest';
import type { GraphLabel } from '@shared/domain/branchExplorer';
import { isChipSelected, type LabelChip } from './labelPlacement';

const label = (name: string): GraphLabel => ({ name, changeset: 6, owner: 'jane@example.com', date: '', comment: '' });
const chip = (name: string, ...more: string[]): LabelChip => ({ label: label(name), more: more.map(label), text: name, top: 0 });

describe('isChipSelected', () => {
  it('is selected when its label is', () => {
    expect(isChipSelected(chip('v1'), new Set(['v1']))).toBe(true);
    expect(isChipSelected(chip('v1'), new Set(['v2']))).toBe(false);
    expect(isChipSelected(chip('v1'), new Set())).toBe(false);
  });

  it('is selected when it counts the selected label among those that did not fit, so a label found by a search still shows', () => {
    expect(isChipSelected(chip('v2', 'v3', 'v4'), new Set(['v4']))).toBe(true);
    expect(isChipSelected(chip('v2', 'v3', 'v4'), new Set(['v1']))).toBe(false);
  });
});
