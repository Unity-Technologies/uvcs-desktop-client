import { describe, expect, it } from 'vitest';
import type { AttributeType } from '@shared/domain/attribute';
import { filteredNow } from '../../testing/filteredNow';
import { attributeTypeFilterTexts } from './attributeTypeFilterTexts';

const type = (name: string, comment: string, owner: string): AttributeType => ({ id: name.length, name, comment, owner, date: '', repository: 'game@local' });

describe("the Attributes view's filter", () => {
  const types = [type('status', 'Where a task stands', 'ana.diaz@unity3d.com'), type('reviewed', 'Set once QA passes', 'bob')];
  const names = (query: string) => filteredNow(types, attributeTypeFilterTexts, { query }).map((shown) => shown.name);

  it('looks through the name, the comment and the creator as shown or stored', () => {
    expect(names('STATUS')).toEqual(['status']);
    expect(names('qa')).toEqual(['reviewed']);
    expect(names('Ana Diaz')).toEqual(['status']);
    expect(names('ana.diaz@unity3d')).toEqual(['status']);
  });

  it('needs every word, in any order, and keeps every attribute with none', () => {
    expect(names('task where')).toEqual(['status']);
    expect(names('task bob')).toEqual([]);
    expect(names('  ')).toEqual(['status', 'reviewed']);
  });
});
