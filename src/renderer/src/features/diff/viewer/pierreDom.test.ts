import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changedLineType, cutLineExpansion, editorHasFocusIn, typedOutsideCode, lineRowSelector, numberCellSelector, pageTextSelection, rowUnderPointer, sideLineRowSelector } from './pierreDom';

describe('pierreDom', () => {
  it('names a changed line by its type in Pierre’s rows', () => {
    expect(changedLineType({ side: 'additions' })).toBe('change-addition');
    expect(changedLineType({ side: 'deletions' })).toBe('change-deletion');
  });

  it('selects a changed line’s content row and its number cell', () => {
    expect(lineRowSelector({ side: 'deletions', lineNumber: 3 })).toBe('[data-line-type="change-deletion"][data-line="3"]');
    expect(numberCellSelector({ side: 'additions', lineNumber: 12 })).toBe('[data-line-type="change-addition"][data-column-number="12"]');
  });

  it('selects any line of a side, unchanged too: in its pane side by side, by the number it has there unified', () => {
    expect(sideLineRowSelector({ side: 'additions', lineNumber: 7 })).toBe(
      '[data-additions] [data-line="7"][data-line-type], [data-unified] [data-line="7"][data-line-type]:not([data-line-type="change-deletion"]), [data-file] [data-line="7"][data-line-type]',
    );
    // Unified, an unchanged line's row is numbered by the newer side, the older side's number beside it.
    expect(sideLineRowSelector({ side: 'deletions', lineNumber: 7 })).toBe(
      '[data-deletions] [data-line="7"][data-line-type], [data-unified] [data-line="7"][data-line-type][data-line-type="change-deletion"], [data-unified] [data-line-type^="context"][data-alt-line="7"]',
    );
  });
});

/**
 * Just enough of Pierre's shadow DOM to read a selection from: elements with attributes and children, text nodes, an
 * open shadow root with `getSelection`, and `document.createRange` measuring the text before a point in a row.
 */
class FakeNode {
  parentElement: FakeElement | null = null;
}

class FakeText extends FakeNode {
  constructor(readonly textContent: string) {
    super();
  }
}

