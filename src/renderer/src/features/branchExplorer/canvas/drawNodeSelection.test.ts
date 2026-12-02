import { describe, expect, it } from 'vitest';
import { changesetSelectionMark } from './drawNodeSelection';

describe('changesetSelectionMark', () => {
  it('marks a changeset selected as itself with the whole selection', () => {
    expect(changesetSelectionMark({ selectedChangesets: new Set([6]), labeledChangesets: new Set() }, 6)).toBe('selected');
  });

  it("marks a selected label's changeset only as where the label is, so the label reads as what was picked", () => {
    expect(changesetSelectionMark({ selectedChangesets: new Set(), labeledChangesets: new Set([6]) }, 6)).toBe('labeled');
  });

  it('marks a changeset both selected and labeled as selected, and any other not at all', () => {
    expect(changesetSelectionMark({ selectedChangesets: new Set([6]), labeledChangesets: new Set([6]) }, 6)).toBe('selected');
    expect(changesetSelectionMark({ selectedChangesets: new Set([6]), labeledChangesets: new Set([6]) }, 4)).toBeNull();
  });
});
