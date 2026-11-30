import { DetailsSection } from '../../ui/DetailsSection';
import { IssueGlance, type IssueGlanceProps } from './IssueGlance';

/** A branch's issue as a section of its details, above its merge request (docs/features/issue-trackers.md, "A branch's issue"). */
export function IssueDetailsSection({ issue, shownAbove }: IssueGlanceProps) {
  return (
    <DetailsSection title="Issue">
      <IssueGlance issue={issue} shownAbove={shownAbove} />
    </DetailsSection>
  );
}
