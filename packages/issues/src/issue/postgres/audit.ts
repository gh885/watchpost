import { type Queryable, atDatabase, decodeRow } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, eq } from "drizzle-orm"
import { Option } from "effect"

import type { IssueAction } from "../../action-log/model.ts"
import { recordAction } from "../../action-log/postgres.ts"
import { type IssueId, IssueIdSchema } from "../model.ts"
import { groupResolutions, issues } from "../tables.ts"

export const decodeIssueId = decodeRow(IssueIdSchema)

export const recordApiAction = (
  db: Queryable,
  projectId: ProjectId,
  actorId: string,
  action: IssueAction,
) =>
  recordAction(db, {
    projectId,
    actorId: Option.some(actorId),
    source: "api",
    action,
    idempotencyKey: Option.none(),
  })

export const ingestActionKey = (action: IssueAction): Option.Option<string> => {
  switch (action.type) {
    case "event_counted":
      return Option.some(`event_counted:${action.issueId}:${action.eventId}`)
    case "issue_created":
      return Option.some(`issue_created:${action.issueId}`)
    case "issue_regressed":
      return Option.some(`issue_regressed:${action.issueId}:${action.eventId}`)
    case "status_changed":
    case "priority_changed":
    case "assignee_changed":
    case "issue_deleted":
    case "issues_merged":
    case "issues_unmerged":
      return Option.none()
  }
  return Option.none()
}

export const issueTarget = (projectId: ProjectId, issueId: IssueId) =>
  and(eq(issues.projectId, projectId), eq(issues.id, issueId))

export const clearResolution = (db: Queryable, issueId: string) =>
  db.delete(groupResolutions).where(eq(groupResolutions.issueId, issueId)).pipe(atDatabase)
