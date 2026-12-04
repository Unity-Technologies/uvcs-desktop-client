import { DiffHunksRenderer, DiffModel } from '@pierre/diffs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { installPierreLineComparison } from './pierreLineComparison';
import { installPierreSessionEndRefresh } from './pierreSessionEndRefresh';

/** A method of Pierre's the app wraps, as Pierre calls it. */
type Wrapped = Record<string, (...args: unknown[]) => unknown>;

const model = DiffModel.prototype as unknown as Wrapped;
const renderer = DiffHunksRenderer.prototype as unknown as Wrapped;
const spies = new Map<string, ReturnType<typeof vi.fn>>();

// Pierre adds arguments to the methods the app wraps (1.6 gave `renderDiffWithHighlighter` its `lazyLineAST`): a
// wrapper that names the ones it knew hands Pierre's own method undefined for the rest, and Pierre quietly does without
// them. Pierre's methods are spied on before the app wraps them, so each wrapper calls the spy. The spies stay: the
// wrappers hold them, and this file's module state (the prototypes, the installers' `installed` flags) is its own.
beforeAll(() => {
  spies.set('applyChange', vi.spyOn(model, 'applyChange').mockReturnValue({ changedLines: [], hunksChanged: false, removedLineIds: [], lineDelta: 0, regionsChanged: false, expandedHunks: new Map() }));
  spies.set('refreshHighlightedResult', vi.spyOn(renderer, 'refreshHighlightedResult').mockReturnValue(Promise.resolve()));
  installPierreLineComparison();
  installPierreSessionEndRefresh();
});

const diff = { isPartial: false, additionLines: [], deletionLines: [], hunks: [] };
const change = { changes: [], startLine: 0, endLine: 0, lineDelta: 0, lineCount: 1, changedLineRanges: [] };
const document = { lineCount: 1, getLineText: () => '', getText: () => '' };
// Each method as Pierre calls it, with one argument more than it takes today, and an object as the wrapper reads it.
const CALLS: { method: string; prototype: Wrapped; self: object; args: unknown[] }[] = [
  { method: 'applyChange', prototype: model, self: { diff }, args: [change, document, { parseDiffOptions: {} }, 'next'] },
  { method: 'refreshHighlightedResult', prototype: renderer, self: { diff }, args: ['next'] },
];

describe("Pierre's methods the app wraps", () => {
  it.each(CALLS)('hand $method every argument Pierre passes', async ({ method, prototype, self, args }) => {
    vi.useFakeTimers();
    try {
      const done = prototype[method]!.call(self, ...args);
      // `refreshHighlightedResult` runs a task later (`installPierreSessionEndRefresh`).
      await vi.runAllTimersAsync();
      await done;
    } finally {
      vi.useRealTimers();
    }
    expect(spies.get(method)?.mock.calls.at(-1)).toEqual(args);
  });
});
