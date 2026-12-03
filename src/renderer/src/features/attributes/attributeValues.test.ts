import { describe, expect, it } from 'vitest';
import { filteredNow } from '../../testing/filteredNow';
import {
  attributeEditorFor,
  attributesSectionOf,
  hasAttributesToShow,
  attributeTone,
  attributeValueKind,
  chipHover,
  chipText,
  defaultValuesIn,
  offeredSuggestions,
  outgrowsQuickField,
  suggestedValues,
  suggestionTexts,
  valueCounts,
} from './attributeValues';

describe('attributeValueKind', () => {
  it('shows short enumerable values as pills', () => {
    expect(attributeValueKind('RESOLVED')).toBe('pill');
    expect(attributeValueKind('in progress')).toBe('pill');
  });

  it('recognizes links, long texts and plain sentences', () => {
    expect(attributeValueKind('https://ci.example.com/build/42')).toBe('url');
    expect(attributeValueKind('## Fixes\n- Crash on start')).toBe('long');
    expect(attributeValueKind('x'.repeat(91))).toBe('long');
    expect(attributeValueKind('Waiting for the art team')).toBe('text');
    expect(attributeValueKind('  ')).toBe('empty');
  });
});

describe('chipText', () => {
  it('says what a chip shows: empty, a long text folded to a line, a link without its scheme, else the value', () => {
    expect(chipText('  ')).toBe('empty');
    expect(chipText('## Fixes\n- Crash on start')).toBe('Fixes — Crash on start');
    expect(chipText('https://ci.example.com/build/42')).toBe('ci.example.com/build/42');
    expect(chipText(' resolved ')).toBe('resolved');
  });

  it('reads a short value as Markdown does, its marks left out', () => {
    expect(chipText('**Blocked** by `cm` 1.2')).toBe('Blocked by cm 1.2');
    expect(chipText('*done*')).toBe('done');
  });

  it('keeps a short value Markdown would read as a block as written: a rule, a heading, a quote, a list item', () => {
    expect(chipText('---')).toBe('---');
    expect(chipText('***')).toBe('***');
    expect(chipText('#')).toBe('#');
    expect(chipText('>')).toBe('>');
    expect(chipText('- WIP')).toBe('- WIP');
    expect(chipText('1. Draft')).toBe('1. Draft');
    expect(chipHover({ name: 'status', value: '---' }, false)).toEqual({ kind: 'tip', text: 'status: ---' });
  });
});

describe('chipHover', () => {
  it('shows a short value as it reads, after its name', () => {
    expect(chipHover({ name: 'status', value: ' resolved ' }, false)).toEqual({ kind: 'tip', text: 'status: resolved' });
    expect(chipHover({ name: 'note', value: 'Waiting for **art**' }, false)).toEqual({ kind: 'tip', text: 'note: Waiting for art' });
    expect(chipHover({ name: 'status', value: '' }, false)).toEqual({ kind: 'tip', text: 'status: empty' });
  });

  it('shows a link whole', () => {
    expect(chipHover({ name: 'build', value: 'https://ci.example.com/build/42' }, false)).toEqual({ kind: 'tip', text: 'https://ci.example.com/build/42' });
  });

  it('shows a long text whole in a card, as Markdown, unless it is already open under the chips', () => {
    const releaseNotes = { name: 'releasenotes', value: '### New\n\n#### Restore deleted repositories\n\n```text\ncm repository undelete old\n```\n' };
    expect(chipHover(releaseNotes, false)).toEqual({ kind: 'card', markdown: '### New\n\n#### Restore deleted repositories\n\n```text\ncm repository undelete old\n```' });
    expect(chipHover(releaseNotes, true)).toEqual({ kind: 'none' });
  });
});

describe('attributeEditorFor', () => {
  it('opens a long text, Markdown most often, in the comment editor', () => {
    expect(attributeEditorFor('### New\r\n\r\n#### All platforms')).toBe('text');
    expect(attributeEditorFor('x'.repeat(91))).toBe('text');
  });

  it('opens a short value, an empty one or a link in the quick field, which offers the values used elsewhere', () => {
    expect(attributeEditorFor('resolved')).toBe('value');
    expect(attributeEditorFor('')).toBe('value');
    expect(attributeEditorFor('Waiting for the art team')).toBe('value');
    expect(attributeEditorFor('https://ci.example.com/build/42')).toBe('value');
  });
});

describe('outgrowsQuickField', () => {
  it('hands a draft to the comment editor once it holds a second line, typed with Shift+Enter or pasted', () => {
    expect(outgrowsQuickField('resolved\n')).toBe(true);
    expect(outgrowsQuickField('### New\r\n- Undelete')).toBe(true);
    expect(outgrowsQuickField('x'.repeat(200))).toBe(false);
  });
});

