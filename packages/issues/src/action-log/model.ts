import { EventIdSchema, TimestampSchema } from "@watchpost/events"
import { IssueIdSchema, ProjectIdSchema } from "@watchpost/wire"
import { Schema } from "effect"

import { IssuePrioritySchema, IssueStatusSchema } from "../issue/model.ts"

export const ACTION_SOURCE_VALUES = ["ingest", "api", "system", "backfill"] as const
export const ActionSourceSchema = Schema.Literals(ACTION_SOURCE_VALUES)
export type ActionSource = typeof ActionSourceSchema.Type

const optString = Schema.OptionFromNullOr(Schema.String)

const occurrence = {
  issueId: IssueIdSchema,
  eventId: EventIdSchema,
  timestamp: TimestampSchema,
  environment: optString,
}

const OccurrenceActionSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("event_counted"), ...occurrence }),
  Schema.Struct({ type: Schema.Literal("issue_created"), ...occurrence }),
  Schema.Struct({
    type: Schema.Literal("issue_regressed"),
    ...occurrence,
    resolvedAt: TimestampSchema,
  }),
]).pipe(Schema.toTaggedUnion("type"))
export const OCCURRENCE_ACTION_TYPES = OccurrenceActionSchema.discriminants

export const IssueActionSchema = Schema.Union([
  ...OccurrenceActionSchema.members,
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
export const ISSUE_ACTION_TYPE_VALUES = IssueActionSchema.discriminants
export const IssueActionTypeSchema = Schema.Literals(ISSUE_ACTION_TYPE_VALUES)
const isOccurrenceAction = IssueActionSchema.isAnyOf(OCCURRENCE_ACTION_TYPES)

export const ActionPositionSchema = Schema.Struct({
  occurredAt: TimestampSchema,
  id: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
}).annotate({ identifier: "ActionPosition", title: "操作位置", description: "操作日志的分页位置" })
export type ActionPosition = typeof ActionPositionSchema.Type

export const ACTION_CONSUMER_VALUES = ["worker", "alerts"] as const
export type ActionConsumer = (typeof ACTION_CONSUMER_VALUES)[number]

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
export type RecordedOccurrence = RecordedAction & {
  readonly action: typeof OccurrenceActionSchema.Type
}

export const isRecordedOccurrence = (entry: RecordedAction): entry is RecordedOccurrence =>
  isOccurrenceAction(entry.action)
