import { EventIdSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { ProjectIdSchema } from "@watchpost/projects"
import { Schema } from "effect"

import { IssueIdSchema, IssuePrioritySchema, IssueStatusSchema } from "../issue/model.ts"

export const ACTION_SOURCE_VALUES = ["ingest", "api", "system", "backfill"] as const
export const ActionSourceSchema = Schema.Literals(ACTION_SOURCE_VALUES)
export type ActionSource = typeof ActionSourceSchema.Type

export const ISSUE_ACTION_TYPE_VALUES = [
  "event_counted",
  "issue_created",
  "issue_regressed",
  "status_changed",
  "priority_changed",
  "assignee_changed",
  "issue_deleted",
  "issues_merged",
  "issues_unmerged",
] as const
export const OCCURRENCE_ACTION_TYPES = [
  "event_counted",
  "issue_created",
  "issue_regressed",
] as const

export const IssueActionTypeSchema = Schema.Literals(ISSUE_ACTION_TYPE_VALUES)

const optString = Schema.OptionFromNullOr(Schema.String)

const occurrence = {
  issueId: IssueIdSchema,
  eventId: EventIdSchema,
  timestamp: TimestampSchema,
  environment: optString,
}

export const IssueActionSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal(OCCURRENCE_ACTION_TYPES[0]), ...occurrence }),
  Schema.Struct({ type: Schema.Literal(OCCURRENCE_ACTION_TYPES[1]), ...occurrence }),
  Schema.Struct({
    type: Schema.Literal(OCCURRENCE_ACTION_TYPES[2]),
    ...occurrence,
    resolvedAt: TimestampSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("status_changed"),
    issueId: IssueIdSchema,
    previousStatus: IssueStatusSchema,
    status: IssueStatusSchema,
  }),
  Schema.Struct({
    type: Schema.Literal("priority_changed"),
    issueId: IssueIdSchema,
    previousPriority: IssuePrioritySchema,
    priority: IssuePrioritySchema,
  }),
  Schema.Struct({
    type: Schema.Literal("assignee_changed"),
    issueId: IssueIdSchema,
    previousAssigneeId: optString,
    assigneeId: optString,
  }),
  Schema.Struct({ type: Schema.Literal("issue_deleted"), issueId: IssueIdSchema }),
  Schema.Struct({
    type: Schema.Literal("issues_merged"),
    issueId: IssueIdSchema,
    childIssueIds: Schema.Array(IssueIdSchema),
  }),
  Schema.Struct({
    type: Schema.Literal("issues_unmerged"),
    issueId: IssueIdSchema,
    mergedIssueId: IssueIdSchema,
    unmergedIssueId: IssueIdSchema,
  }),
])
  .annotate({ identifier: "IssueAction", title: "问题操作", description: "问题时间线中的操作记录" })
  .pipe(Schema.toTaggedUnion("type"))
export type IssueAction = typeof IssueActionSchema.Type

export const ActionPositionSchema = Schema.Struct({
  occurredAt: TimestampSchema,
  id: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
}).annotate({ identifier: "ActionPosition", title: "操作位置", description: "操作日志的分页位置" })
export type ActionPosition = typeof ActionPositionSchema.Type

export const COMMIT_WINDOW_SECONDS = 5

export const RecordedActionSchema = Schema.Struct({
  position: ActionPositionSchema,
  projectId: ProjectIdSchema,
  actorId: optString,
  source: ActionSourceSchema,
  action: IssueActionSchema,
}).annotate({
  identifier: "RecordedAction",
  title: "已记录操作",
  description: "带位置与来源的问题操作日志",
})
export type RecordedAction = typeof RecordedActionSchema.Type
