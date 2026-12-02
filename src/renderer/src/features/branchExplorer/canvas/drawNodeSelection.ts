import type { DrawContext, GraphScene } from './drawContext';

/** The selection: a soft halo behind the changeset and an accent ring just outside its branch ring. */
const SELECTION_HALO = 8;
const SELECTION_RING = 4;
/** Around a selected label chip: a soft halo as wide as the changeset's is from its ring, and an accent border. */
const LABEL_HALO = 3;
const LABEL_BORDER_WIDTH = 1.5;

/**
 * How a changeset shows the selection: `selected`, the halo and the ring; `labeled`, the halo alone, where a selected
 * label stands, so the label reads as what was picked and its changeset as where it is; or not at all. While no label
 * is drawn (zoomed out, or labels hidden), a selected label's changeset is `selected`: it is all that can show it.
 */
export type ChangesetSelectionMark = 'selected' | 'labeled' | null;

export function changesetSelectionMark(
  { selectedChangesets, labeledChangesets }: Pick<GraphScene, 'selectedChangesets' | 'labeledChangesets'>,
  id: number,
  labelsDrawn: boolean,
): ChangesetSelectionMark {
  if (selectedChangesets.has(id)) return 'selected';
  if (!labeledChangesets.has(id)) return null;
  return labelsDrawn ? 'labeled' : 'selected';
}

/** The halo, drawn behind the changeset. */
export function drawSelectionHalo({ ctx, pen, scene }: DrawContext, x: number, y: number, radius: number): void {
  ctx.save();
  ctx.fillStyle = scene.palette.accentSoft;
  ctx.beginPath();
  pen.arc(x, y, radius + SELECTION_HALO, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** The ring, drawn over the changeset. */
export function drawSelectionRing({ ctx, pen, scene, detail }: DrawContext, x: number, y: number, radius: number): void {
  ctx.save();
  ctx.strokeStyle = scene.palette.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  pen.arc(x, y, radius + (detail.avatars ? SELECTION_RING + 1 : SELECTION_RING - 1), 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/** A selected label chip's halo, drawn behind the chip. */
export function drawLabelSelectionHalo({ ctx, pen, scene }: DrawContext, left: number, top: number, width: number, height: number, cornerRadius: number): void {
  ctx.save();
  ctx.fillStyle = scene.palette.accentSoft;
  ctx.beginPath();
  pen.roundRect(left - LABEL_HALO, top - LABEL_HALO, width + LABEL_HALO * 2, height + LABEL_HALO * 2, cornerRadius + LABEL_HALO);
  ctx.fill();
  ctx.restore();
}

/** A selected label chip's border, in the accent, drawn over the chip's own. */
export function drawLabelSelectionBorder({ ctx, pen, scene }: DrawContext, left: number, top: number, width: number, height: number, cornerRadius: number): void {
  ctx.save();
  ctx.strokeStyle = scene.palette.accent;
  ctx.globalAlpha = 1;
  ctx.lineWidth = LABEL_BORDER_WIDTH;
  ctx.beginPath();
  pen.roundRect(left, top, width, height, cornerRadius);
  ctx.stroke();
  ctx.restore();
}
