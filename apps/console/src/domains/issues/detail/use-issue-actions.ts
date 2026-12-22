import type { IssueId, IssuePriority, ProjectId } from "@watchpost/contract"
import type { TFunction } from "i18next"

import {
  useDeleteIssue,
  useIssueAssignee,
  useIssuePriority,
  useIssueStatus,
  type IssueStatusUpdate,
} from "#/domains/issues/queries.ts"
import { mutationToast } from "#/shared/query/mutations.ts"

export function useIssueActions({
  projectId,
  issueId,
  t,
  onDeleted,
}: {
  readonly projectId: ProjectId
  readonly issueId: IssueId
  readonly t: TFunction<"issues">
  readonly onDeleted: () => void
}) {
  const statusMutation = useIssueStatus(projectId, issueId)
  const deleteMutation = useDeleteIssue(projectId, issueId)
  const priorityMutation = useIssuePriority(projectId)
  const assigneeMutation = useIssueAssignee(projectId)

  return {
    busy: statusMutation.isPending || priorityMutation.isPending || assigneeMutation.isPending,
    deletePending: deleteMutation.isPending,
    onStatusChange: (input: IssueStatusUpdate["status"] | IssueStatusUpdate) => {
      statusMutation.mutate(input, mutationToast({ error: t("detail.updateError") }))
    },
    onPriorityChange: (priority: IssuePriority) => {
      priorityMutation.mutate(
        { issueIds: [issueId], priority },
        mutationToast({ error: t("feed.priorityError") }),
      )
    },
    onAssigneeChange: (assigneeId: string | null) => {
      assigneeMutation.mutate(
        { issueId, assigneeId },
        mutationToast({ error: t("feed.assigneeError") }),
      )
    },
    onDelete: () => {
      deleteMutation.mutate(
        undefined,
        mutationToast({
          error: t("detail.updateError"),
          onSuccess: onDeleted,
        }),
      )
    },
  }
}
