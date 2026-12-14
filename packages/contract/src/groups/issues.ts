import { CorruptError, NotFoundError, UnavailableError } from "@watchpost/failure"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup } from "effect/http-api"

import { Authorization } from "../authorization.ts"
import { eventFilterFields, validEventRange } from "../schema/filters.ts"
import { NextCursorSchema, PAGE_LIMIT_MAX, PageLimitSchema } from "../schema/pagination.ts"
import { IssueParamsSchema, ProjectParamsSchema, SavedViewParamsSchema } from "../schema/params.ts"
import {
  CursorSchema,
  EventIdSchema,
  IssueIdSchema,
  IssuePrioritySchema,
  IssueSchema,
  IssueSortSchema,
  IssueStatusSchema,
  IssueTagSortSchema,
  IssueTrendRangeSchema,
  IssueTagsSchema,
  LevelSchema,
  SavedIssueViewInputSchema,
  SavedIssueViewSchema,
  StatusActivitySchema,
  StoredEventSchema,
  TimestampSchema,
} from "../schema/vocabulary.ts"

const listIssuesQuery = Schema.Struct({
  status: Schema.optionalKey(IssueStatusSchema),
  release: Schema.optionalKey(Schema.String),
  search: Schema.optionalKey(Schema.String),
  level: Schema.optionalKey(LevelSchema),
  environment: Schema.optionalKey(Schema.String),
  environments: Schema.optionalKey(Schema.Array(Schema.String)),
  sort: Schema.optionalKey(IssueSortSchema),
  trend: Schema.optionalKey(IssueTrendRangeSchema),
  start: Schema.optionalKey(TimestampSchema),
  end: Schema.optionalKey(TimestampSchema),
  cursor: Schema.optionalKey(CursorSchema),
  limit: Schema.optionalKey(PageLimitSchema),
})

const issueDetailQuery = Schema.Struct({
  ...eventFilterFields,
  trend: Schema.optionalKey(IssueTrendRangeSchema),
}).check(validEventRange)

const issueTagsQuery = Schema.Struct({
  ...eventFilterFields,
  key: Schema.optionalKey(Schema.String),
  search: Schema.optionalKey(Schema.String),
  sort: Schema.optionalKey(IssueTagSortSchema),
  limit: Schema.optionalKey(PageLimitSchema),
  offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
}).check(validEventRange)

const eventSelectionQuery = Schema.Struct({
  ...eventFilterFields,
  eventId: Schema.optionalKey(EventIdSchema),
}).check(validEventRange)

const activityQuery = Schema.Struct({
  cursor: Schema.optionalKey(CursorSchema),
  limit: Schema.optionalKey(PageLimitSchema),
})

const tagValuesQuery = Schema.Struct({
  key: Schema.String,
  search: Schema.optionalKey(Schema.String),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 50 }))),
})

const issueIds = Schema.Array(IssueIdSchema).check(Schema.isBetweenLength(1, PAGE_LIMIT_MAX))
const statusPayload = Schema.Struct({
  status: IssueStatusSchema,
  resolvedInNextRelease: Schema.optionalKey(Schema.Boolean),
})
const priorityPayload = Schema.Struct({ priority: IssuePrioritySchema })
const assigneePayload = Schema.Struct({ assigneeId: Schema.NullOr(Schema.String) })
const batchStatusPayload = Schema.Struct({ issueIds, status: IssueStatusSchema })
const batchPriorityPayload = Schema.Struct({ issueIds, priority: IssuePrioritySchema })

const eventEdgeSchema = Schema.Struct({
  eventId: EventIdSchema,
  release: Schema.OptionFromNullOr(Schema.String),
  timestamp: TimestampSchema,
})

const errors = [CorruptError, NotFoundError, UnavailableError]

const listIssuesEndpoint = HttpApiEndpoint.get("listIssues", "/api/:projectId/issues", {
  params: ProjectParamsSchema,
  query: listIssuesQuery,
  success: Schema.Struct({
    issues: Schema.Array(IssueSchema),
    nextCursor: NextCursorSchema,
  }),
  error: errors,
})

const getIssueEndpoint = HttpApiEndpoint.get("getIssue", "/api/:projectId/issues/:issueId", {
  params: IssueParamsSchema,
  query: issueDetailQuery,
  success: IssueSchema,
  error: errors,
})

