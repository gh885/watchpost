import { CursorSchema } from "@watchpost/model"
import { StoredEventSchema } from "@watchpost/eventstore/model"
import {
  IssueIdSchema,
  IssuePrioritySchema,
  IssueSchema,
  IssueSortSchema,
  IssueStatusSchema,
  IssueTrendRangeSchema,
  SavedIssueViewInputSchema,
  SavedIssueViewSchema,
} from "@watchpost/issues/model"
import { ProjectIdSchema } from "@watchpost/projects/model"
import { Schema } from "effect"
import { EventIdSchema, LevelSchema, TimestampSchema } from "@watchpost/events/interfaces"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Authorization } from "./authorization.ts"
import { eventFilterFields, validEventRange } from "./events.ts"
import { PAGE_LIMIT_MAX } from "./pagination.ts"
import { CorruptData, NotFound, ServiceUnavailable } from "./problem.ts"

const collectionParams = Schema.Struct({ projectId: ProjectIdSchema })
const issueParams = Schema.Struct({ projectId: ProjectIdSchema, issueId: IssueIdSchema })
const viewParams = Schema.Struct({
  projectId: ProjectIdSchema,
  viewId: Schema.String.check(Schema.isUUID()),
})
const limit = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: PAGE_LIMIT_MAX }))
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
  limit: Schema.optionalKey(limit),
})
const statusPayload = Schema.Struct({ status: IssueStatusSchema })
const priorityPayload = Schema.Struct({ priority: IssuePrioritySchema })
const assigneePayload = Schema.Struct({ assigneeId: Schema.NullOr(Schema.String) })
const tagValuesQuery = Schema.Struct({
  key: Schema.String,
  search: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
})
const issueDetailQuery = Schema.Struct({
  ...eventFilterFields,
  trend: Schema.optionalKey(IssueTrendRangeSchema),
}).check(validEventRange)
const eventSelectionQuery = Schema.Struct({
  ...eventFilterFields,
  eventId: Schema.optionalKey(EventIdSchema),
}).check(validEventRange)
const activityQuery = Schema.Struct({
  cursor: Schema.optionalKey(CursorSchema),
  limit: Schema.optionalKey(limit),
})
const eventEdgeSchema = Schema.Struct({
  eventId: EventIdSchema,
  release: Schema.OptionFromNullOr(Schema.String),
  timestamp: TimestampSchema,
})
const activitySchema = Schema.Struct({
  id: Schema.String.check(Schema.isUUID()),
  actorId: Schema.String,
  previousStatus: IssueStatusSchema,
  status: IssueStatusSchema,
  timestamp: TimestampSchema,
})

export type ListIssuesArgs = {
  readonly params: typeof collectionParams.Type
  readonly query: typeof listQuery.Type
}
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
        activities: Schema.Array(activitySchema),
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
export { IssueSchema, SavedIssueViewInputSchema, SavedIssueViewSchema }
