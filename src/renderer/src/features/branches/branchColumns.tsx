import { CommentLine } from '../../components/comments/CommentLine';
import { UserLabel } from '../../ui/Avatar';
import { RelativeTime } from '../../ui/RelativeTime';
import type { Column } from '../../ui/table/column';
import { commentFilter, dateFilter, textFilter, userFilter } from '../../ui/table/columnFilterKinds';
import { BranchNameCell } from './BranchNameCell';
import type { BranchesLayout } from './branchesViewStore';
import type { BranchTreeRow } from './branchTree';

/**
 * Columns of the branches table. A tree keeps its rows in tree order, so only a list sorts by column; `currentBranch`
 * is marked as the one the workspace is on, and each branch shows the review that stands for it, read for the rows
 * drawn (`BranchNameCell`).
 */
export function branchColumns(
  layout: BranchesLayout,
  currentBranch: string | undefined,
  onToggleCollapsed: (name: string) => void,
): Column<BranchTreeRow>[] {
  const sortable = layout === 'list';
  return [
    {
      id: 'name',
      header: 'Name',
      grow: 2,
      sortValue: sortable ? (row) => row.branch.name : undefined,
      filter: textFilter((row) => row.branch.name),
      render: (row) => (
        <BranchNameCell row={row} isCurrent={row.branch.name === currentBranch} onToggleCollapsed={onToggleCollapsed} />
      ),
    },
    // Gives its room to the name in a narrow list: the details panel shows the comment anyway.
    {
      id: 'comment',
      header: 'Comment',
      grow: 2,
      secondary: true,
      hideBelow: 560,
      filter: commentFilter((row) => row.branch.comment),
      render: (row) => <CommentLine comment={row.branch.comment} />,
    },
    {
      id: 'owner',
      header: 'Created by',
      width: 180,
      hideBelow: 700,
      sortValue: sortable ? (row) => row.branch.owner : undefined,
      filter: userFilter((row) => row.branch.owner),
      render: (row) => <UserLabel user={row.branch.owner} />,
    },
    {
      id: 'date',
      header: 'Created',
      width: 130,
      secondary: true,
      sortValue: sortable ? (row) => row.branch.date : undefined,
      filter: dateFilter((row) => row.branch.date),
      render: (row) => <RelativeTime date={row.branch.date} />,
    },
  ];
}