const listIssueTagsEndpoint = HttpApiEndpoint.get(
  "listIssueTags",
  "/api/:projectId/issues/:issueId/tags",
  {
    params: IssueParamsSchema,
    query: issueTagsQuery,
    success: IssueTagsSchema,
    error: errors,
  },
)

const setIssueStatusEndpoint = HttpApiEndpoint.patch(
  "setIssueStatus",
  "/api/:projectId/issues/:issueId",
  {
    params: IssueParamsSchema,
    payload: statusPayload,
    success: IssueSchema,
    error: errors,
  },
)

const deleteIssueEndpoint = HttpApiEndpoint.delete(
  "deleteIssue",
  "/api/:projectId/issues/:issueId",
  {
    params: IssueParamsSchema,
    success: Schema.Struct({ deleted: Schema.Boolean }),
    error: errors,
  },
)

const setIssuePriorityEndpoint = HttpApiEndpoint.patch(
  "setIssuePriority",
  "/api/:projectId/issues/:issueId/priority",
  {
    params: IssueParamsSchema,
    payload: priorityPayload,
    success: IssueSchema,
    error: errors,
  },
)

const setIssueAssigneeEndpoint = HttpApiEndpoint.patch(
  "setIssueAssignee",
  "/api/:projectId/issues/:issueId/assignee",
  {
    params: IssueParamsSchema,
    payload: assigneePayload,
    success: IssueSchema,
    error: errors,
  },
)

const setIssuesStatusEndpoint = HttpApiEndpoint.patch(
  "setIssuesStatus",
  "/api/:projectId/issue-batch/status",
  {
    params: ProjectParamsSchema,
    payload: batchStatusPayload,
    success: Schema.Struct({ updated: Schema.Int }),
    error: errors,
  },
)

const setIssuesPriorityEndpoint = HttpApiEndpoint.patch(
  "setIssuesPriority",
  "/api/:projectId/issue-batch/priority",
  {
    params: ProjectParamsSchema,
    payload: batchPriorityPayload,
    success: Schema.Struct({ updated: Schema.Int }),
    error: errors,
  },
)

const selectIssueEventEndpoint = HttpApiEndpoint.get(
  "selectIssueEvent",
  "/api/:projectId/issues/:issueId/event",
  {
    params: IssueParamsSchema,
    query: eventSelectionQuery,
    success: Schema.Struct({
      first: Schema.OptionFromNullOr(eventEdgeSchema),
      latest: Schema.OptionFromNullOr(eventEdgeSchema),
      selected: Schema.OptionFromNullOr(StoredEventSchema),
      previous: Schema.OptionFromNullOr(EventIdSchema),
      next: Schema.OptionFromNullOr(EventIdSchema),
    }),
    error: errors,
  },
)

const listIssueActivityEndpoint = HttpApiEndpoint.get(
  "listIssueActivity",
  "/api/:projectId/issues/:issueId/activity",
  {
    params: IssueParamsSchema,
    query: activityQuery,
    success: Schema.Struct({
      activities: Schema.Array(StatusActivitySchema),
      nextCursor: NextCursorSchema,
    }),
    error: errors,
  },
)

const listSavedViewsEndpoint = HttpApiEndpoint.get(
  "listSavedViews",
  "/api/:projectId/issue-views",
  {
    params: ProjectParamsSchema,
    success: Schema.Struct({ views: Schema.Array(SavedIssueViewSchema) }),
    error: errors,
  },
)

const createSavedViewEndpoint = HttpApiEndpoint.post(
  "createSavedView",
  "/api/:projectId/issue-views",
  {
    params: ProjectParamsSchema,
    payload: SavedIssueViewInputSchema,
    success: SavedIssueViewSchema,
    error: errors,
  },
)

const updateSavedViewEndpoint = HttpApiEndpoint.patch(
  "updateSavedView",
  "/api/:projectId/issue-views/:viewId",
  {
    params: SavedViewParamsSchema,
    payload: SavedIssueViewInputSchema,
    success: SavedIssueViewSchema,
    error: errors,
  },
)

const deleteSavedViewEndpoint = HttpApiEndpoint.delete(
  "deleteSavedView",
  "/api/:projectId/issue-views/:viewId",
  {
    params: SavedViewParamsSchema,
    success: Schema.Struct({ deleted: Schema.Boolean }),
    error: errors,
  },
)

