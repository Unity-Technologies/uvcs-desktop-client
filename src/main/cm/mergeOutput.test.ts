import { describe, expect, it } from 'vitest';
import { createdChangesetOf, destinationMovedIn, MERGE_FIELD_SEPARATOR, mergeOutcomeRecordOf, mergePlanOf } from './mergeOutput';
import { formatOutput, recordsIn } from './testing/cmOutput';

/**
 * Real `cm merge --machinereadable --printcontributors` records, written with `|` for readability, as the preview
 * prints them (`MERGE_PREVIEW_RECORD_ARGS`).
 */
function output(...lines: string[]): string {
  return formatOutput(...lines.map((line) => line.split('|')));
}

/** The plan of a preview, its records read as they arrive. */
const parseMergePlan = (preview: string) => mergePlanOf(recordsIn(preview));

/** The records a merge run keeps of the lines it prints (`mergeOutcomeRecordOf`). */
const outcomeOf = (...lines: string[]): string[][] => lines.flatMap((line) => {
  const record = mergeOutcomeRecordOf(line.split('|').join(MERGE_FIELD_SEPARATOR));
  return record ? [record] : [];
});

const PREVIEW = output(
  'CONTRIBUTOR|SRC|3|cs:3@sandbox-merge@local|/main/task',
  'CONTRIBUTOR|DST|4|cs:4@sandbox-merge@local|/main',
  'CONTRIBUTOR|BASE|1|cs:1@sandbox-merge@local|/main',
  'DIR_CONFLICT|DIV_MV|Divergent move conflict|An item was moved on source and destination to two different locations.|Moved from /src/div.txt to /src/div-src.txt|Moved from /src/div.txt to /src/div-dst.txt|26|False|MV|/src/div.txt|/src/div-src.txt|MV|/src/div.txt|/src/div-dst.txt',
  'DIR_CONFLICT|EVIL|Evil twin conflict|An item has been added on the source and on the destination with the same name, and they are different items.|Added /src/twin.txt|Added /src/twin.txt|45|False|ADD|/src/twin.txt|ADD|/src/twin.txt',
  'DIR_CONFLICT|RM_MV|Delete/Move conflict|An item has been deleted on the source and it was moved on the destination.|Deleted /src/md.txt|Moved from /src/md.txt to /src/md-moved.txt|28|False|RM|/src/md.txt|MV|/src/md.txt|/src/md-moved.txt',
  'DIR_CONFLICT|CHG_RM|Change/Delete conflict|An item has been modified on the source, and the destination has deleted the item or its parent|Modified /src/cd.txt|Deleted /src/cd.txt|29|False|CHG|/src/cd.txt|RM|/src/cd.txt',
  'FILE_SRC|/src/clean.txt|1|2|31',
  'APPLY|ADD|/docs/extra.md',
  'APPLY|MV|/old/name.txt|/new/name.txt',
  'APPLY|RM|/gone.txt',
  'FILE_CONFLICT|/data.bin|1|2|4|21',
  'FILE_CONFLICT|/src/conflict.txt|1|2|4|30',
  'RM_RM_WARN|/src|/src/cd.txt',
  'DIS_OP_WARN|CHG|/src/auto.txt',
  'PATH_CONFLICT_WARN|/src/a.txt|/src/a-renamed.txt',
);

