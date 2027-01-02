import {
  IssueActionSchema,
  type IssueRelease,
  type IssuePriority,
  type IssueStatus,
  type RecordedAction,
} from "@watchpost/contract"
import { Option } from "effect"
import type { TFunction } from "i18next"

export function earliestRelease(releases: readonly IssueRelease[]): IssueRelease | undefined {
  return releases.reduce<IssueRelease | undefined>(
    (earliest, release) =>
      earliest === undefined || release.first_seen < earliest.first_seen ? release : earliest,
    undefined,
  )
}

export function describeIssueActivity(
  record: RecordedAction,
  memberName: (id: string) => string,
  t: TFunction<"issues">,
  tc: TFunction<"common">,
): string | null {
  const statusLabel = (status: IssueStatus) => {
    if (status === "unresolved") return t("detail.activity.unresolved")
    return status === "resolved" ? tc("status.resolved") : tc("status.ignored")
  }

  const priorityLabel = (priority: IssuePriority) => {
    if (priority === "high") return t("feed.high")
    return priority === "medium" ? t("feed.mediumShort") : t("feed.low")
  }

  const assigneeLabel = (assignee: Option.Option<string>) =>
    Option.match(assignee, {
      onNone: () => t("feed.unassigned"),
      onSome: memberName,
    })

  const actor = Option.match(record.actorId, {
    onNone: () => t("detail.activity.system"),
    onSome: memberName,
  })
  const { action } = record

  return IssueActionSchema.match(action, {
    event_counted: () => null,
    issue_created: () => t("detail.activity.issueCreated", { actor }),
    issue_regressed: () => t("detail.activity.issueRegressed", { actor }),
    status_changed: (change) =>
      t("detail.activity.statusChanged", {
        actor,
        from: statusLabel(change.previousStatus),
        to: statusLabel(change.status),
      }),
    priority_changed: (change) =>
      t("detail.activity.priorityChanged", {
        actor,
        from: priorityLabel(change.previousPriority),
        to: priorityLabel(change.priority),
      }),
    assignee_changed: (change) =>
      t("detail.activity.assigneeChanged", {
        actor,
        from: assigneeLabel(change.previousAssigneeId),
        to: assigneeLabel(change.assigneeId),
      }),
    issue_deleted: () => t("detail.activity.issueDeleted", { actor }),
    issues_merged: (merged) =>
      t("detail.activity.issuesMerged", { actor, count: merged.childIssueIds.length }),
    issues_unmerged: () => t("detail.activity.issuesUnmerged", { actor }),
  })
}
