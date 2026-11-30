import type { IssueReferenceReader } from '@shared/issueTrackers/issueReferences';
import { TRACKER_GRAMMARS } from '@shared/issueTrackers/trackerGrammars';
import { api } from '../../api/client';
import type { GroupedEntry } from '../../lib/menuGroups';
import { menuAction } from '../menuWords';

/** "Open VCS-12 in Jira": an object's issue, opened in the browser, as its chip opens it. */
export function openIssueAction(issues: IssueReferenceReader, key: string): GroupedEntry {
  return menuAction('openIssue', () => void api.system.openExternal(issues.issueUrl(key)), { label: `Open ${key} in ${TRACKER_GRAMMARS[issues.kind].name}` });
}