describe('attributeTone', () => {
  it('colors values by what they mean, whatever their case or separators', () => {
    expect(attributeTone('RESOLVED')).toBe('success');
    expect(attributeTone('ready')).toBe('success');
    expect(attributeTone('FAILED')).toBe('danger');
    expect(attributeTone('in_progress')).toBe('warning');
    expect(attributeTone('v2.1')).toBe('neutral');
  });
});

describe('defaultValuesIn', () => {
  it('reads the values listed on a default: line, quoted or not', () => {
    expect(defaultValuesIn('Task status\ndefault: open, resolved, "won\'t fix"')).toEqual(['open', 'resolved', "won't fix"]);
  });

  it('is empty without a default: line', () => {
    expect(defaultValuesIn('Build status of the branch')).toEqual([]);
  });
});

describe('suggestedValues', () => {
  it('puts the defaults first, then the most used short values, once each', () => {
    expect(suggestedValues(['open'], ['READY', 'FAILED', 'READY', 'open', 'line one\nline two', ' READY '])).toEqual(['open', 'READY', 'FAILED']);
  });
});

describe('the suggestions offered', () => {
  const suggestions = ['open', 'READY', 'Ready for QA'];
  const offered = (typed: string, draft = typed) => offeredSuggestions(filteredNow(suggestions, suggestionTexts, { query: typed }), draft);

  it('offers every suggestion until something is typed', () => {
    expect(offered('', 'open')).toEqual(['READY', 'Ready for QA']);
    expect(offered('')).toEqual(suggestions);
  });

  it('keeps the suggestions holding every word typed, in any case', () => {
    expect(offered('ready qa')).toEqual(['Ready for QA']);
    expect(offered('READY')).toEqual(['Ready for QA']);
  });

  it('leaves out the value the draft already holds', () => {
    expect(offered('open ')).toEqual([]);
  });
});

describe('valueCounts', () => {
  it('counts each short value once, most used first, leaving long texts out', () => {
    expect(valueCounts(['READY', 'FAILED', ' READY ', 'line one\nline two', '', 'READY'])).toEqual([
      { value: 'READY', count: 3 },
      { value: 'FAILED', count: 1 },
    ]);
  });
});

describe('hasAttributesToShow', () => {
  it('shows while the values are read, and with a value or a type to add', () => {
    expect(hasAttributesToShow(undefined, [])).toBe(true);
    expect(hasAttributesToShow([{ name: 'status', value: 'open' }], [])).toBe(true);
    expect(hasAttributesToShow([], [{ name: 'status' }])).toBe(true);
  });

  it('shows nothing with no value and no attribute type on the server', () => {
    expect(hasAttributesToShow([], [])).toBe(false);
  });
});

describe('attributesSectionOf', () => {
  const types = [{ name: 'status' }, { name: 'releasenotes' }];

  it('shows a placeholder while the values are read, with nothing to add yet', () => {
    expect(attributesSectionOf(undefined, types, null)).toEqual({ body: 'reading', addable: [] });
  });

  it('says there are none, offering every attribute, when the object has no value', () => {
    expect(attributesSectionOf([], types, null)).toEqual({ body: 'none', addable: ['status', 'releasenotes'] });
  });

  it('shows the chips, offering only the attributes the object has no value for', () => {
    expect(attributesSectionOf([{ name: 'status', value: 'RESOLVED' }], types, null)).toEqual({ body: 'chips', addable: ['releasenotes'] });
  });

  it('shows the chip of the attribute being added, and offers no other until it is saved or dropped', () => {
    expect(attributesSectionOf([], types, 'status')).toEqual({ body: 'chips', addable: [] });
  });

  it('shows a placeholder while neither the values nor the types are read', () => {
    expect(attributesSectionOf(undefined, undefined, null)).toEqual({ body: 'reading', addable: [] });
  });

  it('hides while the values are read on a server with no attribute type, so no section flashes and goes', () => {
    expect(attributesSectionOf(undefined, [], null)).toEqual({ body: 'hidden', addable: [] });
  });

  it('waits for the types to say whether an object with no value shows, and shows its values meanwhile, with no Add', () => {
    expect(attributesSectionOf([], undefined, null)).toEqual({ body: 'reading', addable: [] });
    expect(attributesSectionOf([{ name: 'status', value: 'RESOLVED' }], undefined, null)).toEqual({ body: 'chips', addable: [] });
  });

  it('hides with no value and no attribute type on the server', () => {
    expect(attributesSectionOf([], [], null)).toEqual({ body: 'hidden', addable: [] });
  });

  it('shows a value whose type is gone from the server, with nothing to add', () => {
    expect(attributesSectionOf([{ name: 'old', value: 'x' }], [], null)).toEqual({ body: 'chips', addable: [] });
  });
});
