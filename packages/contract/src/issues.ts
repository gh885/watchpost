import { CursorSchema } from "@watchpost/model"
import { eventFilterFields, StoredEventSchema, validEventRange } from "./events.ts"
import { IssueIdSchema } from "@watchpost/issues/model"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { Schema } from "effect"
import {
  EventIdSchema,
  LevelSchema,
  LocationSchema,
  TimestampSchema,
} from "@watchpost/events/interfaces"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Authorization } from "./authorization.ts"
import { PAGE_LIMIT_MAX } from "./pagination.ts"
import { CorruptData, NotFound, ServiceUnavailable } from "./problem.ts"

const ISSUE_STATUS_VALUES = ["unresolved", "resolved", "ignored"] as const
const ISSUE_PRIORITY_VALUES = ["high", "medium", "low"] as const
const ISSUE_SORT_VALUES = ["events", "lastSeen", "age", "trends", "users"] as const
const ISSUE_TREND_VALUES = ["24h", "14d", "auto"] as const
const ISSUE_VIEW_VALUES = ["feed", "errors", "warnings"] as const
const ISSUE_VIEW_STATUS_VALUES = [...ISSUE_STATUS_VALUES, "all"] as const
const ISSUE_RANGE_VALUES = ["1h", "24h", "7d", "14d", "30d", "custom"] as const

const IssueStatusSchema = Schema.Literals(ISSUE_STATUS_VALUES)
const IssuePrioritySchema = Schema.Literals(ISSUE_PRIORITY_VALUES)
const IssueSortSchema = Schema.Literals(ISSUE_SORT_VALUES)
const IssueTrendRangeSchema = Schema.Literals(ISSUE_TREND_VALUES)
const IssueRangeSchema = Schema.Union([
  Schema.Literals(ISSUE_RANGE_VALUES),
  Schema.String.check(Schema.isPattern(/^[1-9]\d{0,2}[hdw]$/)),
])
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
export const IssueSchema = Schema.Struct({
  id: IssueIdSchema,
  project_id: ProjectIdSchema,
  type: Schema.Literals(["error", "transaction", "generic"]),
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
export const SavedIssueViewSchema = Schema.Struct({
  ...SavedIssueViewInputSchema.fields,
  id: Schema.String.check(Schema.isUUID()),
  project_id: ProjectIdSchema,
  owner_id: Schema.String,
})

const collectionParams = Schema.Struct({ projectId: ProjectIdSchema })
const issueParams = Schema.Struct({ projectId: ProjectIdSchema, issueId: IssueIdSchema })
const viewParams = Schema.Struct({
  projectId: ProjectIdSchema,
  viewId: Schema.String.check(Schema.isUUID()),
})
const listQuery = Schema.Struct({
  status: Schema.optionalKey(IssueStatusSchema),
  search: Schema.optionalKey(Schema.String),
  level: Schema.optionalKey(LevelSchema),
  environment: Schema.optionalKey(Schema.String),
  environments: Schema.optionalKey(Schema.Array(Schema.String)),
  sort: Schema.optionalKey(IssueSortSchema),
  trend: Schema.optionalKey(IssueTrendRangeSchema),
  start: Schema.optionalKey(TimestampSchema),
  end: Schema.optionalKey(TimestampSchema),
  cursor: Schema.optionalKey(CursorSchema),
  limit: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: PAGE_LIMIT_MAX })),
  ),
})
const statusPayload = Schema.Struct({ status: IssueStatusSchema })
const priorityPayload = Schema.Struct({ priority: IssuePrioritySchema })
const assigneePayload = Schema.Struct({ assigneeId: Schema.NullOr(Schema.String) })
const tagValuesQuery = Schema.Struct({
  key: Schema.String,
  search: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
})

export type ListIssuesArgs = {
  readonly params: typeof collectionParams.Type
  readonly query: typeof listQuery.Type
}
const issueDetailQuery = Schema.Struct({
  ...eventFilterFields,
  trend: Schema.optionalKey(IssueTrendRangeSchema),
}).check(validEventRange)

