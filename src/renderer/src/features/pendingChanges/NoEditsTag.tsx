import { ItemTag } from '../../components/ItemTag';

const TIP = "Checked out, but you haven't edited it. Checking it in or undoing it only releases it.";

/**
 * "No edits", small, on the row of a file checked out and left as it was (`showsNoEdits`): it shares its C with edited
 * files, and many checkouts can't be told apart one tooltip at a time.
 */
export function NoEditsTag() {
  return (
    <ItemTag compact tip={TIP}>
      No edits
    </ItemTag>
  );
}
