import { type Queryable, atDatabase, decodeRow } from "@watchpost/postgres"
import type { ProjectId } from "@watchpost/projects"
import { and, eq } from "drizzle-orm"
import { Option } from "effect"

import { IssueActionSchema, type IssueAction } from "../../action-log/model.ts"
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

export const ingestActionKey = (action: IssueAction): Option.Option<string> =>
  IssueActionSchema.match(action, {
    event_counted: (entry) => Option.some(`event_counted:${entry.issueId}:${entry.eventId}`),
    issue_created: (entry) => Option.some(`issue_created:${entry.issueId}`),
    issue_regressed: (entry) => Option.some(`issue_regressed:${entry.issueId}:${entry.eventId}`),
    status_changed: () => Option.none(),
    priority_changed: () => Option.none(),
    assignee_changed: () => Option.none(),
    issue_deleted: () => Option.none(),
    issues_merged: () => Option.none(),
    issues_unmerged: () => Option.none(),
  })

export const issueTarget = (projectId: ProjectId, issueId: IssueId) =>
  and(eq(issues.projectId, projectId), eq(issues.id, issueId))

export const clearResolution = (db: Queryable, issueId: string) =>
  db.delete(groupResolutions).where(eq(groupResolutions.issueId, issueId)).pipe(atDatabase)