export type GetIssueArgs = {
  readonly params: typeof issueParams.Type
  readonly query: typeof issueDetailQuery.Type
}
export type TagValuesArgs = {
  readonly params: typeof collectionParams.Type
  readonly query: typeof tagValuesQuery.Type
}
export type CreateSavedViewArgs = {
  readonly params: typeof collectionParams.Type
  readonly payload: typeof SavedIssueViewInputSchema.Type
}
export type DeleteSavedViewArgs = { readonly params: typeof viewParams.Type }
export type UpdateSavedViewArgs = {
  readonly params: typeof viewParams.Type
  readonly payload: typeof SavedIssueViewInputSchema.Type
}
export type SetIssueStatusArgs = {
  readonly params: typeof issueParams.Type
  readonly payload: typeof statusPayload.Type
}
export type SetIssuePriorityArgs = {
  readonly params: typeof issueParams.Type
  readonly payload: typeof priorityPayload.Type
}
export type SetIssueAssigneeArgs = {
  readonly params: typeof issueParams.Type
  readonly payload: typeof assigneePayload.Type
}

const eventSelectionQuery = Schema.Struct({
  ...eventFilterFields,
  eventId: Schema.optionalKey(EventIdSchema),
}).check(validEventRange)
const activityQuery = Schema.Struct({
  cursor: Schema.optionalKey(CursorSchema),
  limit: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: PAGE_LIMIT_MAX })),
  ),
})
const eventEdgeSchema = Schema.Struct({
  eventId: EventIdSchema,
  release: Schema.OptionFromNullOr(Schema.String),
  timestamp: TimestampSchema,
})
export type SelectIssueEventArgs = {
  readonly params: typeof issueParams.Type
  readonly query: typeof eventSelectionQuery.Type
}
export type ListIssueActivityArgs = {
  readonly params: typeof issueParams.Type
  readonly query: typeof activityQuery.Type
}

const issuesGroup = HttpApiGroup.make("issues")
  .add(
    HttpApiEndpoint.get("selectIssueEvent", "/api/:projectId/issues/:issueId/event", {
      params: issueParams,
      query: eventSelectionQuery,
      success: Schema.Struct({
        first: Schema.OptionFromNullOr(eventEdgeSchema),
        latest: Schema.OptionFromNullOr(eventEdgeSchema),
        selected: Schema.OptionFromNullOr(StoredEventSchema),
        previous: Schema.OptionFromNullOr(EventIdSchema),
        next: Schema.OptionFromNullOr(EventIdSchema),
      }),
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.get("listIssueActivity", "/api/:projectId/issues/:issueId/activity", {
      params: issueParams,
      query: activityQuery,
      success: Schema.Struct({
        activities: Schema.Array(
          Schema.Struct({
            id: Schema.String.check(Schema.isUUID()),
            actorId: Schema.String,
            previousStatus: IssueStatusSchema,
            status: IssueStatusSchema,
            timestamp: TimestampSchema,
          }),
        ),
        nextCursor: Schema.OptionFromNullOr(CursorSchema),
      }),
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.get("listIssues", "/api/:projectId/issues", {
      params: collectionParams,
      query: listQuery,
      success: Schema.Struct({
        issues: Schema.Array(IssueSchema),
        nextCursor: Schema.OptionFromNullOr(CursorSchema),
      }),
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.patch("setIssueStatus", "/api/:projectId/issues/:issueId", {
      params: issueParams,
      payload: statusPayload,
      success: IssueSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.patch("setIssuePriority", "/api/:projectId/issues/:issueId/priority", {
      params: issueParams,
      payload: priorityPayload,
      success: IssueSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.patch("setIssueAssignee", "/api/:projectId/issues/:issueId/assignee", {
      params: issueParams,
      payload: assigneePayload,
      success: IssueSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.get("listSavedViews", "/api/:projectId/issue-views", {
      params: collectionParams,
      success: Schema.Struct({ views: Schema.Array(SavedIssueViewSchema) }),
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.post("createSavedView", "/api/:projectId/issue-views", {
      params: collectionParams,
      payload: SavedIssueViewInputSchema,
      success: SavedIssueViewSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.patch("updateSavedView", "/api/:projectId/issue-views/:viewId", {
      params: viewParams,
      payload: SavedIssueViewInputSchema,
      success: SavedIssueViewSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.delete("deleteSavedView", "/api/:projectId/issue-views/:viewId", {
      params: viewParams,
      success: Schema.Struct({ deleted: Schema.Boolean }),
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.get("getIssueTagValues", "/api/:projectId/issue-tag-values", {
      params: collectionParams,
      query: tagValuesQuery,
      success: Schema.Struct({
        values: Schema.Array(Schema.Struct({ value: Schema.String, count: Schema.Int })),
      }),
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.get("getIssue", "/api/:projectId/issues/:issueId", {
      params: issueParams,
      query: issueDetailQuery,
      success: IssueSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .middleware(Authorization)

export { issuesGroup }
