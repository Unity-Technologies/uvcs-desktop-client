import { describe, expect, it } from 'vitest';
import { filteredNow } from '../../testing/filteredNow';
import { memberCandidates, memberCandidateTexts } from './memberCandidates';

describe('memberCandidates', () => {
  const sources = { users: ['zoe@corp.com', 'ana@corp.com'], groups: ['Web Devs', 'Admins'], specials: true, listed: new Set(['Admins']) };

  it('offers the special entries, then groups, then users, by name, telling those already listed', () => {
    expect(memberCandidates(sources).map((candidate) => [candidate.label, candidate.member.kind, candidate.listed])).toEqual([
      ['Owner', 'user', false],
      ['All users', 'group', false],
      ['Admins', 'group', true],
      ['Web Devs', 'group', false],
      ['ana@corp.com', 'user', false],
      ['zoe@corp.com', 'user', false],
    ]);
  });

  it('finds them by the words typed, in any order', () => {
    const candidates = memberCandidates(sources);
    const matchingCandidates = (query: string) => filteredNow(candidates, memberCandidateTexts, { query });
    expect(matchingCandidates('devs web').map((candidate) => candidate.label)).toEqual(['Web Devs']);
    expect(matchingCandidates('all').map((candidate) => candidate.member.name)).toEqual(['ALL USERS']);
    expect(matchingCandidates('')).toBe(candidates);
  });

  it('leaves the special entries out where only a real user or group fits', () => {
    expect(memberCandidates({ ...sources, specials: false }).map((candidate) => candidate.label)).toEqual(['Admins', 'Web Devs', 'ana@corp.com', 'zoe@corp.com']);
  });
});
