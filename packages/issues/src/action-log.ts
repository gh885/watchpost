import { EventIdSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { FAILURE_FIELDS, failureCodeSchema } from "@watchpost/model"
import type { Db } from "@watchpost/postgres"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects/model"
import { Context, Schema, type Effect, type Option } from "effect"
import { IssueIdSchema, IssuePrioritySchema, IssueStatusSchema, type IssueId } from "./model.ts"

export const ACTION_SOURCE_VALUES = ["ingest", "api"] as const

export const ActionSourceSchema = Schema.Literals(ACTION_SOURCE_VALUES)

type ActionSource = typeof ActionSourceSchema.Type

export const ISSUE_ACTION_TYPE_VALUES = [
  "event_counted",
  "issue_created",
  "issue_regressed",
  "status_changed",
  "priority_changed",
  "assignee_changed",
  "issue_deleted",
] as const

export const IssueActionTypeSchema = Schema.Literals(ISSUE_ACTION_TYPE_VALUES)

const occurrence = {
  issueId: IssueIdSchema,
  eventId: EventIdSchema,
  timestamp: TimestampSchema,
}

export const IssueActionSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literal("event_counted"), ...occurrence }),
  Schema.Struct({ type: Schema.Literal("issue_created"), ...occurrence }),
  Schema.Struct({
    type: Schema.Literal("issue_regressed"),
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
    previousAssigneeId: Schema.OptionFromNullOr(Schema.String),
    assigneeId: Schema.OptionFromNullOr(Schema.String),
  }),
  Schema.Struct({ type: Schema.Literal("issue_deleted"), issueId: IssueIdSchema }),
])

type IssueAction = typeof IssueActionSchema.Type

const ActionPositionSchema = Schema.Struct({
  occurredAt: Schema.Finite,
  id: Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)),
})

export type ActionPosition = typeof ActionPositionSchema.Type

export const COMMIT_WINDOW_SECONDS = 5

export type RecordActionInput = {
  readonly projectId: ProjectId
  readonly actorId: Option.Option<string>
  readonly source: ActionSource
  readonly action: IssueAction
}

export const RecordedActionSchema = Schema.Struct({
  position: ActionPositionSchema,
  projectId: ProjectIdSchema,
  actorId: Schema.OptionFromNullOr(Schema.String),
  source: ActionSourceSchema,
  action: IssueActionSchema,
})

export type RecordedAction = typeof RecordedActionSchema.Type

export type ReadOptions = {
  readonly cursor: Option.Option<ActionPosition>
  readonly limit: number
}

export class ActionError extends Schema.TaggedError<
  ActionError,
  { readonly brand: unique symbol }
>()("ActionError", {
  ...FAILURE_FIELDS,
  code: failureCodeSchema(["Unavailable", "Corrupt"]),
  cause: Schema.Defect(),
}) {}

/** @effect-expect-leaking Db */
export class ActionLog extends Context.Service<
  ActionLog,
  {
    readonly read: (
      options: ReadOptions,
    ) => Effect.Effect<readonly RecordedAction[], ActionError, Db>
    readonly cursor: (name: string) => Effect.Effect<Option.Option<ActionPosition>, ActionError, Db>
    readonly countOccurrences: (
      issueId: IssueId,
      since: number,
    ) => Effect.Effect<number, ActionError, Db>
    readonly advance: (
      name: string,
      position: ActionPosition,
    ) => Effect.Effect<void, ActionError, Db>
  }
>()("watchpost/issues/ActionLog") {}
