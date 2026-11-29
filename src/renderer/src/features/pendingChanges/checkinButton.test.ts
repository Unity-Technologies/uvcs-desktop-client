import { describe, expect, it } from 'vitest';
import { canChangeCheckinMode, checkinButtonLabel, checkinButtonTipSub, checkinDisabledReason } from './checkinButton';

describe('checkinButtonLabel', () => {
  const base = { mode: 'checkin' as const, listedCount: 6, includedCount: 4, workingOn: { kind: 'branch' as const, name: '/main' }, uploadBytes: 1_150_000, merging: false, behindCount: 0, allReviewed: false, hiddenIncludedCount: 0 };

  const wordings = (label: ReturnType<typeof checkinButtonLabel>): string[] =>
    label.forms.map(({ action, size, target }) => [action, size && `(${size})`, target].filter(Boolean).join(' '));

  it('names no target off a branch: a changeset, a label or a shelve is not where a check-in goes', () => {
    for (const workingOn of [{ kind: 'label', name: 'v1.0' }, { kind: 'changeset', name: '42' }, { kind: 'shelve', name: '3' }] as const) {
      const label = checkinButtonLabel({ ...base, includedCount: 3, uploadBytes: 0, workingOn });
      expect(wordings(label)[0]).toBe('Check in 3 changes');
      expect(label.tip).toBe('Check in');
    }
  });

  it('names the count, the upload size and the branch, and keeps the size longest', () => {
    expect(wordings(checkinButtonLabel({ ...base, workingOn: { kind: 'branch', name: '/main/task' } }))).toEqual([
      'Check in 4 changes (1.1 MB) to task',
      'Check in 4 changes (1.1 MB)',
      'Check in 4 (1.1 MB)',
      'Check in 4',
    ]);
  });

  it('writes big counts with thousands separators, in every wording', () => {
    expect(wordings(checkinButtonLabel({ ...base, includedCount: 3008, uploadBytes: 0 }))).toEqual(['Check in 3,008 changes to main', 'Check in 3,008 changes', 'Check in 3,008']);
  });

  it('names a branch by its leaf, and the whole branch in the tooltip', () => {
    const label = checkinButtonLabel({ ...base, workingOn: { kind: 'branch', name: '/main/task1008874/task1008874d' } });
    expect(wordings(label)[0]).toBe('Check in 4 changes (1.1 MB) to task1008874d');
    expect(label.tip).toBe('Check in to /main/task1008874/task1008874d');
  });

  it('cuts a very long branch name in its middle, so the button can still name it', () => {
    const label = checkinButtonLabel({ ...base, workingOn: { kind: 'branch', name: '/main/ThisBranchNameHasOneLongSegmentWithNoSlashToBreakAtAsSomeTeamsNameBranchesAfterTheirWholeTicketTitle' } });
    expect(wordings(label)[0]).toBe('Check in 4 changes (1.1 MB) to ThisBranchNameHasOne…eirWholeTicketTitle');
  });

  it('leaves the size out when nothing is uploaded', () => {
    expect(wordings(checkinButtonLabel({ ...base, includedCount: 1, uploadBytes: 0 }))).toEqual(['Check in 1 change to main', 'Check in 1 change', 'Check in 1']);
  });

  it('says a few bytes as bytes', () => {
    expect(wordings(checkinButtonLabel({ ...base, uploadBytes: 194 }))[0]).toBe('Check in 4 changes (194 B) to main');
  });

  it('says there is nothing to check in', () => {
    expect(wordings(checkinButtonLabel({ ...base, includedCount: 0 }))).toEqual(['Nothing to check in']);
    expect(wordings(checkinButtonLabel({ ...base, listedCount: 0, includedCount: 0 }))).toEqual(['Nothing to check in']);
  });

  it('only names what it does until the changes are read', () => {
    expect(wordings(checkinButtonLabel({ ...base, listedCount: undefined, includedCount: 0 }))).toEqual(['Check in']);
    expect(wordings(checkinButtonLabel({ ...base, mode: 'shelve', listedCount: undefined, includedCount: 0 }))).toEqual(['Shelve']);
  });

  it('checks in a merge', () => {
    expect(wordings(checkinButtonLabel({ ...base, merging: true }))).toEqual(['Check in merge (1.1 MB) to main', 'Check in merge (1.1 MB)', 'Check in merge']);
  });

  it('updates first when the branch moved on', () => {
    const label = checkinButtonLabel({ ...base, includedCount: 3, behindCount: 1 });
    expect(wordings(label)).toEqual([
      'Update & check in 3 changes (1.1 MB) to main',
      'Update & check in 3 changes (1.1 MB)',
      'Update & check in 3 (1.1 MB)',
      'Update & check in 3',
    ]);
    expect(label.tip).toBe('Update, then check in to /main');
  });

  it('says the changes are reviewed once all of them are', () => {
    expect(wordings(checkinButtonLabel({ ...base, allReviewed: true }))).toEqual([
      'Check in reviewed changes (1.1 MB) to main',
      'Check in reviewed changes (1.1 MB)',
      'Check in 4 (1.1 MB)',
      'Check in 4',
    ]);
  });

  it('prefers updating first over the reviewed wording, and never updates for a merge', () => {
    expect(wordings(checkinButtonLabel({ ...base, uploadBytes: 0, behindCount: 2, allReviewed: true }))[0]).toBe('Update & check in 4 changes to main');
    expect(wordings(checkinButtonLabel({ ...base, uploadBytes: 0, behindCount: 2, merging: true }))[0]).toBe('Check in merge to main');
  });

  it('shelves without naming the branch', () => {
    expect(wordings(checkinButtonLabel({ ...base, mode: 'shelve' }))).toEqual(['Shelve 4 changes (1.1 MB)', 'Shelve 4 (1.1 MB)', 'Shelve 4']);
  });

  it('tells shelving, which undoes the changes, from keeping them', () => {
    expect(checkinButtonLabel({ ...base, mode: 'shelve' }).tip).toBe('Shelve, then undo the changes here');
    expect(checkinButtonLabel({ ...base, mode: 'shelve', keepShelved: true }).tip).toBe('Shelve a copy; the changes stay here');
  });
});

