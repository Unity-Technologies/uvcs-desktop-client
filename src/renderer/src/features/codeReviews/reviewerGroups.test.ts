import { describe, expect, it } from 'vitest';
import { filteredNow } from '../../testing/filteredNow';
import { isGroup, NO_GROUPS, reviewerFilterTexts, reviewerGroups, reviewerLabel, reviewerRef } from './reviewerGroups';

// As `cm listusers <server> --onlygroups` prints them, one per line: names may hold spaces.
const GROUPS = reviewerGroups(['Developers', 'Web Devs', 'qa-team']);

describe('reviewer groups', () => {
  it('tells a group from a user by the server’s groups, whatever the case cm wrote either in', () => {
    expect(isGroup({ name: 'developers' }, GROUPS)).toBe(true);
    expect(isGroup({ name: 'Web Devs' }, GROUPS)).toBe(true);
    expect(isGroup({ name: 'ana@acme.com' }, GROUPS)).toBe(false);
  });

  it('takes the type cm gave a reviewer of the review read alone over the server’s groups', () => {
    // A server that takes its system's group names lists none (`cm listusers --onlygroups` prints nothing).
    expect(isGroup({ name: 'staff', kind: 'group' }, NO_GROUPS)).toBe(true);
    expect(reviewerRef({ name: 'staff', kind: 'group' }, NO_GROUPS)).toEqual({ name: 'staff', kind: 'group' });
    expect(isGroup({ name: 'Developers', kind: 'user' }, GROUPS)).toBe(false);
  });

  it('names a group as cm takes it, in --groups, and anyone else as a user', () => {
    expect(reviewerRef({ name: 'Developers' }, GROUPS)).toEqual({ name: 'Developers', kind: 'group' });
    expect(reviewerRef({ name: 'ana@acme.com' }, GROUPS)).toEqual({ name: 'ana@acme.com', kind: 'user' });
  });

  it('reads a reviewer of no known type as a user where the server lists no groups', () => {
    expect(reviewerRef({ name: 'Developers' }, NO_GROUPS)).toEqual({ name: 'Developers', kind: 'user' });
  });

  it('shows a group by its own name, and a user by the name shown for them', () => {
    expect(reviewerLabel({ name: 'qa-team' }, GROUPS)).toBe('qa-team');
    expect(reviewerLabel({ name: 'staff', kind: 'group' }, NO_GROUPS)).toBe('staff');
    expect(reviewerLabel({ name: 'jane.doe@acme.com' }, GROUPS)).toBe('Jane Doe');
  });

  it('finds a group by its name, and a user by the name shown and as stored', () => {
    expect(reviewerFilterTexts('qa-team', GROUPS)).toEqual(['qa-team']);
    expect(reviewerFilterTexts('jane.doe@acme.com', GROUPS)).toEqual(['Jane Doe', 'jane.doe@acme.com']);
  });

  it("lets the reviewer picker's search find users and groups alike", () => {
    const offered = ['Web Devs', 'jane.doe@acme.com', 'bo@acme.com'];
    const found = (query: string) => filteredNow(offered, (name) => reviewerFilterTexts(name, GROUPS), { query });

    expect(found('web')).toEqual(['Web Devs']);
    expect(found('jane doe')).toEqual(['jane.doe@acme.com']);
    expect(found('acme')).toEqual(['jane.doe@acme.com', 'bo@acme.com']);
    expect(found(' ')).toBe(offered);
  });
});