describe('parseMergePlan', () => {
  const plan = parseMergePlan(PREVIEW);

  it('reads the three contributors', () => {
    expect(plan.status).toBe('ready');
    expect(plan.contributors).toEqual({
      source: { changesetId: 3, branch: '/main/task' },
      destination: { changesetId: 4, branch: '/main' },
      base: { changesetId: 1, branch: '/main' },
    });
  });

  it('reads file conflicts with the changesets of each contributor', () => {
    expect(plan.fileConflicts).toEqual([
      { path: '/data.bin', baseChangeset: 1, sourceChangeset: 2, destinationChangeset: 4, itemId: 21 },
      { path: '/src/conflict.txt', baseChangeset: 1, sourceChangeset: 2, destinationChangeset: 4, itemId: 30 },
    ]);
  });

  it('reads the changes that apply cleanly, including moves, by path', () => {
    expect(plan.changes).toEqual([
      { kind: 'added', path: '/docs/extra.md' },
      { kind: 'deleted', path: '/gone.txt' },
      { kind: 'moved', path: '/new/name.txt', oldPath: '/old/name.txt' },
      { kind: 'changed', path: '/src/clean.txt' },
    ]);
  });

  it('lists conflicting files by path, whatever order cm prints them in', () => {
    const shuffled = parseMergePlan(output('FILE_CONFLICT|/src/b/Component08.tsx|1|2|4|21', 'FILE_CONFLICT|/src/app.ts|1|2|4|22', 'FILE_CONFLICT|/src/b/Component01.tsx|1|2|4|23'));
    expect(shuffled.fileConflicts.map((conflict) => conflict.path)).toEqual(['/src/app.ts', '/src/b/Component01.tsx', '/src/b/Component08.tsx']);
  });

  it('lists files in the order of every list of files: folder by folder, numbers as people read them', () => {
    const paths = ['/a-b.txt', '/a/c.txt', '/file10.txt', '/file2.txt'];
    const plan = parseMergePlan(output(...paths.map((path, index) => `FILE_CONFLICT|${path}|1|2|4|${index}`)));
    expect(plan.fileConflicts.map((conflict) => conflict.path)).toEqual(['/a/c.txt', '/a-b.txt', '/file2.txt', '/file10.txt']);
  });

  it("names directory conflicts in plain words, not cm's names for them (\"Evil twin conflict\")", () => {
    expect(plan.directoryConflicts.map((conflict) => conflict.title)).toEqual([
      'Moved to different places on each side',
      'Added on both sides with the same name',
      'Deleted on one side, moved on the other',
      'Changed on one side, deleted on the other',
    ]);
    expect(plan.directoryConflicts[1]!.explanation).toBe('Each side added a different item here. Keep one, or both under different names.');
  });

  it('reads both sides of directory conflicts, with old and new paths for moves', () => {
    expect(plan.directoryConflicts.map((conflict) => conflict.type)).toEqual(['divergentMove', 'evilTwin', 'deleteMove', 'changeDelete']);
    expect(plan.directoryConflicts[0]).toMatchObject({
      itemId: 26,
      isDirectory: false,
      source: { operation: 'moved', oldPath: '/src/div.txt', path: '/src/div-src.txt', description: 'Moved from /src/div.txt to /src/div-src.txt' },
      destination: { operation: 'moved', oldPath: '/src/div.txt', path: '/src/div-dst.txt' },
    });
    expect(plan.directoryConflicts[2]).toMatchObject({
      source: { operation: 'deleted', path: '/src/md.txt' },
      destination: { operation: 'moved', path: '/src/md-moved.txt' },
    });
  });

  it('reads where each side of an xlink conflict points the xlink, in plain words', () => {
    const xlinked = parseMergePlan(
      output(
        'DIR_CONFLICT|XLINK|Xlink conflict|A Xlink has been changed on source and destination.|Changed Xlink to: xlink:Shaders:/@2@xlink-conflicts-shaders@local|Changed Xlink to: xlink:Shaders:/@3@xlink-conflicts-shaders@local|8f51a15c-9207-4d94-aaa1-3d83aa54d7b9|True|CHG|/Packages/Shaders|CHG|/Packages/Shaders',
      ),
    );
    expect(xlinked.directoryConflicts[0]).toMatchObject({
      type: 'xlink',
      title: 'Xlink changed on both sides',
      isDirectory: true,
      source: { operation: 'changed', path: '/Packages/Shaders', xlink: { repository: 'xlink-conflicts-shaders@local', folder: '/', changeset: 2 } },
      destination: { operation: 'changed', path: '/Packages/Shaders', xlink: { repository: 'xlink-conflicts-shaders@local', folder: '/', changeset: 3 } },
    });
  });

  it("keeps cm's words for a kind of directory conflict it doesn't know", () => {
    const unknown = parseMergePlan(output('DIR_CONFLICT|NEW_KIND|New conflict|Something new.|Did this|Did that|7|False|CHG|/a.txt|CHG|/a.txt'));
    expect(unknown.directoryConflicts[0]).toMatchObject({ title: 'New conflict', explanation: 'Something new.' });
    expect(unknown.directoryConflicts[0]!.source.xlink).toBeUndefined();
  });

  it('only warns about what needs attention', () => {
    expect(plan.warnings).toEqual(['/src/a.txt will be renamed to /src/a-renamed.txt to avoid a name clash.']);
  });

  it('recognizes merges that are already done', () => {
    const done = parseMergePlan(output('STATUS|ALREADY_CONNECTED|No merges detected', 'CONTRIBUTOR|SRC|1|cs:1@r@s|/main', 'CONTRIBUTOR|DST|4|cs:4@r@s|/main'));
    expect(done.status).toBe('alreadyMerged');
    expect(done.contributors?.base).toBeUndefined();
  });

  it('keeps only the records of a merge run that tell how it ended, not its progress', () => {
    const outcome = outcomeOf(
      'DO_MERGE|/private/tmp/w/src/a.txt',
      'Some plain text line',
      'DIR_CONFLICT|EVIL|Evil twin conflict|Added twice.|Added /src/twin.txt|Added /src/twin.txt|45|False|ADD|/src/twin.txt|ADD|/src/twin.txt',
      "CHANGESET|cs:7@/main/t3@sandbox-merge@local (mount:'/')",
    );
    expect(outcome.map(([record]) => record)).toEqual(['DIR_CONFLICT', 'CHANGESET']);
    expect(mergePlanOf(outcome).directoryConflicts).toHaveLength(1);
  });
});

describe('createdChangesetOf', () => {
  it('reads the changeset created by a merge into a server branch', () => {
    expect(createdChangesetOf(outcomeOf("CHANGESET|cs:7@/main/t3@sandbox-merge@local (mount:'/')"))).toBe(7);
    expect(createdChangesetOf(outcomeOf('nothing'))).toBeUndefined();
  });
});

describe('destinationMovedIn', () => {
  it('tells when someone checked in on the destination while merging into it', () => {
    const raced = outcomeOf("CHANGESET|cs:12@/main@mtask-repo@local (mount:'/')", 'MERGE_NEEDED|12|/main|mtask-repo|local');
    expect(destinationMovedIn(raced)).toBe(true);
    expect(createdChangesetOf(raced)).toBe(12);
    expect(destinationMovedIn(outcomeOf("CHANGESET|cs:7@/main/t3@sandbox-merge@local (mount:'/')"))).toBe(false);
  });
});