const getIssueTagValuesEndpoint = HttpApiEndpoint.get(
  "getIssueTagValues",
  "/api/:projectId/issue-tag-values",
  {
    params: ProjectParamsSchema,
    query: tagValuesQuery,
    success: Schema.Struct({
      values: Schema.Array(Schema.Struct({ value: Schema.String, count: Schema.Int })),
    }),
    error: errors,
  },
)

export const issuesGroup = HttpApiGroup.make("issues")
  .add(
    listIssuesEndpoint,
    getIssueEndpoint,
    listIssueTagsEndpoint,
    setIssueStatusEndpoint,
    deleteIssueEndpoint,
    setIssuePriorityEndpoint,
    setIssueAssigneeEndpoint,
    setIssuesStatusEndpoint,
    setIssuesPriorityEndpoint,
    selectIssueEventEndpoint,
    listIssueActivityEndpoint,
    listSavedViewsEndpoint,
    createSavedViewEndpoint,
    updateSavedViewEndpoint,
    deleteSavedViewEndpoint,
    getIssueTagValuesEndpoint,
  )
  .middleware(Authorization)

type ParamsOf<Endpoint> = HttpApiEndpoint.Params<Endpoint>["Type"]
type QueryOf<Endpoint> = HttpApiEndpoint.Query<Endpoint>["Type"]
type PayloadOf<Endpoint> = HttpApiEndpoint.Payload<Endpoint>["Type"]

export type ListIssuesArgs = {
  readonly params: ParamsOf<typeof listIssuesEndpoint>
  readonly query: QueryOf<typeof listIssuesEndpoint>
}
export type GetIssueArgs = {
  readonly params: ParamsOf<typeof getIssueEndpoint>
  readonly query: QueryOf<typeof getIssueEndpoint>
}
export type IssueTagsArgs = {
  readonly params: ParamsOf<typeof listIssueTagsEndpoint>
  readonly query: QueryOf<typeof listIssueTagsEndpoint>
}
export type TagValuesArgs = {
  readonly params: ParamsOf<typeof getIssueTagValuesEndpoint>
  readonly query: QueryOf<typeof getIssueTagValuesEndpoint>
}
export type CreateSavedViewArgs = {
  readonly params: ParamsOf<typeof createSavedViewEndpoint>
  readonly payload: PayloadOf<typeof createSavedViewEndpoint>
}
export type UpdateSavedViewArgs = {
  readonly params: ParamsOf<typeof updateSavedViewEndpoint>
  readonly payload: PayloadOf<typeof updateSavedViewEndpoint>
}
export type DeleteSavedViewArgs = { readonly params: ParamsOf<typeof deleteSavedViewEndpoint> }
export type SetIssueStatusArgs = {
  readonly params: ParamsOf<typeof setIssueStatusEndpoint>
  readonly payload: PayloadOf<typeof setIssueStatusEndpoint>
}
export type SetIssuePriorityArgs = {
  readonly params: ParamsOf<typeof setIssuePriorityEndpoint>
  readonly payload: PayloadOf<typeof setIssuePriorityEndpoint>
}
export type SetIssueAssigneeArgs = {
  readonly params: ParamsOf<typeof setIssueAssigneeEndpoint>
  readonly payload: PayloadOf<typeof setIssueAssigneeEndpoint>
}
export type SetIssuesStatusArgs = {
  readonly params: ParamsOf<typeof setIssuesStatusEndpoint>
  readonly payload: PayloadOf<typeof setIssuesStatusEndpoint>
}
export type SetIssuesPriorityArgs = {
  readonly params: ParamsOf<typeof setIssuesPriorityEndpoint>
  readonly payload: PayloadOf<typeof setIssuesPriorityEndpoint>
}
export type SelectIssueEventArgs = {
  readonly params: ParamsOf<typeof selectIssueEventEndpoint>
  readonly query: QueryOf<typeof selectIssueEventEndpoint>
}
export type DeleteIssueArgs = { params: ParamsOf<typeof deleteIssueEndpoint> }
export type ListIssueActivityArgs = {
  readonly params: ParamsOf<typeof listIssueActivityEndpoint>
  readonly query: QueryOf<typeof listIssueActivityEndpoint>
}
