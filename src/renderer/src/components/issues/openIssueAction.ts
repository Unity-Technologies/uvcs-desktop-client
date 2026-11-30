import type { IssueReferenceReader } from '@shared/issueTrackers/issueReferences';
import { TRACKER_GRAMMARS } from '@shared/issueTrackers/trackerGrammars';
import { api } from '../../api/client';
import type { GroupedEntry } from '../../lib/menuGroups';
import { menuAction } from '../menuWords';

/** "Open VCS-12 in Jira": what opening an issue in the browser is called, in a menu and in the palette. */
export function openIssueLabel(issues: IssueReferenceReader, key: string): string {
  return `Open ${key} in ${TRACKER_GRAMMARS[issues.kind].name}`;
}

/** Opens an issue's page in the browser, as its chip does. */
export function openIssue(issues: IssueReferenceReader, key: string): void {
  void api.system.openExternal(issues.issueUrl(key));
}

/** An object's issue in its menu ("Open VCS-12 in Jira"), opened in the browser. */
export function openIssueAction(issues: IssueReferenceReader, key: string): GroupedEntry {
  return menuAction('openIssue', () => openIssue(issues, key), { label: openIssueLabel(issues, key) });
}
