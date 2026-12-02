import { CheckCircle2, Link } from 'lucide-react';
import { repositorySpec, spec } from '@shared/domain/specs';
import { repositoryLinkTo } from '../../app/links/linkTo';
import { navigation } from '../../app/navigation/navigationStore';
import { Button } from '../../ui/Button';
import { copyToClipboard } from '../../ui/copyToClipboard';
import { successLinkObject, type SuccessMoment } from './successMoment';
import { RestingHeading } from './nextStep/RestingHeading';
import styles from './SuccessHeading.module.css';

interface SuccessHeadingProps {
  moment: SuccessMoment;
  repositoryName: string;
  server: string;
}

/**
 * Changes' heading after a check-in or an update, until the next change: "Checked in cs:4", the changeset a link to
 * its diff (the range an update brought), the summary under it, and a link to share.
 */
export function SuccessHeading({ moment, repositoryName, server }: SuccessHeadingProps) {
  const { verb, changesetId, fromChangeset, detail } = moment;
  const range = fromChangeset !== undefined && changesetId - fromChangeset > 1;
  const view = (): void =>
    navigation.openPage(
      range
        ? { kind: 'diff', title: `Changesets ${fromChangeset + 1} to ${changesetId}`, target: { kind: 'range', fromSpec: spec.changeset(fromChangeset), toSpec: spec.changeset(changesetId) } }
        : { kind: 'diff', title: `Changeset ${changesetId}`, target: { kind: 'changeset', changesetId } },
    );
  const link = repositoryLinkTo(repositorySpec(repositoryName, server), { object: successLinkObject(moment) });

  return (
    <RestingHeading
      icon={<CheckCircle2 size={20} />}
      tone="success"
      announced
      title={
        <>
          {verb}{' '}
          <button type="button" className={styles.changeset} onClick={view} data-tip={range ? `View changesets ${fromChangeset + 1} to ${changesetId}` : `View changeset ${changesetId}`}>
            cs:{changesetId}
          </button>
        </>
      }
      description={detail}
      action={
        <Button size="small" icon={<Link size={13} />} onClick={() => copyToClipboard(link, 'Link')} data-tip={link}>
          Copy link
        </Button>
      }
    />
  );
}