describe('checkinButtonLabel while the filter hides checked changes', () => {
  const base = { mode: 'checkin' as const, listedCount: 9, includedCount: 1, workingOn: { kind: 'branch' as const, name: '/main/task' }, uploadBytes: 0, merging: false, behindCount: 0, allReviewed: false, hiddenIncludedCount: 8 };

  const actions = (label: ReturnType<typeof checkinButtonLabel>): string[] => label.forms.map((form) => form.action);

  it('counts what goes in out of every checked change, in every wording', () => {
    expect(actions(checkinButtonLabel(base))).toEqual(['Check in 1 of 9 changes', 'Check in 1 of 9 changes', 'Check in 1 of 9']);
  });

  it('says what it leaves out, for the tooltip', () => {
    expect(checkinButtonLabel(base).hiddenNote).toBe('Leaves out 8 checked changes the filter hides');
    expect(checkinButtonLabel({ ...base, hiddenIncludedCount: 1 }).hiddenNote).toBe('Leaves out 1 checked change the filter hides');
  });

  it('counts out of every checked change when updating first and when shelving', () => {
    expect(actions(checkinButtonLabel({ ...base, behindCount: 2 }))[0]).toBe('Update & check in 1 of 9 changes');
    expect(actions(checkinButtonLabel({ ...base, mode: 'shelve' }))).toEqual(['Shelve 1 of 9 changes', 'Shelve 1 of 9']);
    expect(checkinButtonLabel({ ...base, mode: 'shelve' }).hiddenNote).toBe('Leaves out 8 checked changes the filter hides');
  });

  // Review mode's "Unreviewed" filter isn't one of these; the text and status filters can still hide checked changes.
  it('prefers the count over the reviewed wording, which would hide that some stay behind', () => {
    expect(actions(checkinButtonLabel({ ...base, allReviewed: true }))[0]).toBe('Check in 1 of 9 changes');
  });

  it('keeps naming a merge, and still says what the filter leaves out', () => {
    const label = checkinButtonLabel({ ...base, merging: true });
    expect(actions(label)).toEqual(['Check in merge', 'Check in merge']);
    expect(label.hiddenNote).toBe('Leaves out 8 checked changes the filter hides');
  });

  it('says nothing more when the filter hides no checked change, or every one of them', () => {
    expect(checkinButtonLabel({ ...base, hiddenIncludedCount: 0 }).hiddenNote).toBeNull();
    expect(actions(checkinButtonLabel({ ...base, hiddenIncludedCount: 0 }))[0]).toBe('Check in 1 change');
    expect(checkinButtonLabel({ ...base, includedCount: 0 }).hiddenNote).toBeNull();
    expect(checkinButtonLabel({ ...base, listedCount: undefined, includedCount: 0 }).hiddenNote).toBeNull();
  });
});