class FakeElement extends FakeNode {
  readonly children: FakeNode[] = [];
  isContentEditable = false;
  shadowRoot: FakeShadowRoot | null = null;
  constructor(
    readonly tagName: string,
    private readonly attributes: Record<string, string> = {},
    children: (FakeNode | string)[] = [],
  ) {
    super();
    for (const child of children) this.append(typeof child === 'string' ? new FakeText(child) : child);
  }
  append(child: FakeNode): void {
    child.parentElement = this;
    this.children.push(child);
  }
  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }
  hasAttribute(name: string): boolean {
    return name in this.attributes;
  }
  /** Selectors of attributes alone, as the code asks for them: `[data-line]`, `[data-deletions], [data-additions]`. */
  closest(selector: string): FakeElement | null {
    const names = selector.split(',').map((part) => part.trim().slice(1, -1));
    for (let element: FakeElement | null = this; element; element = element.parentElement) if (names.some((name) => element!.hasAttribute(name))) return element;
    return null;
  }
  /** The text of its nodes, in order, as the DOM's. */
  get textContent(): string {
    return this.children.map((child) => (child instanceof FakeText || child instanceof FakeElement ? child.textContent : '')).join('');
  }
  /** A tag name, or one attribute (`[data-expand-line]`). */
  querySelector(selector: string): FakeElement | null {
    const attribute = selector.startsWith('[') ? selector.slice(1, -1) : null;
    for (const child of this.children) {
      if (!(child instanceof FakeElement)) continue;
      if (attribute === null ? child.tagName === selector : child.hasAttribute(attribute)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
  contains(node: FakeNode): boolean {
    for (let at: FakeNode | null = node; at; at = at.parentElement) if (at === this) return true;
    return false;
  }
}

class FakeShadowRoot extends FakeElement {
  activeElement: FakeElement | null = null;
  selection: Partial<Selection> | null = null;
  getSelection(): Partial<Selection> | null {
    return this.selection;
  }
}

/** The text of `element`'s nodes, in order, up to `node` at `offset` (a text's characters, an element's children). */
function textBefore(element: FakeElement, node: FakeNode, offset: number): { text: string; found: boolean } {
  let text = '';
  for (const [index, child] of element.children.entries()) {
    if (child === node && child instanceof FakeText) return { text: text + child.textContent.slice(0, offset), found: true };
    if (element === node && index === offset) return { text, found: true };
    if (child instanceof FakeText) text += child.textContent;
    else if (child instanceof FakeElement) {
      const inner = textBefore(child, node, offset);
      text += inner.text;
      if (inner.found) return { text, found: true };
    }
  }
  return { text, found: element === node };
}

function fakeRange() {
  let start: FakeElement | null = null;
  let end: { node: FakeNode; offset: number } | null = null;
  return {
    setStart: (node: FakeElement) => void (start = node),
    setEnd: (node: FakeNode, offset: number) => void (end = { node, offset }),
    toString: () => textBefore(start!, end!.node, end!.offset).text,
  };
}

/** A row of code as Pierre draws one: its line, its type, its text in token spans. */
const row = (line: number, type: string, ...tokens: string[]): FakeElement =>
  new FakeElement('DIV', { 'data-line': String(line), 'data-line-type': type }, tokens.map((token) => new FakeElement('SPAN', {}, [token])));

/** A diff in `container`: its shadow root holds `panes`, selected from `anchor` to `focus`. */
function diffWith(panes: FakeElement[], anchor: [FakeNode, number], focus: [FakeNode, number], text = 'selected') {
  const root = new FakeShadowRoot('#shadow-root', {}, panes);
  root.selection = { isCollapsed: false, anchorNode: anchor[0] as never, anchorOffset: anchor[1], focusNode: focus[0] as never, focusOffset: focus[1], toString: () => text };
  const host = new FakeElement('diffs-container');
  host.shadowRoot = root;
  return new FakeElement('DIV', {}, [host]) as unknown as Element;
}

/** The first text node of a row's `index`th token. */
const tokenText = (element: FakeElement, index: number): FakeText => (element.children[index] as FakeElement).children[0] as FakeText;

/** The `diffs-container` a test diff is in. */
const hostIn = (container: Element): FakeElement => (container as unknown as FakeElement).querySelector('diffs-container')!;

/**
 * Moves the shadow root's selection to the document, where a selection outside the shadow root is (a review comment's
 * text, the page around the diff): the shadow root then reports it as Chromium does, collapsed and with no nodes.
 */
function selectOutsideShadowRoot(host: FakeElement): void {
  const root = host.shadowRoot!;
  const selection = root.selection;
  root.selection = { isCollapsed: true, anchorNode: null, focusNode: null, toString: () => selection?.toString?.() ?? '' };
  vi.stubGlobal('document', { createRange: fakeRange, getSelection: () => selection });
}

describe('pageTextSelection', () => {
  beforeEach(() => {
    vi.stubGlobal('Element', FakeElement);
    vi.stubGlobal('document', { createRange: fakeRange });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads a selection on one side, side by side, as its lines and characters in that side's text", () => {
    const first = row(4, 'context', 'const ', 'a', ' = 1;');
    const second = row(5, 'change-addition', 'let ', 'b;');
    const additions = new FakeElement('DIV', { 'data-additions': '' }, [first, second]);
    const container = diffWith([new FakeElement('DIV', { 'data-deletions': '' }), additions], [tokenText(first, 1), 0], [tokenText(second, 1), 1]);
    expect(pageTextSelection(container)).toEqual({ text: 'selected', place: { side: 'additions', span: { start: { line: 3, character: 6 }, end: { line: 4, character: 5 } } } });
  });

  it('reads a removed row of a unified diff as the older side', () => {
    const removed = row(9, 'change-deletion', 'old();');
    const container = diffWith([new FakeElement('DIV', {}, [removed])], [tokenText(removed, 0), 1], [tokenText(removed, 0), 4]);
    expect(pageTextSelection(container)?.place).toEqual({ side: 'deletions', span: { start: { line: 8, character: 1 }, end: { line: 8, character: 4 } } });
  });

  it('keeps a selection dragged backwards as it was dragged, its focus before its anchor', () => {
    const line = row(2, 'context', 'abcdef');
    const container = diffWith([new FakeElement('DIV', { 'data-additions': '' }, [line])], [tokenText(line, 0), 5], [tokenText(line, 0), 1]);
    expect(pageTextSelection(container)?.place?.span).toEqual({ start: { line: 1, character: 5 }, end: { line: 1, character: 1 } });
  });

  it('has no place for a selection across both sides of a unified diff', () => {
    const removed = row(3, 'change-deletion', 'old');
    const added = row(3, 'change-addition', 'new');
    const container = diffWith([new FakeElement('DIV', {}, [removed, added])], [tokenText(removed, 0), 0], [tokenText(added, 0), 2], 'old\nne');
    expect(pageTextSelection(container)).toEqual({ text: 'old\nne', place: null });
  });

  it('has no place for a selection ending on a line number, which is no row of code', () => {
    const line = row(2, 'context', 'abc');
    const number = new FakeElement('DIV', { 'data-column-number': '3' }, ['3']);
    const container = diffWith([new FakeElement('DIV', { 'data-additions': '' }, [line, number])], [tokenText(line, 0), 1], [number.children[0]!, 1]);
    expect(pageTextSelection(container)?.place).toBeNull();
  });

  it('reads text selected in a review comment, which Pierre shows among its rows but the page holds outside its shadow root', () => {
    const comment = new FakeElement('P', {}, ['Rename the two folders']);
    const container = diffWith([new FakeElement('DIV', { 'data-additions': '' }, [row(2, 'context', 'abc')])], [comment.children[0]!, 0], [comment.children[0]!, 6], 'Rename');
    const host = hostIn(container);
    host.append(comment);
    selectOutsideShadowRoot(host);
    expect(pageTextSelection(container)).toEqual({ text: 'Rename', place: null });
  });

  it('is none for a click in a review comment that selects nothing', () => {
    const comment = new FakeElement('P', {}, ['Rename the two folders']);
    const container = diffWith([new FakeElement('DIV', { 'data-additions': '' }, [row(2, 'context', 'abc')])], [comment.children[0]!, 3], [comment.children[0]!, 3], '');
    const host = hostIn(container);
    host.append(comment);
    host.shadowRoot!.selection = { ...host.shadowRoot!.selection, isCollapsed: true };
    selectOutsideShadowRoot(host);
    expect(pageTextSelection(container)).toBeNull();
  });

  it('is none for text selected outside the diff', () => {
    const elsewhere = new FakeElement('P', {}, ['Branches']);
    const container = diffWith([new FakeElement('DIV', { 'data-additions': '' }, [row(2, 'context', 'abc')])], [elsewhere.children[0]!, 0], [elsewhere.children[0]!, 6], 'Branch');
    selectOutsideShadowRoot(hostIn(container));
    expect(pageTextSelection(container)).toBeNull();
  });

  it('is none when nothing is selected', () => {
    const line = row(2, 'context', 'abc');
    const container = diffWith([new FakeElement('DIV', { 'data-additions': '' }, [line])], [tokenText(line, 0), 1], [tokenText(line, 0), 1], '');
    expect(pageTextSelection(container)).toBeNull();
  });
});

describe('typedOutsideCode', () => {
  beforeEach(() => vi.stubGlobal('HTMLElement', FakeElement));
  afterEach(() => vi.unstubAllGlobals());

  it("is a field of the app's over the code: a review comment's text or input", () => {
    const comment = new FakeElement('DIV');
    comment.isContentEditable = true;
    expect(typedOutsideCode(comment as unknown as EventTarget)).toBe(true);
    expect(typedOutsideCode(new FakeElement('TEXTAREA') as unknown as EventTarget)).toBe(true);
    expect(typedOutsideCode(new FakeElement('INPUT') as unknown as EventTarget)).toBe(true);
  });

  it("is never Pierre's own content, whose keys come from its host, nor the diff itself", () => {
    expect(typedOutsideCode(new FakeElement('DIFFS-CONTAINER') as unknown as EventTarget)).toBe(false);
    expect(typedOutsideCode(new FakeElement('DIV') as unknown as EventTarget)).toBe(false);
    expect(typedOutsideCode(null)).toBe(false);
  });
});

describe('editorHasFocusIn', () => {
  beforeEach(() => vi.stubGlobal('HTMLElement', FakeElement));
  afterEach(() => vi.unstubAllGlobals());

  /** A diff whose shadow root has `focused` in focus. */
  function focusedIn(focused: FakeElement | null): Element {
    const root = new FakeShadowRoot('#shadow-root', {}, focused ? [focused] : []);
    root.activeElement = focused;
    const host = new FakeElement('diffs-container');
    host.shadowRoot = root;
    return new FakeElement('DIV', {}, [host]) as unknown as Element;
  }

  it("is the editor's text, typed into", () => {
    const content = new FakeElement('DIV');
    content.isContentEditable = true;
    expect(editorHasFocusIn(focusedIn(content))).toBe(true);
  });

  it('is nothing else in the diff, nor a diff without focus', () => {
    expect(editorHasFocusIn(focusedIn(new FakeElement('BUTTON')))).toBe(false);
    expect(editorHasFocusIn(focusedIn(null))).toBe(false);
  });
});

describe('rowUnderPointer', () => {
  beforeEach(() => vi.stubGlobal('HTMLElement', FakeElement));
  afterEach(() => vi.unstubAllGlobals());

  /** The composed path of an event from `target` up through its ancestors, its shadow root and that root's host. */
  function pathFrom(target: FakeElement, ...above: FakeElement[]): EventTarget[] {
    const path: FakeElement[] = [];
    for (let element: FakeElement | null = target; element; element = element.parentElement) path.push(element);
    return [...path, ...above] as unknown as EventTarget[];
  }

  it("is the line of the code's row under the pointer", () => {
    const line = row(12, 'change-addition', 'speed = 60;');
    new FakeElement('DIV', { 'data-additions': '' }, [line]);
    expect(rowUnderPointer(pathFrom(line.children[0] as FakeElement, new FakeElement('diffs-container')))).toEqual({ lineNumber: 12, lineType: 'change-addition', pane: 'additions' });
  });

  // A suggested change in a thread on the code is a diff of its own, in the code's annotation row: its rows are its
  // lines, not the code's, so the code's menu, hover and gutter button don't take them for the line under the pointer.
  it("is none over the rows of a diff shown in a comment on the code, which aren't the code's lines", () => {
    const suggested = row(1, 'change-deletion', 'speed = 30;');
    new FakeElement('DIV', {}, [suggested]);
    const nested = pathFrom(suggested.children[0] as FakeElement, new FakeElement('diffs-container'), new FakeElement('FIGURE'), new FakeElement('SLOT'), new FakeElement('DIV', { 'data-line-annotation': '0,1' }), new FakeElement('diffs-container'));
    expect(rowUnderPointer(nested)).toBeNull();
  });
});

describe('cutLineExpansion', () => {
  // A row as Pierre cuts a long read-only line (`LineCuts`): the start of its text in its token spans, then a button
  // holding an icon, which names the line on each side it shows whole.
  const cutRow = (shown: string, numbers: Record<string, string>) =>
    new FakeElement('div', { 'data-line': '5' }, [new FakeElement('span', {}, [shown]), new FakeElement('button', { 'data-expand-line': '', ...numbers }, [new FakeElement('svg')])]);

  it("names the line to show whole when a match ends past the cut, on each side Pierre's button names", () => {
    const row = cutRow('x'.repeat(1_000), { 'data-addition-line-number': '7', 'data-deletion-line-number': '5' });
    expect(cutLineExpansion(row as unknown as Element, 1_004)).toEqual({ additionLineNumber: 7, deletionLineNumber: 5 });
  });

  it('names one side for a changed line', () => {
    const row = cutRow('x'.repeat(1_000), { 'data-deletion-line-number': '5' });
    expect(cutLineExpansion(row as unknown as Element, 1_001)).toEqual({ additionLineNumber: undefined, deletionLineNumber: 5 });
  });

  it('names none for a match within what the cut row shows, nor for a row shown whole', () => {
    expect(cutLineExpansion(cutRow('x'.repeat(1_000), { 'data-addition-line-number': '7' }) as unknown as Element, 1_000)).toBeNull();
    const whole = new FakeElement('div', { 'data-line': '5' }, [new FakeElement('span', {}, ['x'.repeat(3_000)])]);
    expect(cutLineExpansion(whole as unknown as Element, 2_999)).toBeNull();
  });
});
