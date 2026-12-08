import {
  CursorSchema,
  IssueIdSchema,
  LevelSchema,
  ProjectIdSchema,
  TimestampSchema,
} from "@watchpost/interfaces"
import {
  IssuePrioritySchema,
  IssueSchema,
  IssueSortSchema,
  IssueStatusSchema,
  IssueTrendRangeSchema,
  SavedIssueViewSchema,
  SavedIssueViewInputSchema,
} from "@watchpost/issues/model"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"
import { Authorization } from "./authorization.ts"
import { PAGE_LIMIT_MAX } from "./pagination.ts"
import { CorruptData, NotFound, ServiceUnavailable } from "./problem.ts"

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
const savedViewPayload = SavedIssueViewInputSchema
const tagValuesQuery = Schema.Struct({
  key: Schema.String,
  search: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
})

export type ListIssuesArgs = {
  readonly params: typeof collectionParams.Type
  readonly query: typeof listQuery.Type
}

export type GetIssueArgs = { readonly params: typeof issueParams.Type }

export type TagValuesArgs = {
  readonly params: typeof collectionParams.Type
  readonly query: typeof tagValuesQuery.Type
}

export type CreateSavedViewArgs = {
  readonly params: typeof collectionParams.Type
  readonly payload: typeof savedViewPayload.Type
}

export type DeleteSavedViewArgs = { readonly params: typeof viewParams.Type }

export type UpdateSavedViewArgs = {
  readonly params: typeof viewParams.Type
  readonly payload: typeof savedViewPayload.Type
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

export const issuesGroup = HttpApiGroup.make("issues")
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
      payload: savedViewPayload,
      success: SavedIssueViewSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .add(
    HttpApiEndpoint.patch("updateSavedView", "/api/:projectId/issue-views/:viewId", {
      params: viewParams,
      payload: savedViewPayload,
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
      success: IssueSchema,
      error: [CorruptData, NotFound, ServiceUnavailable],
    }),
  )
  .middleware(Authorization)