describe('checkinButtonTipSub', () => {
  it('puts what the filter leaves out above what the check-in uploads', () => {
    expect(checkinButtonTipSub('Leaves out 8 checked changes the filter hides', 'Uploads 1.1 MB: 1 edited file')).toBe('Leaves out 8 checked changes the filter hides\nUploads 1.1 MB: 1 edited file');
    expect(checkinButtonTipSub(null, 'Uploads 1.1 MB: 1 edited file')).toBe('Uploads 1.1 MB: 1 edited file');
    expect(checkinButtonTipSub('Leaves out 8 checked changes the filter hides', null)).toBe('Leaves out 8 checked changes the filter hides');
    expect(checkinButtonTipSub(null, null)).toBeUndefined();
  });
});

describe('checkinDisabledReason', () => {
  it('asks to select changes when none are checked', () => {
    expect(checkinDisabledReason('checkin', 0, 0, 3, 0)).toBe('Select changes to check in');
    expect(checkinDisabledReason('shelve', 0, 0, 3, 0)).toBe('Select changes to shelve');
    expect(checkinDisabledReason('checkin', 2, 2, 3, 0)).toBeNull();
  });

  it('says why a shelve of only private files is not possible', () => {
    expect(checkinDisabledReason('shelve', 0, 3, 3, 0)).toBe("Private files and links can't be shelved");
    expect(checkinDisabledReason('shelve', 1, 3, 3, 0)).toBeNull();
  });

  // Filtered by Changed while only private files are checked: the user did select changes.
  it('says the filter hides the checked changes when it shows none of them', () => {
    expect(checkinDisabledReason('checkin', 0, 0, 3, 2)).toBe('The filter hides every checked change');
    expect(checkinDisabledReason('shelve', 0, 0, 3, 2)).toBe('The filter hides every checked change');
    expect(checkinDisabledReason('checkin', 1, 1, 3, 2)).toBeNull();
  });

  it('says nothing is pending, or that the changes are still being read', () => {
    expect(checkinDisabledReason('checkin', 0, 0, 0, 0)).toBe('No pending changes');
    expect(checkinDisabledReason('shelve', 0, 0, 0, 0)).toBe('No pending changes');
    expect(checkinDisabledReason('checkin', 0, 0, undefined, 0)).toBe('Reading the pending changes');
  });
});

describe('canChangeCheckinMode', () => {
  it('is disabled with the button while nothing is pending or the changes are being read', () => {
    expect(canChangeCheckinMode(0, false)).toBe(false);
    expect(canChangeCheckinMode(undefined, false)).toBe(false);
  });

  it('stays usable with changes, even none checked, so a shelve can go back to checking in', () => {
    expect(canChangeCheckinMode(3, false)).toBe(true);
  });

  it('waits while a check-in or shelve runs', () => {
    expect(canChangeCheckinMode(3, true)).toBe(false);
  });
});
