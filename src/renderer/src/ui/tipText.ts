/**
 * The most rows a tooltip shows. A tooltip is read at a glance and never takes the pointer (`TooltipBubble`), so it
 * can't scroll: a longer text (a branch's whole comment) is cut and ends in "…", and the full text is read where it
 * is shown in full (a details panel).
 */
export const TIP_MAX_ROWS = 12;

/**
 * About how many characters fill one row of a tooltip: its 380 px minus padding, at the 12 px sans text
 * (`TooltipLayer.module.css`). An estimate for Latin text (a wider script fills a row with fewer), to count how many
 * rows a long line wraps to without laying it out.
 */
export const TIP_CHARS_PER_ROW = 56;

/**
 * A tooltip's text cut to the rows it may show (`TIP_MAX_ROWS`): whole lines while they fit, counting each by the rows
 * it wraps to, then as much of the next as is left, cut between words, ending in "…". A text that fits is kept as it is;
 * line ends at its end take no row, as the tooltip shows none for them (`white-space: pre-line`).
 */
export function trimTipText(text: string, maxRows = TIP_MAX_ROWS, charsPerRow = TIP_CHARS_PER_ROW): string {
  const lines = text.trimEnd().split(/\r?\n/);
  const kept: string[] = [];
  let rowsLeft = maxRows;
  for (const line of lines) {
    const rows = Math.max(1, Math.ceil(line.length / charsPerRow));
    if (rows <= rowsLeft) {
      kept.push(line);
      rowsLeft -= rows;
      continue;
    }
    if (rowsLeft > 0) kept.push(cutBetweenWords(line, rowsLeft * charsPerRow));
    return withEllipsis(kept.join('\n'));
  }
  return text;
}

/** The start of a line, at most `length` characters, ending at a space unless it is one word longer than that. */
function cutBetweenWords(line: string, length: number): string {
  const start = line.slice(0, length + 1);
  const lastSpace = start.lastIndexOf(' ');
  return lastSpace > 0 ? start.slice(0, lastSpace) : withoutHalfCharacter(line.slice(0, length));
}

/** A cut that ended between the two halves of a character (an emoji) leaves the first half out too. */
function withoutHalfCharacter(cut: string): string {
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/** The cut text ending in "…", without the spaces, blank lines and punctuation the cut left before it. */
function withEllipsis(cut: string): string {
  return `${cut.replace(/[\s.,;:]+$/, '')}…`;
}
