import {
  EventTypeSchema,
  LevelSchema,
  LocationSchema,
  type Location,
  type EventId,
} from "@watchpost/events/interfaces"
import { FAILURE_FIELDS, type Cursor, type FailureCode, type Page } from "@watchpost/model"
import { IssueIdSchema, type IssueId } from "./model.ts"
import { ProjectIdSchema, type ProjectId } from "@watchpost/projects/model"

import type { Db } from "@watchpost/postgres"
import { Context, type Effect, type Option, Schema } from "effect"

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

const ISSUE_RANGE_VALUES = ["1h", "24h", "7d", "14d", "30d", "custom"] as const

const IssueRangeSchema = Schema.Union([
  Schema.Literals(ISSUE_RANGE_VALUES),
  Schema.String.check(Schema.isPattern(/^[1-9]\d{0,2}[hdw]$/)),
])

export type IssueStatus = typeof IssueStatusSchema.Type

type StatusActivity = {
  readonly id: string
  readonly actorId: string
  readonly previousStatus: IssueStatus
  readonly status: IssueStatus
  readonly timestamp: number
}

export const ISSUE_PRIORITY_VALUES = ["high", "medium", "low"] as const

export const IssuePrioritySchema = Schema.Literals(ISSUE_PRIORITY_VALUES)

export type IssuePriority = typeof IssuePrioritySchema.Type

export const IssueSchema = Schema.Struct({
  id: IssueIdSchema,
  project_id: ProjectIdSchema,
  type: EventTypeSchema,
  title: Schema.String,
  location: Schema.OptionFromNullOr(LocationSchema),
  level: Schema.OptionFromNullOr(LevelSchema),
  status: IssueStatusSchema,
  priority: IssuePrioritySchema,
  assignee_id: Schema.OptionFromNullOr(Schema.String),
  count: Schema.Int,
  user_count: Schema.OptionFromNullOr(Schema.Int),
  period_count: Schema.OptionFromNullOr(Schema.Int),
  period_user_count: Schema.OptionFromNullOr(Schema.Int),
  trend: Schema.OptionFromNullOr(Schema.Array(Schema.Int)),
  trend_start: Schema.OptionFromNullOr(Schema.Finite),
  trend_interval: Schema.OptionFromNullOr(Schema.Finite),
  first_seen: Schema.Finite,
  last_seen: Schema.Finite,
})

export type Issue = typeof IssueSchema.Type

const SavedIssueViewInputSchema = Schema.Struct({
  name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(120), Schema.isTrimmed()),
  query: Schema.String,
  sort: Schema.OptionFromNullOr(IssueSortSchema),
  range: Schema.OptionFromNullOr(IssueRangeSchema),
  environment: Schema.OptionFromNullOr(Schema.String),
  status: Schema.OptionFromNullOr(Schema.Literals(ISSUE_VIEW_STATUS_VALUES)),
  view: Schema.OptionFromNullOr(Schema.Literals(ISSUE_VIEW_VALUES)),
  trend: Schema.OptionFromNullOr(IssueTrendRangeSchema),
  start: Schema.OptionFromNullOr(Schema.Int),
  end: Schema.OptionFromNullOr(Schema.Int),
})

export type SavedIssueViewInput = typeof SavedIssueViewInputSchema.Type

const SavedIssueViewSchema = Schema.Struct({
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
] as const satisfies readonly FailureCode[]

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
  readonly location: Option.Option<Location>
  readonly level: Option.Option<typeof LevelSchema.Type>
  readonly timestamp: number
}

export type IssueDetailOptions = {
  readonly environment: Option.Option<string>
  readonly release: Option.Option<string>
  readonly trend: Option.Option<IssueTrendRange>
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
}

export type ListOptions = {
  readonly status: Option.Option<IssueStatus>
  readonly search: Option.Option<string>
  readonly level: Option.Option<typeof LevelSchema.Type>
  readonly environments: Option.Option<readonly string[]>
  readonly sort: Option.Option<IssueSort>
  readonly trend: Option.Option<IssueTrendRange>
  readonly start: Option.Option<number>
  readonly end: Option.Option<number>
  readonly limit: number
  readonly cursor: Option.Option<Cursor>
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
      search: Option.Option<string>,
      limit: number,
    ) => Effect.Effect<
      {
        readonly values: readonly {
          readonly value: string
          readonly count: number
        }[]
      },
      IssueError,
      Db
    >
    readonly listViews: (
      projectId: ProjectId,
      ownerId: string,
    ) => Effect.Effect<readonly SavedIssueView[], IssueError, Db>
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
    readonly listStatusActivity: (
      projectId: ProjectId,
      issueId: IssueId,
      limit: number,
      cursor: Option.Option<Cursor>,
    ) => Effect.Effect<Page<StatusActivity>, IssueError, Db>
    readonly get: (
      projectId: ProjectId,
      issueId: IssueId,
      options: IssueDetailOptions,
    ) => Effect.Effect<Issue, IssueError, Db>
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
      assigneeId: Option.Option<string>,
    ) => Effect.Effect<Issue, IssueError, Db>
  }
>()("watchpost/issues/IssueStore") {}
