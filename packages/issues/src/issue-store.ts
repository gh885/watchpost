import type { Cursor, EventId, IssueId, Location, Page, ProjectId } from "@watchpost/interfaces"
import {
  EventTypeSchema,
  FAILURE_FIELDS,
  type FailureCode,
  IssueIdSchema,
  LevelSchema,
  LocationSchema,
  ProjectIdSchema,
} from "@watchpost/interfaces"
import type { Db } from "@watchpost/postgres"
import { Context, type Effect, Schema } from "effect"

export const ISSUE_STATUS_VALUES = ["unresolved", "resolved", "ignored"] as const

export const IssueStatusSchema = Schema.Literals(ISSUE_STATUS_VALUES)

export const ISSUE_SORT_VALUES = ["events", "lastSeen", "age", "trends", "users"] as const

export const IssueSortSchema = Schema.Literals(ISSUE_SORT_VALUES)

export type IssueSort = typeof IssueSortSchema.Type

export const ISSUE_TREND_VALUES = ["24h", "14d", "auto"] as const

export const IssueTrendRangeSchema = Schema.Literals(ISSUE_TREND_VALUES)

export type IssueTrendRange = typeof IssueTrendRangeSchema.Type

export const ISSUE_VIEW_VALUES = ["feed", "errors", "warnings"] as const

export const ISSUE_VIEW_STATUS_VALUES = [...ISSUE_STATUS_VALUES, "all"] as const

export const ISSUE_RANGE_VALUES = ["1h", "24h", "7d", "14d", "30d", "custom"] as const

export const IssueRangeSchema = Schema.Union([
  Schema.Literals(ISSUE_RANGE_VALUES),
  Schema.String.check(Schema.isPattern(/^[1-9]\d{0,2}[hdw]$/)),
])

export type IssueRange = typeof IssueRangeSchema.Type

export type IssueStatus = typeof IssueStatusSchema.Type

export const ISSUE_PRIORITY_VALUES = ["high", "medium", "low"] as const

export const IssuePrioritySchema = Schema.Literals(ISSUE_PRIORITY_VALUES)

export type IssuePriority = typeof IssuePrioritySchema.Type

export const IssueSchema = Schema.Struct({
  id: IssueIdSchema,
  project_id: ProjectIdSchema,
  type: EventTypeSchema,
  title: Schema.String,
  location: Schema.optional(LocationSchema),
  level: Schema.optional(LevelSchema),
  status: IssueStatusSchema,
  priority: IssuePrioritySchema,
  assignee_id: Schema.optional(Schema.String),
  count: Schema.Int,
  user_count: Schema.optional(Schema.Int),
  period_count: Schema.optional(Schema.Int),
  period_user_count: Schema.optional(Schema.Int),
  trend: Schema.optional(Schema.Array(Schema.Int)),
  trend_start: Schema.optional(Schema.Finite),
  trend_interval: Schema.optional(Schema.Finite),
  first_seen: Schema.Finite,
  last_seen: Schema.Finite,
})

export type Issue = typeof IssueSchema.Type

export const SavedIssueViewInputSchema = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(120), Schema.isTrimmed()),
  query: Schema.String,
  sort: Schema.optional(IssueSortSchema),
  range: Schema.optional(IssueRangeSchema),
  environment: Schema.optional(Schema.String),
  status: Schema.optional(Schema.Literals(ISSUE_VIEW_STATUS_VALUES)),
  view: Schema.optional(Schema.Literals(ISSUE_VIEW_VALUES)),
  trend: Schema.optional(IssueTrendRangeSchema),
  start: Schema.optional(Schema.Int),
  end: Schema.optional(Schema.Int),
})

export type SavedIssueViewInput = typeof SavedIssueViewInputSchema.Type

export const SavedIssueViewSchema = Schema.Struct({
  ...SavedIssueViewInputSchema.fields,
  id: Schema.String.check(Schema.isUUID()),
  project_id: ProjectIdSchema,
  owner_id: Schema.String,
})

export type SavedIssueView = typeof SavedIssueViewSchema.Type

const ISSUE_FAILURE_CODES = [
  "Unavailable",
  "Corrupt",
  "NotFound",
] as const satisfies ReadonlyArray<FailureCode>

const IssueFailureCodeSchema = Schema.Literals(ISSUE_FAILURE_CODES)

export class IssueError extends Schema.TaggedError<IssueError, { readonly brand: unique symbol }>()(
  "IssueError",
  {
    ...FAILURE_FIELDS,
    code: IssueFailureCodeSchema,
    cause: Schema.Defect(),
  },
) {}

export type RecordInput = {
  readonly projectId: ProjectId
  readonly type: typeof EventTypeSchema.Type
  readonly hash: string
  readonly strategy: string
  readonly eventId: EventId
  readonly title: string
  readonly location: Location | undefined
  readonly level: typeof LevelSchema.Type | undefined
  readonly timestamp: number
}

export type ListOptions = {
  readonly status?: IssueStatus | undefined
  readonly search?: string | undefined
  readonly level?: typeof LevelSchema.Type | undefined
  readonly environments?: ReadonlyArray<string> | undefined
  readonly sort?: IssueSort | undefined
  readonly trend?: IssueTrendRange | undefined
  readonly start?: number | undefined
  readonly end?: number | undefined
  readonly limit: number
  readonly cursor?: Cursor | undefined
}

/** @effect-expect-leaking Db */
export class IssueStore extends Context.Service<
  IssueStore,
  {
    readonly record: (
      input: RecordInput,
    ) => Effect.Effect<{ readonly issueId: IssueId; readonly isNew: boolean }, IssueError, Db>
    readonly list: (
      projectId: ProjectId,
      options: ListOptions,
    ) => Effect.Effect<Page<Issue>, IssueError, Db>
    readonly tagValues: (
      projectId: ProjectId,
      key: string,
      search: string | undefined,
      limit: number,
    ) => Effect.Effect<
      {
        readonly values: ReadonlyArray<{
          readonly value: string
          readonly count: number
        }>
      },
      IssueError,
      Db
    >
    readonly listViews: (
      projectId: ProjectId,
      ownerId: string,
    ) => Effect.Effect<ReadonlyArray<SavedIssueView>, IssueError, Db>
    readonly createView: (
      projectId: ProjectId,
      ownerId: string,
      input: SavedIssueViewInput,
    ) => Effect.Effect<SavedIssueView, IssueError, Db>
    readonly updateView: (
      projectId: ProjectId,
      ownerId: string,
      viewId: string,
      input: SavedIssueViewInput,
    ) => Effect.Effect<SavedIssueView, IssueError, Db>
    readonly deleteView: (
      projectId: ProjectId,
      ownerId: string,
      viewId: string,
    ) => Effect.Effect<{ readonly deleted: boolean }, IssueError, Db>
    readonly get: (projectId: ProjectId, issueId: IssueId) => Effect.Effect<Issue, IssueError, Db>
    readonly setStatus: (
      projectId: ProjectId,
      issueId: IssueId,
      status: IssueStatus,
      actorId: string,
    ) => Effect.Effect<Issue, IssueError, Db>
    readonly setPriority: (
      projectId: ProjectId,
      issueId: IssueId,
      priority: IssuePriority,
    ) => Effect.Effect<Issue, IssueError, Db>
    readonly setAssignee: (
      projectId: ProjectId,
      issueId: IssueId,
      assigneeId: string | null,
    ) => Effect.Effect<Issue, IssueError, Db>
  }
>()("watchpost/issues/IssueStore") {}
