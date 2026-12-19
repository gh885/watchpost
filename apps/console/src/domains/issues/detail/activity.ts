import type { IssueRelease, RecordedAction } from "@watchpost/contract"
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
  const statusLabel = (status: "unresolved" | "resolved" | "ignored") =>
    status === "unresolved"
      ? t("detail.activity.unresolved")
      : status === "resolved"
        ? tc("status.resolved")
        : tc("status.ignored")

  const priorityLabel = (priority: "high" | "medium" | "low") =>
    priority === "high"
      ? t("feed.high")
      : priority === "medium"
        ? t("feed.mediumShort")
        : t("feed.low")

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

  switch (action.type) {
    case "event_counted":
      return null
    case "issue_created":
      return t("detail.activity.issueCreated", { actor })
    case "issue_regressed":
      return t("detail.activity.issueRegressed", { actor })
    case "status_changed":
      return t("detail.activity.statusChanged", {
        actor,
        from: statusLabel(action.previousStatus),
        to: statusLabel(action.status),
      })
    case "priority_changed":
      return t("detail.activity.priorityChanged", {
        actor,
        from: priorityLabel(action.previousPriority),
        to: priorityLabel(action.priority),
      })
    case "assignee_changed":
      return t("detail.activity.assigneeChanged", {
        actor,
        from: assigneeLabel(action.previousAssigneeId),
        to: assigneeLabel(action.assigneeId),
      })
    case "issue_deleted":
      return t("detail.activity.issueDeleted", { actor })
    case "issues_merged":
      return t("detail.activity.issuesMerged", { actor, count: action.childIssueIds.length })
    case "issues_unmerged":
      return t("detail.activity.issuesUnmerged", { actor })
    default:
      return null
  }
}
