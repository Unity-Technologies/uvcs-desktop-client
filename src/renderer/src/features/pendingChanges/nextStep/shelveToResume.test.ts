import { describe, expect, it } from 'vitest';
import type { Shelve } from '@shared/domain/shelve';
import type { SwitchShelveRecord } from '@shared/domain/switchWithChanges';
import { shelveToResume } from './shelveToResume';

const NOW = Date.parse('2026-12-02T12:00:00Z');

const shelve = (id: number, parentChangeset: number, comment = `Shelve ${id}`): Shelve => ({
  id,
  comment,
  owner: 'me',
  date: '2026-12-01T12:00:00Z',
  parentChangeset,
  repository: 'game@local',
});

const leftBySwitch: SwitchShelveRecord = {
  workspaceGuid: 'w',
  shelveId: 7,
  repository: 'game@local',
  source: { spec: 'br:/main', name: '/main', objectRef: 'br:1' },
  target: { spec: 'br:/main/task', name: '/main/task' },
  mode: 'leave',
  createdAt: '2026-12-01T12:00:00Z',
  paths: ['a.txt'],
  changelists: [],
};

const options = { loadedChangeset: 51, dismissed: [], now: NOW };
const idOf = (shelves: Shelve[], records: SwitchShelveRecord[] = [], more = {}) => shelveToResume(shelves, records, { ...options, ...more })?.shelve.id;

describe('shelveToResume, the shelve Changes offers to apply', () => {
  it('offers the newest shelve made on the changeset the workspace has loaded, named by its comment', () => {
    expect(shelveToResume([shelve(9, 50), shelve(8, 51, 'Half-done login'), shelve(6, 51)], [], options)).toMatchObject({
      shelve: { id: 8 },
      title: 'Half-done login',
      detail: 'yesterday',
    });
  });

  it('offers none made on another changeset: it would need a merge to apply', () => {
    expect(idOf([shelve(9, 50), shelve(4, 12)])).toBeUndefined();
  });

  it('leaves changes a switch or an update put aside to "Welcome back"', () => {
    expect(idOf([shelve(7, 51), shelve(5, 51)], [leftBySwitch])).toBe(5);
    expect(idOf([shelve(7, 51, 'Automatic shelve created during switch operation (from br:3)')])).toBeUndefined();
  });

  it('keeps one this app shelved on purpose, which its record says was shelved', () => {
    expect(idOf([shelve(7, 51)], [{ ...leftBySwitch, reason: 'shelve' }])).toBe(7);
  });

  it('never offers a dismissed shelve again', () => {
    expect(idOf([shelve(8, 51), shelve(6, 51)], [], { dismissed: [8] })).toBe(6);
  });

  it('offers none where the workspace has no one changeset loaded', () => {
    expect(idOf([shelve(8, 51)], [], { loadedChangeset: null })).toBeUndefined();
  });
});
