import { describe, expect, it } from 'vitest';
import { changesetSelectionMark } from './drawNodeSelection';

const LABELS_DRAWN = true;

describe('changesetSelectionMark', () => {
  it('marks a changeset selected as itself with the whole selection', () => {
    expect(changesetSelectionMark({ selectedChangesets: new Set([6]), labeledChangesets: new Set() }, 6, LABELS_DRAWN)).toBe('selected');
  });

  it("marks a selected label's changeset only as where the label is, so the label reads as what was picked", () => {
    expect(changesetSelectionMark({ selectedChangesets: new Set(), labeledChangesets: new Set([6]) }, 6, LABELS_DRAWN)).toBe('labeled');
  });

  it("marks a selected label's changeset with the whole selection while no label is drawn (zoomed out, labels hidden), so the selection still shows", () => {
    expect(changesetSelectionMark({ selectedChangesets: new Set(), labeledChangesets: new Set([6]) }, 6, !LABELS_DRAWN)).toBe('selected');
  });

  it('marks a changeset both selected and labeled as selected, and any other not at all', () => {
    expect(changesetSelectionMark({ selectedChangesets: new Set([6]), labeledChangesets: new Set([6]) }, 6, LABELS_DRAWN)).toBe('selected');
    expect(changesetSelectionMark({ selectedChangesets: new Set([6]), labeledChangesets: new Set([6]) }, 4, LABELS_DRAWN)).toBeNull();
  });
});
